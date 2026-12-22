import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import type { inferRouterOutputs } from "@trpc/server";
import { toast } from "sonner";
import { Flag, Hourglass, Mail, Shield, Swords, Target } from "lucide-react";
import type { AppRouter } from "../../../server/routers";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/contexts/AuthContext";
import { Page } from "@/components/layout/page";
import { Panel } from "@/components/game/panel";
import { ElementIcon } from "@/components/game/element-icon";
import { Minigame, type MinigameEvent } from "@/components/battle/Minigame";
import { useNameGate } from "@/components/NameDialog";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";
import { AVATAR_CHOICES, BATTLE, type AvatarChoice } from "@shared/battle";
import { pickFeedback, type FeedbackBand } from "@shared/battle-feedback";

type Screen = NonNullable<inferRouterOutputs<AppRouter>["battles"]["current"]>;
type BattleEvent = Screen["view"]["events"][number];
type Directive = "attack" | "defend" | "support";

const STRAIN_LABEL = { light: "Light", moderate: "Moderate", heavy: "Heavy" } as const;
const RESULT_COPY = { won: ["Victory", "Your foe's deck lies broken."], lost: ["Defeat", "The field is theirs, this time."], draw: ["Stalemate", "Neither mage could finish it."] } as const;

const ENDING_COPY = {
  exhausted: "Neither mage had mana left to cast, so the one with more health took the field.",
  turn_limit: "The bout ran its full length, so the one with more health took the field.",
} as const;

/** One tip at a time in the first battle. Will is never mentioned (Master Doc 2.1): nothing here may hint at it. */
function tipFor(screen: Screen, casts: number, outOfMana: boolean): string {
  if (outOfMana) return "You have no mana left for another spell. Hold your turn, and what you have already cast keeps working.";
  if (screen.view.opponent.summon) return "Your opponent has a summon. You can aim at it, or go straight for the mage.";
  if (casts === 0) return "Pick a spell. A short trial of hand and eye follows, and the better you do, the harder it lands.";
  if (casts === 1) return "Every spell costs mana, and mana does not return by itself. Look at the cost on each card before you choose.";
  if (casts === 2) return "The ground matters: elsewhere it strengthens some elements and weakens others. Here it favours no one.";
  return "Bring their health to nothing before they do the same to you. You have 45 seconds for each turn.";
}

function Bar({ label, value, max, tone }: { label: string; value: number; max: number; tone: "hp" | "mp" }) {
  return (
    <div className="flex flex-col gap-1">
      <div className="flex justify-between text-[11px] uppercase tracking-wider text-muted-foreground">
        <span>{label}</span>
        <span className="tabular-nums">
          {value} / {max}
        </span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-muted">
        <div className={cn("h-full transition-all duration-500", tone === "hp" ? "bg-destructive/80" : "bg-primary/80")} style={{ width: `${Math.max(0, Math.min(100, (value / max) * 100))}%` }} />
      </div>
    </div>
  );
}

function Mage({ title, c, spellName, mine }: { title: string; c: Screen["view"]["opponent"]; spellName: (id: string | null) => string | null; mine: boolean }) {
  const states = [
    c.chargingSpellId && `Gathering ${spellName(c.chargingSpellId) ?? "a spell"}`,
    c.sustainedSpellId && `Sustaining ${spellName(c.sustainedSpellId) ?? "a spell"}`,
    c.trapSet && (mine ? "Your trap is set" : "A trap is set"),
    c.effects.some((e) => e.kind === "shield") && "Warded",
    c.effects.some((e) => e.kind === "weaken") && "Weakened",
    c.effects.some((e) => e.kind === "blind") && "Dazzled",
    c.effects.some((e) => e.kind === "empower") && "Empowered",
  ].filter(Boolean) as string[];
  return (
    <Panel title={title} gold={mine}>
      <div className="flex flex-col gap-3">
        <p className="font-serif text-lg font-semibold">{c.name}</p>
        <Bar label="Health" value={c.hp} max={c.maxHp} tone="hp" />
        <Bar label="Mana" value={c.mp} max={c.maxMp} tone="mp" />
        {c.summon && (
          <div className="rounded-md border border-border/60 p-2">
            <p className="mb-1 text-xs text-muted-foreground">
              {c.summon.name}
              {c.summon.unstable ? ", unsteady" : ""}
            </p>
            <Bar label="Summon" value={c.summon.hp} max={c.summon.maxHp} tone="hp" />
          </div>
        )}
        {states.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {states.map((s) => (
              <span key={s} className="rounded-full border border-border/70 px-2 py-0.5 text-[11px] text-muted-foreground">
                {s}
              </span>
            ))}
          </div>
        )}
      </div>
    </Panel>
  );
}

function describe(e: BattleEvent, you: string, foe: string, mine: boolean): string | null {
  const who = mine ? you : foe;
  const other = mine ? foe : you;
  const their = mine ? "Your" : `${foe}'s`;
  switch (e.type) {
    case "cast":
      return `${who} cast ${e.name}.`;
    case "cast_failed":
      return `${their} spell gathers and comes to nothing.`;
    case "knockoff":
      return `${their} casting wavers.`;
    case "pass":
      return `${who} held back.`;
    case "timeout":
      return `${who} ran out of time.`;
    case "hit":
      return e.target === "summon" ? `${e.amount} damage to ${mine ? `${foe}'s` : "your"} summon.` : `${e.amount} damage to ${other === you ? "you" : other}.`;
    case "heal":
      return `${who} recovered ${e.amount} health.`;
    case "restore_mp":
      return `${who} recovered ${e.amount} mana.`;
    case "backlash":
      return `${who} took ${e.amount} from the backlash.`;
    case "effect":
      return e.kind === "shield" ? `A ward rises around ${mine ? "you" : foe}.` : e.kind === "empower" ? `${their} next strikes are empowered.` : e.kind === "blind" ? `${other === you ? "Your" : `${foe}'s`} aim is dazzled.` : `${other === you ? "You are" : `${foe} is`} weakened.`;
    case "trap_set":
      return `${who} set a trap.`;
    case "trap_triggered":
      return `${their} trap springs: ${e.name}.`;
    case "trap_dispelled":
      return `${who} dispelled a trap.`;
    case "charge_started":
      return `${who} began gathering ${e.name}.`;
    case "charge_released":
      return `${e.name} is unleashed.`;
    case "interrupted":
      return `${e.name} is broken apart.`;
    case "sustain_started":
      return `${e.name} takes hold.`;
    case "sustain_ended":
      return `${their} sustained spell ends.`;
    case "summon_appeared":
      return `${e.name} answers ${mine ? "your" : `${foe}'s`} call.`;
    case "summon_acted":
      return `${e.name} ${e.kind === "defend" ? "stands guard" : e.kind === "support" ? "tends its mage" : "strikes"}.`;
    case "summon_unstable":
      return `${e.name} grows unsteady.`;
    case "summon_gone":
      return `${e.name} fades.`;
    case "terrain_shift":
      return `The ground shifts toward ${e.element}.`;
    case "terrain_round":
      return `The field favours ${e.element} this round.`;
    case "forfeit":
      return `${who} left the field.`;
    default:
      return null;
  }
}

function Fight({ screen, onScreen, onLeave }: { screen: Screen; onScreen: (s: Screen) => void; onLeave: () => void }) {
  const utils = trpc.useUtils();
  // A refused action often means this screen is behind the server (another tab, a timer that ran out): show the real state.
  const refresh = () => utils.battles.get.fetch({ battleId: screen.id }).then(onScreen).catch(() => {});
  const fail = (e: { message: string }) => {
    toast.error(e.message);
    void refresh();
  };
  const beginCast = trpc.battles.beginCast.useMutation({ onSuccess: onScreen, onError: fail });
  const submitCast = trpc.battles.submitCast.useMutation({ onSuccess: onScreen, onError: fail });
  const pass = trpc.battles.pass.useMutation({ onSuccess: onScreen, onError: fail });
  const forfeit = trpc.battles.forfeit.useMutation({ onSuccess: onScreen, onError: fail });
  const busy = beginCast.isPending || submitCast.isPending || pass.isPending || forfeit.isPending;

  const { view, deck } = screen;
  const [target, setTarget] = useState<"mage" | "summon">("mage");
  const [release, setRelease] = useState(false);
  const [summonSkill, setSummonSkill] = useState<string | undefined>();
  const [choosing, setChoosing] = useState<string | null>(null);
  const names = useMemo(() => new Map(deck.map((d) => [d.id, d.name])), [deck]);
  const spellName = (id: string | null) => (id ? names.get(id) ?? null : null);
  const castable = new Map(view.self.castable.map((c) => [c.spellId, c.mpCost]));
  // A controlled summon takes one command a turn; with none it idles.
  const fielded = deck.find((d) => d.id === view.self.summon?.spellId)?.summon;
  const controlled = fielded?.mode === "controlled" ? fielded : null;

  // The server's clock, so the countdown does not depend on this device's.
  const offset = useRef(0);
  useEffect(() => {
    offset.current = screen.serverNow - Date.now();
  }, [screen.serverNow]);
  const [left, setLeft] = useState<number | null>(null);
  useEffect(() => {
    if (screen.turnDeadline === null) return setLeft(null);
    const tick = () => setLeft(Math.max(0, Math.ceil((screen.turnDeadline! - (Date.now() + offset.current)) / 1000)));
    tick();
    const id = setInterval(tick, 500);
    return () => clearInterval(id);
  }, [screen.turnDeadline]);
  // When the timer runs out the server plays the turn; fetch what it did.
  const expired = left === 0 && !screen.minigame && !busy;
  useEffect(() => {
    if (!expired) return;
    const id = setTimeout(refresh, 1500);
    return () => clearTimeout(id);
  }, [expired, screen.id, screen.serverNow]); // eslint-disable-line react-hooks/exhaustive-deps

  // A feedback event carries a band key only; the phrase is drawn here, at random, and never repeats back to back.
  const feedbackCount = view.events.filter((e) => e.type === "feedback").length;
  const [phrase, setPhrase] = useState<string | null>(null);
  const lastPhrase = useRef<string | undefined>(undefined);
  const seenFeedback = useRef(feedbackCount);
  useEffect(() => {
    if (feedbackCount <= seenFeedback.current) return;
    seenFeedback.current = feedbackCount;
    const band = [...view.events].reverse().find((e) => e.type === "feedback")?.band;
    if (band !== "strained" && band !== "failing" && band !== "broken") return;
    const next = pickFeedback(band satisfies FeedbackBand, lastPhrase.current);
    lastPhrase.current = next;
    setPhrase(next);
    const id = setTimeout(() => setPhrase(null), 5000);
    return () => clearTimeout(id);
  }, [feedbackCount]); // eslint-disable-line react-hooks/exhaustive-deps

  const log = useMemo(
    () =>
      view.events
        .map((e, i) => ({ i, turn: e.turn, text: describe(e, "You", screen.opponent.name, e.side === view.you) }))
        .filter((x): x is { i: number; turn: number; text: string } => x.text !== null)
        .slice(-40)
        .reverse(),
    [view.events, view.you, screen.opponent.name]
  );

  const cast = (spellId: string, directive?: Directive) => {
    setChoosing(null);
    beginCast.mutate({ battleId: screen.id, spellId, target: view.opponent.summon ? target : undefined, directive, summonSkill, release: release || undefined });
    setRelease(false);
  };
  const choose = (spellId: string) => {
    const summon = deck.find((d) => d.id === spellId)?.summon;
    const offered = summon?.mode === "autonomous" ? [...new Set(summon.skills.map((s) => s.directive))] : [];
    if (offered.length > 1) setChoosing(spellId);
    else cast(spellId, offered[0]);
  };
  const pending = screen.minigame;
  const casts = view.events.filter((e) => e.type === "cast" && e.side === view.you).length;
  const outOfMana = view.yourTurn && view.self.castable.length === 0;
  const pendingSpell = useRef<string>("");
  const result = screen.result ? RESULT_COPY[screen.result] : null;

  return (
    <Page
      title={screen.view.terrain.name}
      subtitle={[
        screen.opponent.type === "system_bot" ? "Training bout against a practice construct" : `Open Brawl against ${screen.opponent.name}'s deck`,
        view.terrain.shiftElement && `shifted toward ${view.terrain.shiftElement}`,
        view.terrain.roundElement && `${view.terrain.roundElement} favoured this round`,
      ]
        .filter(Boolean)
        .join(", ")}
      action={
        result ? (
          <Button onClick={onLeave}>Leave the field</Button>
        ) : (
          <Button variant="outline" size="sm" disabled={busy} onClick={() => forfeit.mutate({ battleId: screen.id })}>
            <Flag /> Yield
          </Button>
        )
      }
    >
      {pending && <Minigame key={pending.deadline} layout={pending.layout} spellName={pendingSpell.current} onDone={(events: MinigameEvent[]) => submitCast.mutate({ battleId: screen.id, events })} />}

      {screen.guided && !result && (
        <Panel title="Your first battle">
          <p className="text-sm">{tipFor(screen, casts, outOfMana)}</p>
        </Panel>
      )}

      <div className="grid gap-5 md:grid-cols-2">
        <Mage title="You" c={view.self} spellName={spellName} mine />
        <Mage title={screen.opponent.type === "system_bot" ? "Training opponent" : "Opponent"} c={view.opponent} spellName={() => null} mine={false} />
      </div>

      <div aria-live="polite" className="min-h-6 text-center font-serif text-base italic text-muted-foreground">
        {phrase}
      </div>

      {result ? (
        <Panel gold>
          <div className="flex flex-col items-center gap-2 py-6 text-center">
            <h2 className="font-serif text-3xl font-semibold">{result[0]}</h2>
            <p className="text-sm text-muted-foreground">{result[1]}</p>
            {(screen.ending === "exhausted" || screen.ending === "turn_limit") && <p className="text-sm text-muted-foreground">{ENDING_COPY[screen.ending]}</p>}
            {screen.guided && <p className="text-sm text-muted-foreground">That is a battle. Your deck is saved: change it as you like, then face another mage's.</p>}
            <Button className="mt-3" onClick={onLeave}>
              <Swords /> Back to the lists
            </Button>
          </div>
        </Panel>
      ) : (
        <Panel
          title={view.yourTurn ? "Your turn" : "Their turn"}
          gold={view.yourTurn}
          action={
            left !== null && (
              <span className={cn("flex items-center gap-1 text-xs tabular-nums", left <= 10 ? "text-destructive" : "text-muted-foreground")}>
                <Hourglass className="size-3.5" /> {left}s
              </span>
            )
          }
        >
          <div className="flex flex-col gap-4">
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {deck.map((spell) => {
                const cost = castable.get(spell.id);
                const usable = view.yourTurn && cost !== undefined && !busy && !pending;
                return (
                  <button
                    key={spell.id}
                    type="button"
                    disabled={!usable}
                    onClick={() => {
                      pendingSpell.current = spell.name;
                      choose(spell.id);
                    }}
                    className={cn("flex flex-col gap-1 rounded-md border p-3 text-left transition-colors", usable ? "border-primary/50 hover:bg-primary/10" : "border-border/50 opacity-50")}
                  >
                    <span className="flex items-center gap-2 font-serif font-semibold">
                      <ElementIcon element={spell.element} /> {spell.name}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {spell.category}, {spell.castType}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {cost !== undefined ? `${cost} mana` : "Out of reach"} · {STRAIN_LABEL[spell.strain]} strain
                    </span>
                  </button>
                );
              })}
            </div>

            {choosing && (
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span className="text-muted-foreground">Its charge:</span>
                {[...new Set(deck.find((d) => d.id === choosing)?.summon?.skills.map((s) => s.directive) ?? [])].map((d) => (
                  <Button key={d} size="sm" variant="outline" onClick={() => cast(choosing, d)}>
                    {d === "attack" ? "Attack" : d === "defend" ? "Defend" : "Support"}
                  </Button>
                ))}
              </div>
            )}

            {outOfMana && !screen.guided && <p className="text-sm text-muted-foreground">You have no mana left for another spell. Hold your turn.</p>}

            <div className="flex flex-wrap items-center gap-2">
              {view.opponent.summon && (
                <Button size="sm" variant="outline" onClick={() => setTarget(target === "mage" ? "summon" : "mage")}>
                  <Target /> Aim at: {target === "mage" ? "the mage" : view.opponent.summon.name}
                </Button>
              )}
              {view.self.sustainedSpellId && (
                <Button size="sm" variant={release ? "default" : "outline"} onClick={() => setRelease(!release)}>
                  {release ? "Releasing" : "Release"} {spellName(view.self.sustainedSpellId)}
                </Button>
              )}
              {controlled?.skills.map((skill) => (
                <Button key={skill.key} size="sm" variant={summonSkill === skill.key ? "default" : "outline"} onClick={() => setSummonSkill(summonSkill === skill.key ? undefined : skill.key)}>
                  <Shield /> {skill.name}
                </Button>
              ))}
              <Button size="sm" variant={outOfMana ? "default" : "ghost"} className="ml-auto" disabled={!view.yourTurn || busy || !!pending} onClick={() => pass.mutate({ battleId: screen.id, summonSkill, release: release || undefined })}>
                Hold this turn
              </Button>
            </div>
          </div>
        </Panel>
      )}

      <Panel title="Battle log">
        <ol className="flex max-h-64 flex-col gap-1 overflow-y-auto text-sm">
          {log.map((line) => (
            <li key={line.i} className="flex gap-3">
              <span className="w-6 shrink-0 text-right text-xs tabular-nums text-muted-foreground/60">{line.turn}</span>
              <span>{line.text}</span>
            </li>
          ))}
          {!log.length && <li className="text-muted-foreground">The field is quiet.</li>}
        </ol>
      </Panel>
    </Page>
  );
}

function Lobby({ onScreen }: { onScreen: (s: Screen) => void }) {
  const { isAuthenticated } = useAuth();
  const utils = trpc.useUtils();
  const deck = trpc.battles.deck.useQuery(undefined, { enabled: isAuthenticated });
  const mine = trpc.spells.mySpells.useQuery(undefined, { enabled: isAuthenticated });
  const base = trpc.spells.baseSpells.useQuery(undefined, { staleTime: 10 * 60_000 });
  const recent = trpc.battles.recent.useQuery(undefined, { enabled: isAuthenticated });
  const inbox = trpc.battles.inbox.useQuery(undefined, { enabled: isAuthenticated });
  const fail = (e: { message: string }) => toast.error(e.message);
  const save = trpc.battles.saveDeck.useMutation({
    onSuccess: (saved) => {
      utils.battles.deck.setData(undefined, saved);
      toast.success("Deck saved");
    },
    onError: fail,
  });
  const start = trpc.battles.start.useMutation({ onSuccess: onScreen, onError: fail });
  const startGuided = trpc.battles.startGuided.useMutation({
    onSuccess: (s) => {
      void utils.battles.deck.invalidate();
      onScreen(s);
    },
    onError: fail,
  });
  // Opponents see the player's name, so it is asked for before the first deck is stored.
  const { gate, dialog } = useNameGate();
  const firstTime = deck.data === null && recent.data?.length === 0;
  const markRead = trpc.battles.markInboxRead.useMutation({ onSuccess: () => utils.battles.inbox.invalidate() });

  const [picked, setPicked] = useState<string[]>([]);
  const [avatar, setAvatar] = useState<AvatarChoice>("ashen");
  useEffect(() => {
    if (deck.data) {
      setPicked(deck.data.spellIds);
      setAvatar(deck.data.avatar);
    }
  }, [deck.data]);

  // A spell still in research has not been granted, so it cannot be fielded.
  const spells = useMemo(() => [...(mine.data ?? []).filter((s) => !s.researching), ...(base.data ?? [])].filter((s) => (BATTLE.deckTiers as readonly string[]).includes(s.tier)), [mine.data, base.data]);
  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : p.length < BATTLE.deckMax ? [...p, id] : p));
  const saved = !!deck.data && deck.data.avatar === avatar && deck.data.spellIds.length === picked.length && deck.data.spellIds.every((id) => picked.includes(id));
  const ready = !!deck.data && saved;
  const unread = (inbox.data ?? []).filter((n) => !n.read);

  return (
    <Page title="Battle" subtitle="Field a deck of your spells against another mage's. They need not be awake for it.">
      {dialog}
      {firstTime && (
        <Panel title="Your first battle" gold>
          <div className="flex flex-col items-start gap-3">
            <p className="text-sm text-muted-foreground">Learn the field against a practice construct. Choose your mage below, and we will build you a first deck from your own spells and a few of the old ones.</p>
            <Button disabled={startGuided.isPending} onClick={() => gate(() => startGuided.mutate({ avatar }))}>
              <Swords /> Fight your first battle
            </Button>
          </div>
        </Panel>
      )}

      {unread.length > 0 && (
        <Panel title="Word from the field" gold action={<Button size="sm" variant="ghost" onClick={() => markRead.mutate()}>Dismiss</Button>}>
          <ul className="flex flex-col gap-2">
            {unread.map((n) => (
              <li key={n.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <span className="flex items-center gap-2">
                  <Mail className="size-4 text-muted-foreground" /> {String(n.payload.byName ?? "A mage")} just defeated your deck.
                </span>
                {typeof n.payload.byUserId === "number" && (
                  <Button size="sm" disabled={!ready || start.isPending} onClick={() => start.mutate({ mode: "brawl", rematchUserId: n.payload.byUserId as number })}>
                    Rematch
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </Panel>
      )}

      <Panel title="Your mage">
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
          {AVATAR_CHOICES.map((a) => (
            <button key={a.key} type="button" onClick={() => setAvatar(a.key)} className={cn("flex flex-col gap-1 rounded-md border p-3 text-left", avatar === a.key ? "border-primary bg-primary/10" : "border-border/60 hover:bg-muted/40")}>
              <span className="font-serif font-semibold">{a.name}</span>
              <span className="text-xs text-muted-foreground">{a.note}</span>
              <span className="text-xs tabular-nums text-muted-foreground">
                Health {a.hp} · Mana {a.mp}
              </span>
            </button>
          ))}
        </div>
      </Panel>

      <Panel
        title="Your deck"
        action={
          <span className="text-xs tabular-nums text-muted-foreground">
            {picked.length} of {BATTLE.deckMax}
          </span>
        }
      >
        {mine.isLoading || base.isLoading ? (
          <div className="flex h-32 items-center justify-center">
            <Spinner className="size-6" />
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {spells.map((spell) => {
                const on = picked.includes(spell.id);
                return (
                  <button key={spell.id} type="button" onClick={() => toggle(spell.id)} className={cn("flex flex-col gap-0.5 rounded-md border p-2.5 text-left", on ? "border-primary bg-primary/10" : "border-border/60 hover:bg-muted/40")}>
                    <span className="flex items-center gap-2 font-serif text-sm font-semibold">
                      <ElementIcon element={spell.element} /> {spell.name}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {spell.tier} {spell.category}, {spell.castType}
                      {spell.isPlatformSpell ? "" : " · yours"}
                    </span>
                  </button>
                );
              })}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button disabled={saved || picked.length < BATTLE.deckMin || save.isPending} onClick={() => gate(() => save.mutate({ spellIds: picked, avatar }))}>
                {saved ? "Deck saved" : "Save deck"}
              </Button>
              <span className="text-xs text-muted-foreground">
                Choose {BATTLE.deckMin} to {BATTLE.deckMax} spells.
              </span>
            </div>
          </div>
        )}
      </Panel>

      <Panel title="Take the field" gold>
        <div className="flex flex-wrap items-center gap-3">
          <Button disabled={!ready || start.isPending} onClick={() => start.mutate({ mode: "brawl" })}>
            <Swords /> Open Brawl
          </Button>
          <Button variant="outline" disabled={!ready || start.isPending} onClick={() => start.mutate({ mode: "training" })}>
            Training bout
          </Button>
          <span className="text-xs text-muted-foreground">{ready ? "Open Brawl pits you against another mage's stored deck. If none is near your strength you meet a practice construct, and it says so." : "Save a deck first."}</span>
        </div>
      </Panel>

      {(recent.data?.length ?? 0) > 0 && (
        <Panel title="Recent battles">
          <ul className="flex flex-col gap-1.5 text-sm">
            {recent.data!.map((b) => (
              <li key={b.id} className="flex flex-wrap items-center justify-between gap-2">
                <span>
                  {b.opponentType === "system_bot" ? "Practice construct" : b.opponentName}
                  <span className="text-muted-foreground">, {b.turns} turns</span>
                </span>
                <span className="flex items-center gap-3">
                  <span className={cn("text-xs uppercase tracking-wider", b.result === "won" ? "text-primary" : "text-muted-foreground")}>{b.result ?? "under way"}</span>
                  {b.opponentUserId !== null && b.result !== null && (
                    <Button size="sm" variant="ghost" disabled={!ready || start.isPending} onClick={() => start.mutate({ mode: "brawl", rematchUserId: b.opponentUserId! })}>
                      Rematch
                    </Button>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </Panel>
      )}
    </Page>
  );
}

/** Async battles (Master Doc 11): the deck builder and lobby, then the fight itself. */
export default function Battle() {
  const { isAuthenticated, isLoading } = useAuth();
  const navigate = useNavigate();
  const utils = trpc.useUtils();
  const current = trpc.battles.current.useQuery(undefined, { enabled: isAuthenticated, refetchOnWindowFocus: false });
  const [screen, setScreen] = useState<Screen | null>(null);

  useEffect(() => {
    if (!isLoading && !isAuthenticated) navigate("/signin");
  }, [isLoading, isAuthenticated, navigate]);
  useEffect(() => {
    if (current.data) setScreen(current.data);
  }, [current.data]);

  if (isLoading || current.isLoading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <Spinner className="size-6" />
      </div>
    );
  }
  if (screen) {
    return (
      <Fight
        screen={screen}
        onScreen={setScreen}
        onLeave={() => {
          setScreen(null);
          utils.battles.current.setData(undefined, null);
          utils.battles.recent.invalidate();
        }}
      />
    );
  }
  return <Lobby onScreen={setScreen} />;
}
