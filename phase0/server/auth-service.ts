// Identity (Build Plan 5, task A5): accounts are created through a magic link
// plus a 6-digit code in the same email; every account then sets a password
// (v7.5); server-side sessions behind an httpOnly cookie.
import { nanoid } from "nanoid";
import { and, desc, eq, gt, isNull, ne, sql } from "drizzle-orm";
import { createHash, createHmac, randomBytes, randomInt, scrypt as scryptCb, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { getDb, requireDb } from "./db";
import { p0LoginTokens, p0Sessions, p0Users, type Phase0User } from "../drizzle/schema";
import { ENV } from "./_core/env";
import { DISPOSABLE_EMAIL_DOMAINS, LOGIN_CODE_MAX_ATTEMPTS, LOGIN_TOKEN_TTL_MS, VALIDATION_MESSAGES } from "../shared/constants";
import { grantSignupSpark, type DeviceSignals } from "./spark";
import { emailProviders, sendEmail } from "./providers/email";
import { hitRateLimit, peekRateLimit, releaseRateLimit, sweepRateLimits } from "./db-rate-limit";
import { attachReferral } from "./referrals";
import type { SignupContext } from "../shared/validation";

export const SESSION_TTL_MS = 30 * 24 * 3600 * 1000;

export class AuthError extends Error {
  constructor(message: string, readonly code: "invalid" | "rate_limited" | "bad_email") {
    super(message);
    this.name = "AuthError";
  }
}

export function validateEmailFormat(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
}

export function isDisposableEmail(email: string): boolean {
  const domain = email.split("@")[1]?.toLowerCase() ?? "";
  return DISPOSABLE_EMAIL_DOMAINS.has(domain);
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

/** A neutral placeholder name; never derived from the email, which would leak it on public pages. */
export function deriveUsername(_email?: string): string {
  return `mage_${nanoid(8).toLowerCase().replace(/[^a-z0-9]/g, "x")}`;
}

function pepper(): string {
  if (!ENV.jwtSecret) throw new Error("JWT_SECRET is not configured (used as the token pepper).");
  return ENV.jwtSecret;
}

export function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

/** Codes have only 10^6 values, so they are keyed by a server secret and the token id. */
export function hashCode(tokenId: string, code: string): string {
  return createHmac("sha256", pepper()).update(`${tokenId}:${code}`).digest("hex");
}

function safeEqualHex(a: string, b: string): boolean {
  const x = Buffer.from(a, "hex");
  const y = Buffer.from(b, "hex");
  return x.length === y.length && timingSafeEqual(x, y);
}

function baseUrl(): string {
  return ENV.frontendUrl || `http://localhost:${ENV.port}`;
}

function signInEmail(link: string, code: string) {
  const spaced = `${code.slice(0, 3)} ${code.slice(3)}`;
  return {
    subject: `${spaced} is your Arcanis sign-in code`,
    text: `Your Arcanis sign-in code: ${code}\n\nOr open this link: ${link}\n\nBoth expire in 10 minutes and work once. If you did not ask for this, ignore this email.`,
    html: `<div style="font-family:Georgia,serif;background:#0b0a08;color:#e8dcc0;padding:32px;text-align:center">
<p style="letter-spacing:4px;color:#c9a24b;margin:0 0 16px">ARCANIS</p>
<p style="margin:0 0 8px">Your sign-in code</p>
<p style="font-size:32px;letter-spacing:8px;color:#f0d78c;margin:0 0 24px"><b>${spaced}</b></p>
<p style="margin:0 0 24px"><a href="${link}" style="background:#c9a24b;color:#0b0a08;padding:12px 24px;text-decoration:none;border-radius:6px">Enter Arcanis</a></p>
<p style="font-size:12px;color:#9a8f78">Both expire in 10 minutes and work once. If you did not ask for this, ignore this email.</p>
</div>`,
  };
}

/** One count for every sign-in email, all players together (fixed UTC day). Starts with "signin:email" so a failed send gives it back. */
export const SIGNIN_EMAIL_DAY_KEY = "signin:email-global-day";

/** Tells the founder, once a UTC day, that the sign-in email cap was reached. Never throws. */
async function alertSigninEmailCap(count: number, limit: number, now: number): Promise<void> {
  try {
    const first = await hitRateLimit("signin:email-cap-alert", 1, 86_400, now);
    if (!first.allowed) return;
    console.error(`[Sign-in] daily email cap of ${limit} reached; sign-in emails paused until 00:00 UTC`);
    if (!ENV.founderAlertEmail) return;
    await sendEmail(
      { surface: "email" },
      {
        to: ENV.founderAlertEmail,
        subject: "Arcanis: sign-in emails paused for today",
        text: `Sign-in emails reached today's cap of ${limit} (request ${count}). New players cannot get a code until 00:00 UTC; password sign-in still works.\nIf this is real traffic, raise DAILY_SIGNIN_EMAIL_LIMIT within the email provider's quota. If not, someone is sending sign-in requests in bulk.`,
        html: `<p>Sign-in emails reached today's cap of ${limit} (request ${count}). New players cannot get a code until 00:00 UTC; password sign-in still works.</p><p>If this is real traffic, raise DAILY_SIGNIN_EMAIL_LIMIT within the email provider's quota. If not, someone is sending sign-in requests in bulk.</p>`,
      }
    );
  } catch (error) {
    console.error("[Sign-in] cap alert failed:", error);
  }
}

export interface RequestContext {
  ip: string | null;
  deviceId: string | null;
}

/**
 * Sends a sign-in email. The response is identical whether or not the email
 * has an account, so the endpoint cannot be used to discover accounts.
 * Returns a dev link only when no email provider is configured outside production.
 */
export async function requestSignIn(email: string, req: RequestContext, signup?: SignupContext): Promise<{ devUrl: string | null; devCode: string | null }> {
  const normalized = normalizeEmail(email);
  if (!validateEmailFormat(normalized)) throw new AuthError(VALIDATION_MESSAGES.EMAIL_INVALID, "bad_email");
  if (isDisposableEmail(normalized)) throw new AuthError(VALIDATION_MESSAGES.EMAIL_DISPOSABLE, "bad_email");

  const limits: Array<[string, number, number]> = [
    [`signin:email:${normalized}`, 1, 60],
    [`signin:email-day:${normalized}`, 6, 86_400],
  ];
  // Roomy enough for a class or a hostel behind one address; the daily cap below bounds the total.
  if (req.ip) limits.push([`signin:ip:${req.ip}`, 40, 3_600]);
  if (req.deviceId) limits.push([`signin:device:${req.deviceId}`, 10, 86_400]);
  // Last, so a request the limits above refuse does not count: a cap on all sign-in emails together. The
  // per-address limits do not stop a script that cycles through addresses, and the IP and device limits rest
  // on what the caller sends. Without it one script can use up the email provider's daily quota (sign-in
  // stops for everyone) and send to addresses that bounce, which puts the sending account at risk.
  limits.push([SIGNIN_EMAIL_DAY_KEY, ENV.dailySigninEmailLimit, 86_400]);
  const now = Date.now();
  for (const [key, limit, windowSeconds] of limits) {
    const result = await hitRateLimit(key, limit, windowSeconds, now);
    if (result.allowed) continue;
    if (key === SIGNIN_EMAIL_DAY_KEY) {
      void alertSigninEmailCap(result.count, limit, now);
      throw new AuthError(VALIDATION_MESSAGES.SIGNIN_EMAILS_PAUSED, "rate_limited");
    }
    throw new AuthError(VALIDATION_MESSAGES.SIGNIN_RATE_LIMITED, "rate_limited");
  }
  if (Math.random() < 0.02) void sweepRateLimits().catch(() => {});

  const db = requireDb();
  const id = nanoid(36);
  const linkToken = randomBytes(32).toString("base64url");
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  await db.insert(p0LoginTokens).values({
    id,
    email: normalized,
    linkHash: sha256(linkToken),
    codeHash: hashCode(id, code),
    expiresAt: new Date(Date.now() + LOGIN_TOKEN_TTL_MS),
    signupContext: signup ?? null,
  });

  const link = `${baseUrl()}/auth/verify?token=${encodeURIComponent(linkToken)}`;
  if (!ENV.isProduction && emailProviders().length === 0) {
    console.log(`[Sign-in] dev mode for ${normalized}: code ${code}, link ${link}`);
    return { devUrl: link, devCode: code };
  }
  try {
    await sendEmail({ surface: "email" }, { to: normalized, ...signInEmail(link, code) });
  } catch (error) {
    // No email went out, so the per-email limits must not make the player wait
    // before retrying. The IP and device hits stay, which bounds retries.
    await Promise.all(
      limits.filter(([key]) => key.startsWith("signin:email")).map(([key, , windowSeconds]) => releaseRateLimit(key, windowSeconds, now))
    ).catch(() => {});
    throw error;
  }
  return { devUrl: null, devCode: null };
}

/** Marks a token consumed. Exactly one concurrent caller wins. */
async function consume(tokenId: string): Promise<boolean> {
  const [result] = await requireDb()
    .update(p0LoginTokens)
    .set({ consumedAt: new Date() })
    .where(and(eq(p0LoginTokens.id, tokenId), isNull(p0LoginTokens.consumedAt), gt(p0LoginTokens.expiresAt, new Date())));
  return (result as { affectedRows?: number }).affectedRows === 1;
}

export interface SignInResult {
  user: Phase0User;
  isNewUser: boolean;
  sessionToken: string;
  /** What the sign-up form sent, for the signup event. */
  signup?: SignupContext;
}

export async function verifySignInLink(linkToken: string, device: DeviceSignals): Promise<SignInResult> {
  const db = requireDb();
  const [token] = await db.select().from(p0LoginTokens).where(eq(p0LoginTokens.linkHash, sha256(linkToken))).limit(1);
  if (!token || !(await consume(token.id))) throw new AuthError(VALIDATION_MESSAGES.TOKEN_INVALID, "invalid");
  return completeSignIn(token.email, device, token.signupContext as SignupContext | null, "link");
}

/**
 * Checks a 6-digit code against the newest unconsumed token for the email.
 * Five wrong attempts burn the token; attempts are counted atomically.
 */
export async function verifySignInCode(
  email: string,
  code: string,
  device: DeviceSignals,
  ip: string | null
): Promise<SignInResult> {
  const normalized = normalizeEmail(email);
  if (ip) {
    const limit = await hitRateLimit(`signin-code:ip:${ip}`, 60, 3_600);
    if (!limit.allowed) throw new AuthError(VALIDATION_MESSAGES.SIGNIN_RATE_LIMITED, "rate_limited");
  }
  if (!/^\d{6}$/.test(code)) throw new AuthError(VALIDATION_MESSAGES.CODE_INVALID, "invalid");

  const db = requireDb();
  const [token] = await db
    .select()
    .from(p0LoginTokens)
    .where(and(eq(p0LoginTokens.email, normalized), isNull(p0LoginTokens.consumedAt), gt(p0LoginTokens.expiresAt, new Date())))
    .orderBy(desc(p0LoginTokens.createdAt))
    .limit(1);
  if (!token) throw new AuthError(VALIDATION_MESSAGES.CODE_INVALID, "invalid");

  // Claim an attempt before comparing, so parallel guesses cannot exceed the limit.
  const [claim] = await db
    .update(p0LoginTokens)
    .set({ attempts: sql`${p0LoginTokens.attempts} + 1` })
    .where(and(eq(p0LoginTokens.id, token.id), sql`${p0LoginTokens.attempts} < ${LOGIN_CODE_MAX_ATTEMPTS}`, isNull(p0LoginTokens.consumedAt)));
  if ((claim as { affectedRows?: number }).affectedRows !== 1) throw new AuthError(VALIDATION_MESSAGES.CODE_INVALID, "invalid");

  if (!safeEqualHex(hashCode(token.id, code), token.codeHash) || !(await consume(token.id))) {
    throw new AuthError(VALIDATION_MESSAGES.CODE_INVALID, "invalid");
  }
  return completeSignIn(normalized, device, token.signupContext as SignupContext | null, "code");
}

async function findAvailableUsername(email: string): Promise<string> {
  const db = requireDb();
  for (let attempt = 0; attempt < 5; attempt++) {
    const candidate = deriveUsername(email);
    const [existing] = await db.select({ id: p0Users.id }).from(p0Users).where(eq(p0Users.username, candidate)).limit(1);
    if (!existing) return candidate;
  }
  return `wanderer_${nanoid(8)}`;
}

async function completeSignIn(
  email: string,
  device: DeviceSignals,
  signup: SignupContext | null,
  method: "code" | "link"
): Promise<SignInResult> {
  const db = requireDb();
  let isNewUser = false;
  let [user] = await db.select().from(p0Users).where(eq(p0Users.email, email)).limit(1);
  if (!user) {
    // No account without the 18+ and terms box (server side, as well as the form). This is reached only
    // with the right code or link, so it tells nothing about the email to anyone but its owner.
    if (!signup?.termsAccepted) throw new AuthError(VALIDATION_MESSAGES.TERMS_REQUIRED, "invalid");
    try {
      const [created] = await db
        .insert(p0Users)
        .values({ email, username: await findAvailableUsername(email), emailVerified: true, role: "user", termsAcceptedAt: new Date() })
        .$returningId();
      [user] = await db.select().from(p0Users).where(eq(p0Users.id, created.id)).limit(1);
      isNewUser = true;
      const grant = await grantSignupSpark(user.id, device);
      await attachReferral(user.id, signup.referralCode, device, grant.reason === "device_used").catch((error) =>
        console.warn("[Referral] attach failed:", error)
      );
    } catch (error) {
      // Two sign-ins for the same new email raced; use the row that won.
      [user] = await db.select().from(p0Users).where(eq(p0Users.email, email)).limit(1);
      if (!user) throw error;
    }
  }
  await db.update(p0Users).set({ lastSignedInAt: new Date() }).where(eq(p0Users.id, user.id));
  return { user, isNewUser, sessionToken: await createSession(user.id, method), signup: signup ?? undefined };
}

export type SessionMethod = "code" | "link" | "password";

export async function createSession(userId: number, method: SessionMethod): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  await requireDb()
    .insert(p0Sessions)
    // createdAt is written from this clock (not the database default) because the reset window compares it with Date.now().
    .values({ tokenHash: sha256(token), userId, method, createdAt: new Date(), expiresAt: new Date(Date.now() + SESSION_TTL_MS) });
  return token;
}

/** How long after an emailed code or link sign-in a new password may be set without the old one. */
export const PASSWORD_RESET_WINDOW_MS = 15 * 60_000;

/**
 * True when this session was just opened by an emailed code or link. That is
 * the "forgot password" proof: the player controls the inbox right now.
 */
export async function sessionAllowsPasswordReset(token: string | null | undefined, now = Date.now()): Promise<boolean> {
  if (!token || token.length > 128) return false;
  const [row] = await requireDb()
    .select({ method: p0Sessions.method, createdAt: p0Sessions.createdAt, revokedAt: p0Sessions.revokedAt })
    .from(p0Sessions)
    .where(eq(p0Sessions.tokenHash, sha256(token)))
    .limit(1);
  if (!row || row.revokedAt || row.method === "password") return false;
  return now - row.createdAt.getTime() < PASSWORD_RESET_WINDOW_MS;
}

/** Resolves a session cookie to its user; null when missing, expired or revoked. */
export async function userForSession(token: string | null | undefined): Promise<Phase0User | null> {
  if (!token || token.length > 128) return null;
  const db = await getDb();
  if (!db) return null;
  const hash = sha256(token);
  const [row] = await db
    .select({ user: p0Users, expiresAt: p0Sessions.expiresAt, revokedAt: p0Sessions.revokedAt, lastSeenAt: p0Sessions.lastSeenAt })
    .from(p0Sessions)
    .innerJoin(p0Users, eq(p0Sessions.userId, p0Users.id))
    .where(eq(p0Sessions.tokenHash, hash))
    .limit(1);
  if (!row || row.revokedAt || row.expiresAt.getTime() < Date.now()) return null;
  if (Date.now() - row.lastSeenAt.getTime() > 3600_000) {
    void db.update(p0Sessions).set({ lastSeenAt: new Date() }).where(eq(p0Sessions.tokenHash, hash)).catch(() => {});
  }
  return row.user;
}

export async function revokeSession(token: string | null | undefined): Promise<void> {
  if (!token) return;
  await requireDb().update(p0Sessions).set({ revokedAt: new Date() }).where(eq(p0Sessions.tokenHash, sha256(token)));
}

// ---- Passwords (Master Doc v7.5: required for every account; v7.8: asked after the first spell) ----
// Returning players sign in with a password, which sends no email. New
// accounts are always created through the emailed code or link, which is what
// verifies the address, and the same code is the "forgot password" path.
// Every failure returns the same error, and a dummy
// hash runs when the account or password is missing, so the endpoint cannot be
// used to discover which emails have accounts.

const scrypt = promisify(scryptCb) as (password: string, salt: Buffer, keylen: number) => Promise<Buffer>;
export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 72;
const DUMMY_HASH = `scrypt$${"00".repeat(16)}$${"00".repeat(64)}`;

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const hash = await scrypt(password, salt, 64);
  return `scrypt$${salt.toString("hex")}$${hash.toString("hex")}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [scheme, saltHex, hashHex] = stored.split("$");
  if (scheme !== "scrypt" || !saltHex || !hashHex) return false;
  const expected = Buffer.from(hashHex, "hex");
  const actual = await scrypt(password, Buffer.from(saltHex, "hex"), expected.length);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export async function signInWithPassword(email: string, password: string, ip: string | null): Promise<SignInResult> {
  const normalized = normalizeEmail(email);
  // Only failures count toward the lockout, so signing in normally (even from
  // several devices) never locks a player out.
  const limits: Array<[string, number, number]> = [[`pw:email:${normalized}`, 5, 900]];
  if (ip) limits.push([`pw:ip:${ip}`, 30, 3600]);
  for (const [key, limit, windowSeconds] of limits) {
    if (!(await peekRateLimit(key, limit, windowSeconds)).allowed) {
      throw new AuthError(VALIDATION_MESSAGES.SIGNIN_RATE_LIMITED, "rate_limited");
    }
  }
  const db = requireDb();
  const [user] = await db.select().from(p0Users).where(eq(p0Users.email, normalized)).limit(1);
  const ok = await verifyPassword(password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !user.passwordHash || !ok || user.bannedAt) {
    for (const [key, limit, windowSeconds] of limits) await hitRateLimit(key, limit, windowSeconds);
    throw new AuthError(VALIDATION_MESSAGES.PASSWORD_INVALID, "invalid");
  }
  await db.update(p0Users).set({ lastSignedInAt: new Date() }).where(eq(p0Users.id, user.id));
  return { user, isNewUser: false, sessionToken: await createSession(user.id, "password") };
}

export async function setPassword(userId: number, password: string): Promise<void> {
  if (password.length < PASSWORD_MIN || password.length > PASSWORD_MAX) {
    throw new AuthError(`Use ${PASSWORD_MIN} to ${PASSWORD_MAX} characters.`, "invalid");
  }
  await requireDb().update(p0Users).set({ passwordHash: await hashPassword(password) }).where(eq(p0Users.id, userId));
}

/**
 * Sets or changes the password from a signed-in session. An account that
 * already has one must prove it: the current password, or a session opened by
 * an emailed code or link in the last few minutes (forgot password). Every
 * other session of the account is signed out afterwards.
 */
export async function changePassword(
  userId: number,
  sessionToken: string | null | undefined,
  input: { password: string; currentPassword?: string }
): Promise<void> {
  const db = requireDb();
  const [user] = await db.select().from(p0Users).where(eq(p0Users.id, userId)).limit(1);
  if (!user) throw new AuthError(VALIDATION_MESSAGES.CURRENT_PASSWORD_INVALID, "invalid");
  if (user.passwordHash && !(await sessionAllowsPasswordReset(sessionToken))) {
    const key = `pwchange:user:${userId}`;
    if (!(await peekRateLimit(key, 5, 900)).allowed) throw new AuthError(VALIDATION_MESSAGES.SIGNIN_RATE_LIMITED, "rate_limited");
    if (!input.currentPassword || !(await verifyPassword(input.currentPassword, user.passwordHash))) {
      await hitRateLimit(key, 5, 900);
      throw new AuthError(VALIDATION_MESSAGES.CURRENT_PASSWORD_INVALID, "invalid");
    }
  }
  await setPassword(userId, input.password);
  if (sessionToken) {
    await db
      .update(p0Sessions)
      .set({ revokedAt: new Date() })
      .where(and(eq(p0Sessions.userId, userId), ne(p0Sessions.tokenHash, sha256(sessionToken)), isNull(p0Sessions.revokedAt)));
  }
}
