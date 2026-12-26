import { ENGLISH_LETTERS, NATIVE_SCRIPT, SHORT_FORMS } from "./telugu-hindi-words";
import { buildWordFilter } from "./word-filter";

/**
 * The word list: checked on spell names, reviews and mage names before anything
 * is spent, on generated text (Layer 2a), and by the dev-only moderation
 * provider. OpenAI moderation (Layer 2b) still runs after it. Matching is in
 * shared/word-filter.ts. Before adding a word, check the honest words around it:
 * server/word-list.test.ts holds the ones that must keep passing.
 */
const matches = buildWordFilter({
  anywhere: ["fuck", "phuck", "nigger", "nigga", "faggot", "cunt", "whore", "bitch", "asshole", "arsehole", "cocksuck", "bullshit", "blowjob", "handjob", "paedophile", "pedophile"],
  words: {
    shit: ["s", "ty", "tier", "tiest", "ting", "head", "heads", "hole", "face", "show", "storm", "lord"],
    slut: ["s", "ty"],
    retard: ["s", "ed"],
    dick: ["s", "head", "heads"],
    pussy: [],
    pussies: [],
    rape: ["s", "d", "y"],
    raping: [],
    rapist: ["s"],
    fag: ["s"],
    chink: ["s"],
    paki: ["s"],
    kike: ["s"],
    tranny: [],
    trannies: [],
    spic: ["s"],
    gook: ["s"],
    wog: ["s"],
    wetback: ["s"],
    raghead: ["s"],
    towelhead: ["s"],
    wank: ["s", "er", "ers", "ing"],
    twat: ["s"],
    porn: ["o", "os", "star", "stars", "hub", "ography", "ographic"],
    kys: [],
    ...Object.fromEntries(ENGLISH_LETTERS.map((word) => [word, []])),
  },
  typedAsOne: SHORT_FORMS,
  native: NATIVE_SCRIPT,
  insideNames: ["slut", "shitty", "shithead", "shitlord", "dickhead", "pussy", "rapist", "tranny", "retard", "wanker", "pornhub", "pornstar", "raghead", "towelhead"],
  allowed: [
    /\bscunthorpe\b/g,
    /\bsnigger(?:s|ed|ing)?\b/g,
    /\bniggard(?:s|ly|liness)?\b/g,
    /\bmoby[ -]dick\b/g,
    /\bdick (?:turpin|whittington|tracy|grayson|van dyke)\b/g,
    /\bpussy[ -]?(?:willow|cat|foot)/g,
    /\btherapists?\b/g,
    /\bchinks? in\b/g,
    /\bspic and span\b/g,
    /\bslutsky?\b/g,
  ],
});

const TOLD_TO_DIE = /\bkill (?:yo)?ur ?self\b/i;

export function containsProfanity(text: string, options: { mageName?: boolean } = {}): boolean {
  return TOLD_TO_DIE.test(text) || matches(text, options);
}

export function validateSpellIdentityText(text: string): {
  valid: boolean;
  reason?: string;
} {
  const trimmed = text.trim();

  if (trimmed.length === 0) {
    return { valid: false, reason: "Content cannot be empty." };
  }

  if (trimmed.length > 400) {
    return { valid: false, reason: "Content exceeds the 400 character limit." };
  }

  if (containsProfanity(trimmed)) {
    return { valid: false, reason: "Content contains inappropriate or offensive language." };
  }

  return { valid: true };
}
