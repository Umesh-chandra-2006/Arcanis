import { afterEach, describe, expect, it } from "vitest";
import { cameThroughVercel, clientIp, ORIGIN_SECRET_HEADER } from "./_core/client-ip";
import { ENV } from "./_core/env";

const env = ENV as { originSecret: string };
const SECRET = "a-long-random-value";
const req = (forwarded: string | undefined, secret?: string) =>
  ({
    headers: { "x-forwarded-for": forwarded, ...(secret === undefined ? {} : { [ORIGIN_SECRET_HEADER]: secret }) },
    ip: "10.0.0.1",
    socket: { remoteAddress: "10.0.0.2" },
  }) as never;

describe("client IP behind Vercel and Render", () => {
  afterEach(() => {
    env.originSecret = "";
  });

  it("uses the trusted hop count until the secret is set", () => {
    expect(clientIp(req("1.2.3.4, 198.51.100.9", SECRET))).toBe("10.0.0.1");
    expect(cameThroughVercel(req("1.2.3.4", ""))).toBe(false);
  });

  it("takes the visitor's address from a request Vercel passed on, however many proxies follow", () => {
    env.originSecret = SECRET;
    expect(clientIp(req("203.0.113.7, 76.76.21.1", SECRET))).toBe("203.0.113.7");
    expect(clientIp(req("203.0.113.7, 76.76.21.1, 172.70.0.1", SECRET))).toBe("203.0.113.7");
  });

  it("ignores a forged address on a direct request: changing it does not change who is limited", () => {
    env.originSecret = SECRET;
    expect(clientIp(req("1.2.3.4, 198.51.100.9"))).toBe("198.51.100.9");
    expect(clientIp(req("5.6.7.8, 9.9.9.9, 198.51.100.9", "wrong"))).toBe("198.51.100.9");
    // What Vercel sends when the variable is missing there.
    expect(clientIp(req("1.2.3.4, 198.51.100.9", "$ORIGIN_SECRET"))).toBe("198.51.100.9");
  });

  it("falls back to the connection when there is no forwarding header", () => {
    env.originSecret = SECRET;
    expect(clientIp(req(undefined))).toBe("10.0.0.1");
  });
});
