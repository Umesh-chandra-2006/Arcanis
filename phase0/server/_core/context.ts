import type { CreateExpressContextOptions } from "@trpc/server/adapters/express";
import { userForSession } from "../auth-service";
import type { Phase0User } from "../../drizzle/schema";
import type { DeviceSignals } from "../spark";
import { clientIp } from "./client-ip";
import { DEVICE_COOKIE, SESSION_COOKIE, parseCookies } from "./cookies";

export type TrpcContext = {
  req: CreateExpressContextOptions["req"];
  res: CreateExpressContextOptions["res"];
  user: Phase0User | null;
  /** The session could not be checked (database trouble), so a null user does not mean signed out. */
  sessionCheckFailed?: boolean;
  /** The device cookie, for rate limits only. trackEvent never stores it (privacy policy). */
  sessionId: string | null;
  ip: string | null;
  device: DeviceSignals;
};

export async function createContext(opts: CreateExpressContextOptions): Promise<TrpcContext> {
  const cookies = parseCookies(opts.req.headers.cookie);
  let user: Phase0User | null = null;
  let sessionCheckFailed = false;
  try {
    user = await userForSession(cookies[SESSION_COOKIE]);
  } catch (error) {
    sessionCheckFailed = true;
    console.warn("[Context] session lookup failed:", error);
  }

  const deviceId = cookies[DEVICE_COOKIE] ?? null;
  const ip = clientIp(opts.req);
  const fpHeader = opts.req.headers["x-arc-fp"];
  const fingerprint = typeof fpHeader === "string" && /^[a-f0-9]{16,64}$/.test(fpHeader) ? fpHeader : null;

  return {
    req: opts.req,
    res: opts.res,
    user,
    sessionCheckFailed,
    sessionId: deviceId,
    ip,
    device: { deviceId, fingerprint, ip },
  };
}
