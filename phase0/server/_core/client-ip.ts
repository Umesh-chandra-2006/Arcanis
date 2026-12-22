// Who is calling, for the per-IP limits and the free Spark check.
//
// People reach the API through Vercel, which overwrites X-Forwarded-For with the
// visitor's address. Render's own address is public too, and there a caller can
// send any X-Forwarded-For they like. Vercel adds a secret to every request it
// passes on (vercel.json, ORIGIN_SECRET), so the header is believed only when
// that secret is there.
import { createHash, timingSafeEqual } from "node:crypto";
import type { Request } from "express";
import { ENV } from "./env";

export const ORIGIN_SECRET_HEADER = "x-origin-secret";

const digest = (value: string) => createHash("sha256").update(value).digest();

/** True when the request came through our Vercel project. Always false while ORIGIN_SECRET is not set. */
export function cameThroughVercel(req: Pick<Request, "headers">): boolean {
  const sent = req.headers[ORIGIN_SECRET_HEADER];
  if (!ENV.originSecret || typeof sent !== "string") return false;
  return timingSafeEqual(digest(sent), digest(ENV.originSecret));
}

export function clientIp(req: Pick<Request, "headers" | "ip" | "socket">): string | null {
  const fallback = req.ip ?? req.socket?.remoteAddress ?? null;
  // Not set up yet: TRUST_PROXY_HOPS decides, as before.
  if (!ENV.originSecret) return fallback;
  const chain = String(req.headers["x-forwarded-for"] ?? "").split(",").map((part) => part.trim()).filter(Boolean);
  // Through Vercel the first entry is the visitor. A direct caller can write every
  // entry but the last, which Render's own proxy adds.
  return (cameThroughVercel(req) ? chain[0] : chain[chain.length - 1]) ?? fallback;
}
