// The 36 platform base spells exactly as Master Doc 5.6 lists them (element,
// name, category, cast type). Three per element, seeded as that element's
// Basic, Advanced and Mega spell in list order. Stats come from the default
// Power Budget profile, so they sit inside the Master Doc caps.
import { computeBudgetSpec, defaultAllocation } from "../shared/power-budget";
import type { CastType, Category, Element, Tier } from "../shared/taxonomy";

export type BaseSpellRow = [Element, string, Category, Category | null, CastType, string, string];

// [element, name, category, secondary (Hybrid only), cast type, flavor, lore]
export const BASE_SPELLS: BaseSpellRow[] = [
  ["Fire", "Ember Lance", "Attack", null, "Instant", "A spear of molten fire erupts from the caster's palm and punches through the air.", "The first weapon ever forged in Arcanis, still smoldering."],
  ["Fire", "Conflagration Wave", "Attack", null, "Continuous", "A rolling wall of flame spreads outward, growing hungrier with every breath it takes.", "Fire does not advance. It inherits."],
  ["Fire", "Solar Collapse", "Attack", null, "Charged", "The caster gathers a dying sun between their hands, then lets it fall.", "For one heartbeat there are two dawns."],
  ["Water", "Tidal Strike", "Attack", null, "Instant", "A fist of seawater crashes into the foe with the weight of a full tide behind it.", "The sea keeps every promise it makes."],
  ["Water", "Undertow Bind", "Debuff", null, "Instant", "Unseen currents coil around the foe's limbs and drag their strength below.", "You do not feel the undertow until you are already going."],
  ["Water", "Abyssal Surge", "Attack", null, "Instant", "Black water from the deepest trench bursts upward in a crushing column.", "Pressure is only patience, measured in fathoms."],
  ["Wind", "Gale Slash", "Attack", null, "Instant", "A crescent of razor wind leaves the caster's hand faster than the eye can follow.", "The wind has never once apologized."],
  ["Wind", "Vortex Cage", "Debuff", null, "Channeled", "Spiralling winds tighten around the foe, stealing breath and balance turn after turn.", "A cage with no bars holds best."],
  ["Wind", "Tempest Collapse", "Attack", null, "Charged", "The sky folds inward on a single point, and everything in it is pulled to the centre.", "Storms end. This one finishes."],
  ["Earth", "Stone Fist", "Physical", null, "Instant", "Granite sheathes the caster's arm for one bone-breaking blow.", "The mountain lends its hand, never its mercy."],
  ["Earth", "Tremor Field", "Environmental", null, "Instant", "The ground ripples like water, and footing becomes a memory.", "Every battlefield belongs to the earth first."],
  ["Earth", "Tectonic Ruin", "Attack", null, "Charged", "Plates of bedrock rear up and slam together where the foe stands.", "Continents have collided over less."],
  ["Lightning", "Spark Bolt", "Attack", null, "Instant", "A needle of lightning leaps from fingertip to target before the thought is finished.", "Faster than regret."],
  ["Lightning", "Chain Arc", "Attack", null, "Continuous", "Lightning skips from point to point, restless, never striking the same way twice.", "It does not choose a target. It chooses a path."],
  ["Lightning", "Thunderclap Sovereign", "Attack", null, "Instant", "The whole sky discharges through one upraised hand.", "When it speaks, the thunder is only the echo."],
  ["Void", "Null Touch", "Drain", null, "Instant", "A palm of nothingness brushes the foe and takes a little of what they are.", "The void does not steal. It simply keeps."],
  ["Void", "Void Fracture", "Hybrid", "Debuff", "Instant", "A crack opens in the air, wounding the foe and swallowing the force of their next blow.", "Some doors open onto less than nothing."],
  ["Void", "Oblivion Pull", "Hybrid", "Debuff", "Charged", "A widening tear in the world drags the foe halfway out of existence.", "Half of you returning is still a kind of mercy."],
  ["Arcane", "Arcane Bolt", "Attack", null, "Instant", "A clean bolt of raw mana, owing nothing to any element.", "Before fire or frost, there was simply will given shape."],
  ["Arcane", "Runic Amplifier", "Buff", null, "Trap", "A rune hangs unseen in the air, waiting to pour its strength into the caster's next strike.", "The best spell is the one cast before the fight."],
  ["Arcane", "Spell Cascade", "Attack", null, "Channeled", "Three bolts of mana fall in sequence, each fed by the one before.", "One spell is a statement. Three are an argument."],
  ["Light", "Radiant Strike", "Attack", null, "Instant", "A beam of pure light lances out, too bright to look at and too fast to dodge.", "Dawn has never lost a duel."],
  ["Light", "Aura Veil", "Defense", null, "Trap", "A shimmering veil waits around the caster and hardens the instant a blow lands.", "Light bends for those who ask kindly."],
  ["Light", "Divine Convergence", "Hybrid", "Debuff", "Charged", "Every ray in the sky bends to a single point, searing the foe and blinding their aim.", "All light arrives eventually. This arrives at once."],
  ["Shadow", "Shadow Grasp", "Drain", null, "Instant", "Tendrils of shadow seize the foe and drink a measure of their life.", "Your shadow has always been hungry."],
  ["Shadow", "Umbral Cloak", "Defense", null, "Instant", "Darkness wraps the caster like a second skin, and blows land on nothing.", "You cannot strike what the dark has already claimed."],
  ["Shadow", "Soul Devour", "Drain", null, "Channeled", "The caster's shadow opens like a mouth and feeds, turn after turn.", "It eats slowly, so that you may watch."],
  ["Nature", "Thorn Whip", "Attack", null, "Instant", "A barbed vine cracks through the air and bites deep.", "The forest remembers every axe."],
  ["Nature", "Verdant Surge", "Hybrid", "Regen", "Instant", "A rush of green life strikes the foe and knits the caster's wounds in the same breath.", "What the wild takes, it also gives."],
  ["Nature", "World Root", "Summon", null, "Continuous", "A vast root heaves up from below, alive and watchful, and fights at the caster's side.", "Older than the first name for tree."],
  ["Frost", "Ice Shard", "Attack", null, "Instant", "A splinter of ancient ice, sharp enough to pierce steel.", "Winter needs only a small opening."],
  ["Frost", "Frost Field", "Environmental", null, "Continuous", "Cold creeps outward across the ground until the whole field belongs to winter.", "The cold does not arrive. It was always here, waiting."],
  ["Frost", "Glacial Entombment", "Hybrid", "Debuff", "Charged", "A glacier closes around the foe, sealing body and resolve alike in blue ice.", "Glaciers keep what they are given."],
  ["Chaos", "Entropy Bolt", "Attack", null, "Instant", "A bolt that cannot decide what it is, and hurts differently every time.", "Roll the dice. The dice are also on fire."],
  ["Chaos", "Reality Crack", "Hybrid", "Environmental", "Instant", "The world splinters like glass where the spell lands, and the ground is never quite the same.", "Reality is a habit, and habits break."],
  ["Chaos", "Unraveling", "Attack", null, "Instant", "Everything the spell touches forgets, briefly, how to exist.", "It may do nothing. It may do everything. It has never done the same thing twice."],
];

export const TIER_BY_ORDER: Tier[] = ["Basic", "Advanced", "Mega"];

/** Tier and stats for every base spell, in list order. */
export function baseSpellStats() {
  const perElement = new Map<Element, number>();
  return BASE_SPELLS.map(([element, name, category, secondary, castType, flavorText, loreLine]) => {
    const index = perElement.get(element) ?? 0;
    perElement.set(element, index + 1);
    const tier = TIER_BY_ORDER[index];
    const spec = computeBudgetSpec({ tier, element, category, castType });
    return { element, name, category, secondary, castType, flavorText, loreLine, tier, spec, stats: defaultAllocation(spec) };
  });
}
