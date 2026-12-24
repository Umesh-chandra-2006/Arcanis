import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import { trpc } from "@/lib/trpc";
import { Page } from "@/components/layout/page";
import { useAuth } from "@/contexts/AuthContext";
import { Panel } from "@/components/game/panel";
import { PotentialNote, SpellCardWrapper, SpellStats } from "@/components/SpellCard";
import { ElementIcon } from "@/components/game/element-icon";
import { SparkDots } from "@/components/SparkDots";
import { SparkPacksDialog } from "@/components/SparkPacks";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "sonner";
import { mapSpellToCardProps, type SpellCardProps } from "@/lib/adapters";
import { ShareButtons } from "@/components/ShareButtons";
import { AI_INPUT_NOTICE } from "@/lib/legal";
import { ForgeQueuePanel } from "@/components/ForgeQueue";
import { EXAMPLE_PROMPTS } from "@/lib/example-prompts";
import { clearDraft, markDraftDelivered, readDraft } from "@/lib/draft";
import { FEATURES, SPARK } from "@shared/constants";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { CodexAsk } from "@/components/Codex";
import { FirstSpellFeedbackDialog } from "@/components/Feedback";
import type { Phase0Spell } from "@/lib/adapters";
import {
  Wand2,
  Sparkles,
  Loader2,
  BookOpen,
  LogOut,
  Hourglass,
} from "lucide-react";
import { CREATION_ENABLED, type CreationCategory, type Element } from "@shared/taxonomy";

const ELEMENTS = CREATION_ENABLED.elements;
const CATEGORIES = CREATION_ENABLED.categories;

const FORGE_STEPS = [
  "Reading your words…",
  "Forging flavor and lore…",
  "Calling the elemental flame…",
  "Sealing the card…",
];

/** Waits between tries when the connection drops while the forge works. */
const RECONNECT_WAITS_MS = [1500, 4000, 8000];
const CONNECTION_LOST =
  "The connection dropped. If the forge finished, your spell is in your Spellbook. Pressing Forge Spell again for the same design never spends a second Spark.";

function newRequestId(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** The server never answered: no signal, or a proxy gave up. An answer from the API, even a refusal, always carries data. */
const isLostConnection = (error: any) => !error?.data;

/**
 * The element and category of a design that began as a landing page example.
 * Read from this browser's storage, so only values the form offers are taken.
 * These must be the form's first values: the Select blanks a value set right after it mounts.
 */
function exampleKind(): { element: string; category: string } | null {
  const draft = readDraft();
  if (!draft?.element || !draft.category) return null;
  const known = (ELEMENTS as readonly string[]).includes(draft.element) && (CATEGORIES as readonly string[]).includes(draft.category);
  return known ? { element: draft.element, category: draft.category } : null;
}

export default function Create() {
  const { user, isAuthenticated, isLoading, logout, setHoldWelcome } = useAuth();
  const navigate = useNavigate();

  const [name, setName] = useState("");
  const [element, setElement] = useState<string>(() => exampleKind()?.element ?? "Fire");
  const [category, setCategory] = useState<string>(() => exampleKind()?.category ?? "Attack");
  const [description, setDescription] = useState("");
  const [phase, setPhase] = useState<"form" | "forging" | "done">("form");
  const [stepIndex, setStepIndex] = useState(0);
  const [created, setCreated] = useState<Phase0Spell | null>(null);
  // Spending Spark is always confirmed first (founder, 2026-10-15).
  const [confirming, setConfirming] = useState(false);
  const [firstSpell, setFirstSpell] = useState(false);
  const [feedbackOpen, setFeedbackOpen] = useState(false);

  const sparkBalance = trpc.spells.sparkBalance.useQuery(undefined, {
    enabled: isAuthenticated,
  });
  const createSpell = trpc.spells.create.useMutation();
  const mySpells = trpc.spells.mySpells.useQuery(undefined, { enabled: isAuthenticated });
  const feedbackGiven = trpc.feedback.given.useQuery(undefined, { enabled: isAuthenticated, staleTime: Infinity });
  const [zeroOpen, setZeroOpen] = useState(false);
  const [zeroShown, setZeroShown] = useState(false);
  const trackEvent = trpc.analytics.track.useMutation();
  const utils = trpc.useUtils();
  /** The last press that got no answer. The same design pressed again is the same press. */
  const unanswered = useRef<{ design: string; requestId: string } | null>(null);
  const [reconnecting, setReconnecting] = useState(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    // Wait for the session check; a reload must not bounce a signed-in player.
    if (!isLoading && !isAuthenticated) {
      navigate("/");
    }
  }, [isAuthenticated, isLoading, navigate]);

  // Try before signup: a design written on the landing page waits here. It is
  // cleared only once the spell is made, so a reload or a detour does not lose it.
  useEffect(() => {
    if (!isAuthenticated) return;
    const draft = readDraft();
    if (!draft) return;
    markDraftDelivered();
    setName(draft.name);
    setDescription(draft.description);
    toast.message("Your design is waiting", {
      description: exampleKind() ? "Change anything you like, then press Forge Spell." : "Choose its element and category, then press Forge Spell.",
      duration: 9000,
    });
  }, [isAuthenticated]);

  useEffect(() => {
    if (isAuthenticated) trackEvent.mutate({ eventType: "lab_opened", metadata: {} }, { onError: () => {} });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAuthenticated]);

  useEffect(() => {
    if (phase !== "forging") return;
    const interval = setInterval(() => {
      setStepIndex((i) => Math.min(i + 1, FORGE_STEPS.length - 1));
    }, 900);
    return () => clearInterval(interval);
  }, [phase]);

  // Unknown until the query answers: nothing is claimed or blocked on a guess, and the server checks anyway.
  const balance = sparkBalance.data?.balance;

  // The first spell comes before the password (v7.8): nothing covers the forge or the card.
  useEffect(() => {
    setHoldWelcome(phase !== "form");
    return () => setHoldWelcome(false);
  }, [phase, setHoldWelcome]);

  // Fake door: the first time the player is at zero Spark on this visit, show the packs.
  useEffect(() => {
    if (sparkBalance.data?.balance === 0 && !zeroShown && phase === "form") {
      setZeroShown(true);
      setZeroOpen(true);
    }
  }, [sparkBalance.data?.balance, zeroShown, phase]);

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !description.trim()) {
      toast.error("Give your spell a name and a description");
      return;
    }
    if (balance === 0) {
      setZeroOpen(true);
      toast.error("You're out of Spark");
      return;
    }
    setConfirming(true);
  };

  const confirmCreate = async () => {
    setConfirming(false);
    // The first spell a player makes is followed by a request for feedback.
    setFirstSpell((mySpells.data?.length ?? 1) === 0 && feedbackGiven.data?.given === false);
    setPhase("forging");
    setStepIndex(0);

    try {
      const design = { name: name.trim(), element: element as Element, category: category as CreationCategory, castType: "Instant" as const, description: description.trim() };
      const key = JSON.stringify(design);
      const requestId = unanswered.current?.design === key ? unanswered.current.requestId : newRequestId();
      unanswered.current = { design: key, requestId };
      const ask = async () => {
        for (let attempt = 0; ; attempt++) {
          try {
            return await createSpell.mutateAsync({ ...design, requestId });
          } catch (error) {
            if (!isLostConnection(error) || attempt >= RECONNECT_WAITS_MS.length) throw error;
            setReconnecting(true);
            await new Promise((resolve) => setTimeout(resolve, RECONNECT_WAITS_MS[attempt]));
          }
        }
      };
      const result = await ask();
      if (result.code !== "still_forging") unanswered.current = null;

      // The player may have left the Lab while the forge worked. The outcome is
      // then told by a toast, wherever they are, instead of on this page.
      const away = !mounted.current;

      if (result.success && result.spell) {
        const spell = result.spell;
        clearDraft();
        setCreated(spell);
        await Promise.all([
          utils.spells.sparkBalance.invalidate(),
          utils.spells.mySpells.invalidate(),
          utils.spells.stoneBalance.invalidate(),
        ]);
        setPhase("done");
        if (away) {
          if (spell.researching) {
            toast.message(`${spell.name} is being researched`, {
              description: "It will be granted to you when the research is complete.",
              duration: 12_000,
            });
          } else {
            toast.success(`${spell.name} is forged`, {
              description: "It waits in your Spellbook.",
              duration: 12_000,
              action: { label: "Open", onClick: () => navigate("/library") },
            });
          }
        }
      } else if (result.code === "queued") {
        // The forge is cooling: the design rests before the Arcanum and is granted later.
        setPhase("form");
        setName("");
        setDescription("");
        clearDraft();
        await utils.spells.forgeQueue.invalidate();
        toast.message("The forge is cooling", { description: result.error, duration: 9000 });
      } else {
        setPhase("form");
        if (result.code === "no_spark" && !away) setZeroOpen(true);
        else toast.error(result.error ?? "The forge could not shape that spell. Please try again.");
      }
    } catch (error: any) {
      setPhase("form");
      if (isLostConnection(error)) {
        void utils.spells.sparkBalance.invalidate();
        void utils.spells.mySpells.invalidate();
        toast.error(CONNECTION_LOST, { duration: 15_000 });
      } else {
        unanswered.current = null;
        toast.error(error?.message ?? "The forge is busy. Please try again.");
      }
    } finally {
      setReconnecting(false);
    }
  };

  if (!isAuthenticated || !user) {
    return (
      <div className="flex h-screen items-center justify-center">
        <Spinner className="size-6" />
      </div>
    );
  }

  return (
    <div>

      <SparkPacksDialog open={zeroOpen} onOpenChange={setZeroOpen} source="zero_spark" balance={0} />
      <FirstSpellFeedbackDialog
        open={feedbackOpen}
        onOpenChange={(open) => {
          setFeedbackOpen(open);
          if (!open) setFirstSpell(false);
        }}
      />
      <Dialog open={confirming} onOpenChange={setConfirming}>
        <DialogContent className="max-w-sm border-border bg-card text-foreground">
          <DialogHeader>
            <DialogTitle className="font-serif text-xl">Forge {name.trim() || "this spell"}?</DialogTitle>
            <DialogDescription>
              This spends {SPARK.creationCost} Spark.{balance !== undefined && ` You have ${balance}.`} If the forge fails on its side, the Spark comes back to you.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button variant="ghost" onClick={() => setConfirming(false)}>
              Not yet
            </Button>
            <Button onClick={confirmCreate} autoFocus>
              <Sparkles /> Spend {SPARK.creationCost} Spark
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Page title="Lab" subtitle="Describe a spell. The forge balances it, writes its lore and sets it on a card.">
        <AnimatePresence mode="wait">
          {phase === "form" && (
            <motion.div
              key="form"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
            >
              <div className="mx-auto mb-4 max-w-2xl empty:hidden">
                <ForgeQueuePanel />
              </div>
              <Panel title="Create Your Spell" gold className="mx-auto max-w-2xl">
                <form onSubmit={handleCreate} className="space-y-5">
                  <div className="space-y-2">
                    <p className="text-xs uppercase tracking-wider text-muted-foreground">Not sure where to begin? Start from one of these</p>
                    <div className="flex flex-wrap gap-1.5">
                      {EXAMPLE_PROMPTS.map((example) => (
                        <button
                          key={example.name}
                          type="button"
                          onClick={() => {
                            setName(example.name);
                            setElement(example.element);
                            setCategory(example.category);
                            setDescription(example.description);
                          }}
                          className="flex min-h-9 items-center gap-1.5 rounded-full border border-border px-3 text-xs text-muted-foreground transition-colors hover:border-primary/50 hover:text-primary"
                        >
                          <ElementIcon element={example.element} size={12} />
                          {example.name}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="spell-name">Spell Name</Label>
                    <Input
                      id="spell-name"
                      placeholder="Ember Lance"
                      value={name}
                      maxLength={64}
                      onChange={(e) => setName(e.target.value)}
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div className="space-y-2">
                      <Label>Element</Label>
                      <Select value={element} onValueChange={setElement}>
                        <SelectTrigger className="w-full" aria-label="Element">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {ELEMENTS.map((el: string) => (
                            <SelectItem key={el} value={el}>
                              <span className="flex items-center gap-2">
                                <ElementIcon element={el} size={14} />
                                {el}
                              </span>
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-2">
                      <Label>Category</Label>
                      <Select value={category} onValueChange={setCategory}>
                        <SelectTrigger className="w-full" aria-label="Category">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {CATEGORIES.map((cat: string) => (
                            <SelectItem key={cat} value={cat}>
                              {cat}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-2">
                      <Label>Cast Type</Label>
                      <Select value="Instant" disabled>
                        <SelectTrigger className="w-full" aria-label="Cast type">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="Instant">Instant</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="spell-desc">Describe your spell</Label>
                    <Textarea
                      id="spell-desc"
                      placeholder="A bolt of concentrated fire that erupts from the caster's palm and sears whatever it touches…"
                      value={description}
                      maxLength={1000}
                      onChange={(e) => setDescription(e.target.value)}
                      className="min-h-28"
                    />
                    <p className="text-[11px] text-muted-foreground">{AI_INPUT_NOTICE}</p>
                  </div>

                  <div className="flex items-center justify-between pt-1">
                    <span className="text-xs text-muted-foreground flex items-center gap-1.5">
                      <Sparkles className="size-3.5 text-primary" />
                      Costs 1 Spark
                    </span>
                    <Button
                      type="submit"
                      size="lg"
                      disabled={createSpell.isPending || balance === 0}
                    >
                      <Wand2 />
                      Forge Spell
                    </Button>
                  </div>
                </form>
              </Panel>
            </motion.div>
          )}

          {phase === "forging" && (
            <motion.div
              key="forging"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="mx-auto flex max-w-md flex-col items-center gap-6 py-16 text-center"
            >
              <div className="relative flex size-20 items-center justify-center">
                <div className="absolute inset-0 animate-ping rounded-full bg-primary/15" />
                <div className="relative flex size-20 items-center justify-center rounded-full border border-primary/40 bg-card">
                  <Loader2 className="size-8 animate-spin text-primary" />
                </div>
              </div>
              <div>
                <h2 className="font-serif text-2xl font-semibold">Forging your spell…</h2>
                <AnimatePresence mode="wait">
                  <motion.p
                    key={reconnecting ? "reconnecting" : stepIndex}
                    initial={{ opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    className="mt-2 text-sm text-muted-foreground"
                  >
                    {reconnecting ? "The connection dropped. Asking the forge again…" : FORGE_STEPS[stepIndex]}
                  </motion.p>
                </AnimatePresence>
              </div>
            </motion.div>
          )}

          {phase === "done" && created && created.researching && (
            // Research comes first: nothing of the spell is shown until it is granted (Master Doc 6.3).
            <motion.div key="research" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="mx-auto max-w-md py-10 text-center">
              <div className="mx-auto flex size-16 items-center justify-center rounded-full border border-primary/40 bg-card">
                <Hourglass className="size-7 text-primary" />
              </div>
              <h2 className="mt-5 font-serif text-2xl font-semibold text-primary">Your design is being researched</h2>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                {created.name} is not yours yet. A spell of this weight must be studied before it can be granted. When the research is complete it
                will appear in your Spellbook, and you will be told.
              </p>
              <p className="mt-2 text-xs text-muted-foreground">The research took 1 Spark.{balance !== undefined && ` ${balance} remaining.`}</p>
              <div className="mt-6 text-left">
                <CodexAsk spellId={created.id} researching onAnswered={() => firstSpell && setFeedbackOpen(true)} />
              </div>
              <div className="mt-8 flex justify-center gap-3">
                <Button
                  onClick={() => {
                    setPhase("form");
                    setName("");
                    setDescription("");
                    setCreated(null);
                  }}
                >
                  <Wand2 /> Create Another Spell
                </Button>
                <Button variant="ghost" onClick={() => navigate("/library")}>
                  View Spellbook
                </Button>
              </div>
            </motion.div>
          )}

          {phase === "done" && created && !created.researching && (
            <motion.div
              key="done"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              className="mx-auto max-w-2xl"
            >
              <div className="mb-6 text-center">
                <h2 className="font-serif text-2xl font-semibold text-primary">
                  Your spell is forged
                </h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  Forged from 1 Spark.{balance !== undefined && ` ${balance} remaining.`}
                </p>
                {FEATURES.refinement && (
                  <p className="mt-1 text-xs text-muted-foreground">
                    It yielded 1 Refinement Rune. Open the card to refine the spell.
                  </p>
                )}
              </div>

              <div className="mx-auto flex max-w-3xl flex-col items-center gap-6 md:flex-row md:items-start">
                <SpellCardWrapper spell={mapSpellToCardProps(created) as SpellCardProps} size="lg" />
                <div className="w-full flex-1 space-y-4">
                  <p className="text-center font-serif text-lg italic leading-relaxed text-primary/90 md:text-left">"{created.loreLine}"</p>
                  <PotentialNote tier={created.tier} potential={created.potentialTier} />
                  <p className="text-sm leading-relaxed text-foreground/90">{created.flavorText}</p>
                  <SpellStats spell={mapSpellToCardProps(created)} />
                </div>
              </div>

              <div className="mt-8">
                <CodexAsk spellId={created.id} researching={false} onAnswered={() => firstSpell && setFeedbackOpen(true)} />
              </div>

              <ShareButtons spellId={created.id} spellName={created.name} className="mt-8 flex flex-wrap items-center justify-center gap-3" />

              <div className="mt-8 flex justify-center gap-3">
                <Button
                  onClick={() => {
                    setPhase("form");
                    setName("");
                    setDescription("");
                    setCreated(null);
                  }}
                >
                  <Wand2 /> Create Another Spell
                </Button>
                <Button variant="ghost" onClick={() => navigate("/library")}>
                  View Spellbook
                </Button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </Page>
    </div>
  );
}