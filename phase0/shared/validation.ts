import { z } from "zod";
import { CREATION_ENABLED } from "./taxonomy";
import { VALIDATION_MESSAGES } from "./constants";
import { cleanLine, cleanText, containsLink, hasVisibleText } from "./clean-text";

// The raw length is checked first, then the cleaned text: a name of only unseen characters is no name.
const spellName = z
  .string()
  .trim()
  .min(1)
  .max(64)
  .transform(cleanLine)
  .refine(hasVisibleText, "Give your spell a name people can see")
  .refine((name) => !containsLink(name), "A spell's name can't hold a link or an address");
const playerText = (max: number) => z.string().trim().min(1).max(max).transform(cleanText).refine(hasVisibleText, "Describe it in words people can see");

export const SpellCreationInputSchema = z.object({
  name: spellName,
  element: z.enum(CREATION_ENABLED.elements),
  category: z.enum(CREATION_ENABLED.categories),
  castType: z.enum(CREATION_ENABLED.castTypes).default("Instant"),
  description: playerText(1000),
});

export type SpellCreationInput = z.infer<typeof SpellCreationInputSchema>;

/** A mend (Master Doc 6.7): the change in words. Classification and tier come from the stored spell. */
export const SpellMendInputSchema = z.object({
  spellId: z.string().min(1).max(36),
  note: playerText(500),
  name: spellName.optional(),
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
  comment: playerText(500).refine((text) => !containsLink(text), VALIDATION_MESSAGES.REVIEW_LINK),
});

export const TrackEventSchema = z.object({
  eventType: z.string().min(1).max(64),
  metadata: z.record(z.string(), z.unknown()).default({}),
});
