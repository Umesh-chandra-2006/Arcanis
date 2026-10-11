import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

// The six element-group minigames. The layout comes from the server; this
// component only records raw input events (type, time since start, key) and
// hands them back. It never computes a score: the server does that.

type Layout =
  | { group: "timing"; durationMs: number; targetsMs: number[]; windowMs: number }
  | { group: "pattern"; durationMs: number; pattern: number[]; symbols: number; showMs: number }
  | { group: "rapid"; durationMs: number; targetTaps: number }
  | { group: "hold"; durationMs: number; targetMs: number }
  | { group: "reaction"; durationMs: number; cueMs: number }
  | { group: "sequence"; durationMs: number; keys: number[]; beatsMs: number[]; windowMs: number };

export interface MinigameEvent {
  type: "tap" | "down" | "up" | "key";
  t: number;
  key?: number;
}

const TITLES: Record<Layout["group"], [string, string]> = {
  timing: ["Strike on the mark", "Tap as each ring closes."],
  pattern: ["Hold the pattern", "Watch the runes, then repeat them in order."],
  rapid: ["Gather the gale", "Tap as fast as you can."],
  hold: ["Hold and release", "Press and hold. Let go when the bar meets the line."],
  reaction: ["Answer the flare", "Wait for the flare, then tap at once."],
  sequence: ["Follow the light", "Press each rune as it lights."],
};

const RUNES = ["ᚠ", "ᚢ", "ᚦ", "ᚨ"];

/** Milliseconds since the minigame began, updated every frame. */
function useElapsed(running: boolean) {
  const start = useRef(performance.now());
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    if (!running) return;
    let frame = 0;
    const tick = () => {
      setElapsed(performance.now() - start.current);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [running]);
  return { elapsed, now: () => Math.round(performance.now() - start.current) };
}

export function Minigame({ layout, spellName, onDone }: { layout: Layout; spellName: string; onDone: (events: MinigameEvent[]) => void }) {
  const events = useRef<MinigameEvent[]>([]);
  const [done, setDone] = useState(false);
  const [count, setCount] = useState(0);
  const { elapsed, now } = useElapsed(!done);
  const [title, hint] = TITLES[layout.group];

  const finish = () => {
    if (done) return;
    setDone(true);
    onDone(events.current);
  };
  const record = (type: MinigameEvent["type"], key?: number) => {
    if (done) return;
    events.current.push({ type, t: Math.min(now(), layout.durationMs), ...(key === undefined ? {} : { key }) });
    setCount(events.current.length);
  };

  // The server stops listening at the layout's duration: hand in what there is.
  useEffect(() => {
    if (!done && elapsed >= layout.durationMs) finish();
  });

  // Each game also ends as soon as its input is complete.
  const keys = events.current.filter((e) => e.type === "key").length;
  useEffect(() => {
    if (done) return;
    if (layout.group === "pattern" && keys >= layout.pattern.length) finish();
    if (layout.group === "sequence" && keys >= layout.keys.length) finish();
    if (layout.group === "reaction" && events.current.some((e) => e.type === "tap")) finish();
    if (layout.group === "hold" && events.current.some((e) => e.type === "up")) finish();
    if (layout.group === "timing" && events.current.length >= layout.targetsMs.length) finish();
  });

  const body = useMemo(() => {
    switch (layout.group) {
      case "timing": {
        const next = layout.targetsMs.find((t) => elapsed < t + layout.windowMs);
        const lead = 900;
        const scale = next === undefined ? 0 : Math.max(0, Math.min(1, (next - elapsed) / lead));
        return (
          <button type="button" onPointerDown={() => record("tap")} className="relative mx-auto flex size-44 items-center justify-center rounded-full border border-primary/40 bg-background/60">
            <span className="size-16 rounded-full border-2 border-primary" />
            {next !== undefined && (
              <span className="absolute rounded-full border-2 border-primary/70" style={{ width: `${64 + scale * 110}px`, height: `${64 + scale * 110}px` }} />
            )}
          </button>
        );
      }
      case "pattern": {
        const showing = elapsed < layout.showMs;
        const step = Math.min(layout.pattern.length - 1, Math.floor((elapsed / layout.showMs) * layout.pattern.length));
        return (
          <div className="flex flex-col items-center gap-4">
            <div className="flex gap-2">
              {layout.pattern.map((symbol, i) => (
                <span key={i} className={cn("flex size-10 items-center justify-center rounded-md border text-xl", showing && i <= step ? "border-primary text-primary" : "border-border text-transparent", !showing && i < keys && "border-primary/50")}>
                  {showing ? RUNES[symbol] : "•"}
                </span>
              ))}
            </div>
            <div className="flex gap-2">
              {RUNES.slice(0, layout.symbols).map((rune, k) => (
                <Button key={k} type="button" variant="outline" size="icon-lg" disabled={showing} onPointerDown={() => record("key", k)} className="text-xl">
                  {rune}
                </Button>
              ))}
            </div>
          </div>
        );
      }
      case "rapid":
        return (
          <div className="flex flex-col items-center gap-3">
            <button type="button" onPointerDown={() => record("tap")} className="size-40 rounded-full border-2 border-primary bg-primary/10 font-serif text-3xl text-primary active:scale-95">
              {count}
            </button>
            <div className="h-1.5 w-48 overflow-hidden rounded-full bg-muted">
              <div className="h-full bg-primary" style={{ width: `${Math.max(0, 100 - (elapsed / layout.durationMs) * 100)}%` }} />
            </div>
          </div>
        );
      case "hold": {
        const down = events.current.find((e) => e.type === "down");
        const held = down ? Math.max(0, elapsed - down.t) : 0;
        const span = layout.targetMs * 1.6;
        return (
          <div className="flex flex-col items-center gap-4">
            <div className="relative h-4 w-64 overflow-hidden rounded-full bg-muted">
              <div className="h-full bg-primary" style={{ width: `${Math.min(100, (held / span) * 100)}%` }} />
              <span className="absolute inset-y-0 w-0.5 bg-foreground" style={{ left: `${(layout.targetMs / span) * 100}%` }} />
            </div>
            <button
              type="button"
              onPointerDown={() => !down && record("down")}
              onPointerUp={() => down && record("up")}
              onPointerLeave={() => down && record("up")}
              className="size-32 rounded-full border-2 border-primary bg-primary/10 font-serif text-primary active:bg-primary/25"
            >
              Hold
            </button>
          </div>
        );
      }
      case "reaction": {
        const lit = elapsed >= layout.cueMs;
        return (
          <button type="button" onPointerDown={() => record("tap")} className={cn("mx-auto flex size-44 items-center justify-center rounded-full border-2 font-serif text-lg transition-colors duration-0", lit ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background/60 text-muted-foreground")}>
            {lit ? "Now" : "Wait"}
          </button>
        );
      }
      case "sequence": {
        const beat = layout.beatsMs.findIndex((t) => elapsed < t + layout.windowMs);
        const lit = beat > -1 && elapsed >= layout.beatsMs[beat] - 250 ? layout.keys[beat] : -1;
        return (
          <div className="flex justify-center gap-2">
            {RUNES.slice(0, 4).map((rune, k) => (
              <Button key={k} type="button" variant="outline" onPointerDown={() => record("key", k)} className={cn("size-16 text-2xl", lit === k && "border-primary bg-primary/20 text-primary")}>
                {rune}
              </Button>
            ))}
          </div>
        );
      }
    }
    // `count` is read so each input redraws the board.
  }, [layout, elapsed, count, keys, done]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/85 p-4 backdrop-blur-sm">
      <div className="arc-panel arc-panel-gold flex w-full max-w-sm flex-col gap-5 p-6 text-center">
        <div>
          <p className="text-[11px] uppercase tracking-[0.18em] text-muted-foreground">{spellName}</p>
          <h2 className="font-serif text-xl font-semibold">{title}</h2>
          <p className="text-sm text-muted-foreground">{hint}</p>
        </div>
        <div className="select-none touch-none">{done ? <p className="py-12 text-sm text-muted-foreground">The spell is cast.</p> : body}</div>
      </div>
    </div>
  );
}
