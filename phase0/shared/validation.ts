import { z } from "zod";
import { FEATURES } from "./constants";
import { CREATION_ENABLED } from "./taxonomy";

export const SpellCreationInputSchema = z.object({
  name: z.string().trim().min(1).max(64),
  element: z.enum(CREATION_ENABLED.elements),
  category: z.enum(CREATION_ENABLED.categories),
  castType: z
    .enum(CREATION_ENABLED.castTypes)
    .refine((t) => t === "Instant" || FEATURES.battles, "That cast type opens with battles.")
    .default("Instant"),
  description: z.string().trim().min(1).max(1000),
});

export type SpellCreationInput = z.infer<typeof SpellCreationInputSchema>;

/** A mend (Master Doc 6.7): the change in words. Classification and tier come from the stored spell. */
export const SpellMendInputSchema = z.object({
  spellId: z.string().min(1).max(36),
  note: z.string().trim().min(1).max(500),
  name: z.string().trim().min(1).max(64).optional(),
});

export type SpellMendInput = z.infer<typeof SpellMendInputSchema>;

/** Layer 1 output. Stats are checked separately by enforceAllocation (Layer 2a). */
export const LLMSpellIdentitySchema = z.object({
  flavor_text: z.string().trim().min(1).max(600),
  lore_line: z.string().trim().min(1).max(300),
  image_prompt: z.string().trim().min(1).max(600),
  /** Display only: how grand the concept is. Never affects stats or tier. */
  potential: z.enum(["Basic", "Advanced", "Mega"]).catch("Basic"),
  research_complexity: z.coerce.number().int().min(1).max(10).catch(5),
  stats: z.record(z.string(), z.unknown()),
});

export type LLMSpellIdentity = z.infer<typeof LLMSpellIdentitySchema>;

const attributionTag = z.string().regex(/^[a-z0-9._-]{1,32}$/);

/** What the sign-up form knows; kept on the login token so an emailed link carries it too. */
export const SignupContextSchema = z.object({
  /** "I am 18 or older and I accept the Terms and Privacy Policy". A new account is refused without it. */
  termsAccepted: z.boolean().default(false),
  /** From the invite link's address. Never stored on the device. */
  referralCode: z.string().max(16).transform((code) => code.toUpperCase()).optional(),
  channel: attributionTag.optional(),
  campaign: attributionTag.optional(),
});
export type SignupContext = z.infer<typeof SignupContextSchema>;

export const SignInRequestSchema = z.object({
  email: z.string().trim().email().min(1).max(320),
  signup: SignupContextSchema.optional(),
});

export const SignInPasswordSchema = z.object({
  email: z.string().trim().email().min(1).max(320),
  password: z.string().min(1).max(72),
});

export const SignInLinkSchema = z.object({
  token: z.string().min(16).max(128),
});

export const SignInCodeSchema = z.object({
  email: z.string().trim().email().min(1).max(320),
  code: z.string().trim().regex(/^\d{6}$/, "Enter the 6-digit code"),
});

export const ReviewSubmitSchema = z.object({
  spellId: z.string().min(1).max(36),
  rating: z.number().int().min(1).max(5),
  comment: z.string().trim().min(1).max(500),
});

export const TrackEventSchema = z.object({
  eventType: z.string().min(1).max(64),
  metadata: z.record(z.string(), z.unknown()).default({}),
});
