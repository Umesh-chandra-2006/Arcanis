// The matching rules behind the word list (shared/profanity.ts), with no real
// words in them. A text is compared as a reader would see it: case, accents,
// look-alike letters, stretched letters and filler between letters make no
// difference. Only the comparison uses this form; what is stored and shown is
// the player's own text.

export interface WordLists {
  /** Matched inside longer words too. Only for words that no honest word contains. */
  anywhere: string[];
  /** Matched as whole words, with the endings listed for each. */
  words: Record<string, string[]>;
  /** Short forms, matched only when typed as one word. */
  typedAsOne?: string[];
  /** Words and phrases in Devanagari or Telugu script, matched whole. */
  native?: string[];
  /** Matched inside longer words in a mage name only, where words are often joined. */
  insideNames: string[];
  /** Honest phrases and words that contain a listed one. Patterns, on lower case text. */
  allowed: RegExp[];
}

const LOOK_ALIKE: Record<string, string> = {
  "а": "a", "в": "b", "с": "c", "ԁ": "d", "е": "e", "н": "h", "і": "i", "ј": "j", "к": "k", "м": "m", "о": "o", "р": "p", "ѕ": "s", "т": "t", "у": "u", "х": "x",
  "α": "a", "ε": "e", "ι": "i", "κ": "k", "ν": "v", "ο": "o", "ρ": "p", "τ": "t", "υ": "u",
  "ı": "i", "ø": "o", "ł": "l", "đ": "d", "ɡ": "g", "ß": "ss",
};

/** Signs and digits commonly written for a letter. No brackets: "(until" must stay "until". */
const WRITTEN_AS: Record<string, string> = {
  a: "a4@", b: "b8", e: "e3", i: "i1!|", l: "l1|", o: "o0", s: "s5$", t: "t7", u: "uv",
};

function fold(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/[\p{M}\p{Cf}]/gu, "")
    .toLowerCase()
    .replace(/[^\u0000-\u007f]/g, (char) => LOOK_ALIKE[char] ?? char);
}

/** One word as a pattern: each letter may be stretched or written as a sign, and inner vowels may be starred out. */
function pattern(word: string): string {
  const runs = word.match(/(.)\1*/g) ?? [];
  const spelled = runs
    .map((run, i) => {
      const letter = run[0];
      const inner = i > 0 && i < runs.length - 1;
      const signs = (WRITTEN_AS[letter] ?? letter) + (inner && "aeiou".includes(letter) ? "*" : "");
      return `[${signs}]${run.length > 1 ? `{${run.length},}` : "+"}`;
    })
    .join("");
  const starred = word.length >= 4 && word.length <= 6 ? `|${word[0]}\\*{${word.length - 2}}${word[word.length - 1]}` : "";
  return `(?:${spelled}${starred})`;
}

const oneOf = (words: string[]) => words.map(pattern).join("|");

/** Letters set apart one by one ("a b c d") are read as one word. */
const SPACED = /(?<![\p{L}\p{N}])[\p{L}\p{N}*@$!](?:[^\p{L}\p{N}*@$]{1,3}[\p{L}\p{N}*@$!](?![\p{L}\p{N}])){2,}/gu;
const joinSpaced = (text: string) => text.replace(SPACED, (run) => run.replace(/[^\p{L}\p{N}*@$!]/gu, ""));
/** Punctuation inside a word is dropped. */
const dropInner = (text: string) => text.replace(/(?<=[a-z0-9])[._~'\u2019\u00b7-]+(?=[a-z0-9])/g, "");
/** "OneTwo" is read as "One Two". */
const splitCapitals = (text: string) => text.replace(/([\p{Ll}\p{N}])(\p{Lu})/gu, "$1 $2").replace(/(\p{Lu})(\p{Lu}\p{Ll})/gu, "$1 $2");

/** Devanagari and Telugu letters and signs, without the scripts' digits and full stops. */
const NATIVE_LETTER = "[\\u0900-\\u0963\\u0971-\\u097f\\u0c00-\\u0c65]";
/** One form for the usual ways to write the same word: with or without the dot below, and either sign for a nasal. */
function foldNative(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u093c\p{Cf}]/gu, "")
    .normalize("NFC")
    .replace(/\u0901/g, "\u0902")
    .replace(/\u0923\u094d(?=\u0921)/g, "\u0902");
}

export function buildWordFilter(lists: WordLists): (text: string, options?: { mageName?: boolean }) => boolean {
  const whole = Object.entries(lists.words).map(([word, endings]) => `${pattern(word)}${endings.length ? `(?:${oneOf(endings)})?` : ""}`);
  const listed = new RegExp(`${oneOf(lists.anywhere)}|(?<![a-z])(?:${whole.join("|")})(?![a-z])`);
  const inside = new RegExp(oneOf(lists.insideNames));
  const typedAsOne = lists.typedAsOne?.length ? new RegExp(`(?<![a-z])(?:${lists.typedAsOne.join("|")})(?![a-z])`) : null;
  const native = lists.native?.length
    ? new RegExp(`(?<!${NATIVE_LETTER})(?:${lists.native.map((word) => foldNative(word).replace(/ /g, "\\s+")).join("|")})(?!${NATIVE_LETTER})`)
    : null;

  return (text, options = {}) => {
    if (!text) return false;
    if (native?.test(foldNative(text))) return true;
    const forms = [text];
    if (options.mageName) forms.push(splitCapitals(text));
    for (const form of forms) {
      const folded = lists.allowed.reduce((rest, honest) => rest.replace(honest, " "), fold(form));
      if (typedAsOne?.test(folded)) return true;
      for (const reading of [folded, joinSpaced(folded), dropInner(folded)]) {
        if (listed.test(reading)) return true;
        if (options.mageName && inside.test(reading)) return true;
      }
    }
    return false;
  };
}
