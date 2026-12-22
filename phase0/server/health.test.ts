// What the site says when its database is down. In October 2026 the database
// refused every query while /health answered OK, and signed-in players looked
// signed out. The database here is a stand-in that can be made to fail.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";

const pool = vi.hoisted(() => ({
  query: vi.fn(),
  execute: vi.fn(),
  getConnection: vi.fn(),
  on: vi.fn(),
}));
vi.mock("mysql2/promise", () => ({ default: { createPool: () => pool }, createPool: () => pool }));

const refused = () => Promise.reject(Object.assign(new Error("Access denied"), { code: "ER_ACCESS_DENIED_ERROR" }));

let server: Server;
let base = "";
let clock = Date.now();

beforeAll(async () => {
  const { ENV } = await import("./_core/env");
  (ENV as { databaseUrl: string }).databaseUrl = "mysql://nobody@127.0.0.1:1/health_test";
  const { startApp } = await import("./_core/app");
  server = await startApp((await import("express")).default());
  await new Promise<void>((resolve) => server.listen(0, resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  vi.restoreAllMocks();
  await new Promise((resolve) => server?.close(resolve));
});

beforeEach(() => {
  // Past the few seconds a health answer is reused for.
  clock += 60_000;
  vi.spyOn(Date, "now").mockImplementation(() => clock);
  pool.query.mockReset().mockResolvedValue([[{ 1: 1 }], []]);
});

const me = (cookie?: string) => fetch(`${base}/api/trpc/auth.me`, { headers: cookie ? { cookie } : {} });

describe("health checks", () => {
  it("is ready while the database answers", async () => {
    const res = await fetch(`${base}/health/ready`);
    expect([res.status, await res.text()]).toEqual([200, "OK"]);
  });

  it("answers 503 when the database refuses, and says nothing about why", async () => {
    pool.query.mockImplementation(refused);
    const res = await fetch(`${base}/health/ready`);
    expect(res.status).toBe(503);
    expect(await res.text()).toBe("DATABASE UNAVAILABLE");
    // The process itself is fine, so a host that restarts on this one leaves it alone.
    expect((await fetch(`${base}/health`)).status).toBe(200);
  });

  it("recovers, and asks the database once however often it is called", async () => {
    pool.query.mockClear();
    const all = await Promise.all(Array.from({ length: 20 }, () => fetch(`${base}/health/ready`)));
    expect(all.every((r) => r.status === 200)).toBe(true);
    expect(pool.query).toHaveBeenCalledTimes(1);
  });
});

describe("a session check that cannot reach the database", () => {
  it("is an error, not 'signed out'", async () => {
    pool.query.mockImplementation(refused);
    const res = await me("arc_session=some-session-token");
    expect(res.status).toBe(503);
    expect(await res.text()).toContain("You are still signed in");
  });

  it("still answers 'signed out' to a visitor with no session", async () => {
    pool.query.mockImplementation(refused);
    const res = await me();
    expect(res.status).toBe(200);
    expect(((await res.json()) as { result: { data: { json: unknown } } }).result.data.json).toBeNull();
  });
});
