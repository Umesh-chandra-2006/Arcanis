// Player text as it is stored. Spell names are public (the Codex, share pages,
// share images), so characters that cannot be seen, that flip the direction of
// the line, or that break XML are taken out before anything else runs. Letters,
// marks and joiners that real writing needs (Telugu, Hindi, emoji) are kept.

/** Controls, direction overrides, zero-width spaces, blank fillers, tags and noncharacters. Joiners (U+200C, U+200D) stay. */
const UNSEEN = /[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u00ad\u061c\u115f\u1160\u180e\u200b\u200e\u200f\u202a-\u202e\u2060-\u206f\u2800\u3164\ufeff\uffa0\ufff9-\ufffb\ufffe\uffff]|[\u{e0000}-\u{e0fff}]/gu;
/** Half of a surrogate pair. */
const LONE_SURROGATE = /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g;
/** More than four marks on one letter is decoration, not writing: they spill over the lines above and below. */
const STACKED_MARKS = /(\p{M}{4})\p{M}+/gu;

/** Text of any length: line breaks stay. */
export function cleanText(text: string): string {
  return text
    .normalize("NFC")
    .replace(/\r\n?|[\u0085\u2028\u2029]/g, "\n")
    .replace(/[\t\u000b\u000c]/g, " ")
    .replace(LONE_SURROGATE, "")
    .replace(UNSEEN, "")
    .replace(STACKED_MARKS, "$1")
    .trim();
}

/** A name: one line, single spaces. */
export function cleanLine(text: string): string {
  return cleanText(text).replace(/\s+/g, " ").trim();
}

/** False for text that would show as nothing at all. */
export function hasVisibleText(text: string): boolean {
  return text.replace(/[\p{C}\p{Z}\p{M}\u115f\u1160\u3164\uffa0\u2800]/gu, "").length > 0;
}

/**
 * A web address, invite link or email. Spell names and generated text are shown
 * to everyone, so neither may carry one. Needs a known ending or a scheme, so
 * "St. Elmo's Fire" and "Mr.Freeze.Frame" are fine.
 */
const LINK =
  /\b(?:https?:\/\/|www\.)\S|\b(?:discord\.gg|t\.me|bit\.ly|wa\.me)\b|[\w.+-]+@[\w-]+\.\w{2,}|\b[a-z0-9-]{2,}\.(?:com|net|org|io|gg|xyz|ru|shop|link|info|biz|site|online|app|dev|example)\b/i;

/** Short endings that are also words, so only in lower case and with no space around the dot. */
const SHORT_ENDING = /(?:^|[^\p{L}\p{N}-])[\p{L}\p{N}-]{2,}\.(?:co|in|me|tv|ai)(?![\p{L}\p{N}])/u;
/** An address with its dot written as a word or set apart. */
const WRITTEN_DOT = /[a-z0-9]\s*(?:[([]\s*dot\s*[)\]]|\sdot\s)\s*(?:com|net|org|gg|io|co|xyz)\b|[a-z0-9](?:\s+\.\s*|\.\s+)com\b/i;
const LONG_NUMBER = /\+\d(?:[\s().-]{0,2}\d){9,}|\d(?:[\s-]?\d){9,}/g;

/** Ten digits or more, as a phone number is written. A round or repeated number ("1000000000 Suns") is not one. */
function containsPhoneNumber(text: string): boolean {
  return (text.match(LONG_NUMBER) ?? []).some((number) => new Set(number.replace(/\D/g, "")).size >= 4);
}

export function containsLink(text: string): boolean {
  return LINK.test(text) || SHORT_ENDING.test(text) || WRITTEN_DOT.test(text) || containsPhoneNumber(text);
}
