// Feedback phrase pools (Master Doc 2.1, locked design). The server sends a band
// key only; the phrase is drawn at random per trigger so the same band never
// reads as a meter. Phrases are atmospheric: never a number, never a
// comparison with an earlier state, never the name of what they describe.
// shared/battle-feedback.test.ts enforces those rules on every phrase.

export type FeedbackBand = "strained" | "failing" | "broken";

export const FEEDBACK_POOLS: Record<FeedbackBand, readonly string[]> = {
  strained: [
    "Your thoughts feel heavy.",
    "Focus slips at the edges.",
    "A dull ache settles behind your eyes.",
    "The words of the spell come slowly.",
    "Something in you asks for quiet.",
    "The air hums a little too loudly.",
    "Your hands remember the shape, but only just.",
    "A grey weight leans on your shoulders.",
    "The edges of the field blur for a breath.",
  ],
  failing: [
    "The construct trembles.",
    "Your vision swims.",
    "The spell answers, thin and unsteady.",
    "Light bends wrong around your fingers.",
    "The shape you hold keeps coming apart.",
    "Your breath catches and the working shudders.",
    "The ground seems to tilt under the casting.",
    "What leaves your hands is a pale echo of it.",
    "A ringing fills your ears as the weave frays.",
  ],
  broken: [
    "Your mind goes blank.",
    "The spell gathers, and is simply gone.",
    "Nothing answers.",
    "The words fall out of your reach.",
    "Silence, where the working should be.",
    "Your hands move through empty air.",
    "The power pours out and finds no shape.",
    "For a moment you cannot recall what you meant to cast.",
    "The weave unravels as it begins.",
  ],
};

/** A phrase for the band. `avoid` is the phrase last shown, so two triggers in a row never repeat. */
export function pickFeedback(band: FeedbackBand, avoid?: string, random: () => number = Math.random): string {
  const pool = FEEDBACK_POOLS[band].filter((p) => p !== avoid);
  return pool[Math.floor(random() * pool.length)];
}
