import { useEffect, useState } from "react";
import { fetchWhisper, startGame, submitDecree } from "./api";
import AllianceGraph from "./components/AllianceGraph";
import CourtVerdictModal from "./components/CourtVerdictModal";
import type {
  ArbiterResponse,
  GameState,
  MinisterTurnResponse,
  RoutingTelemetry,
  SaptangaDelta,
} from "./types";
import { assessDissentRisk } from "./utils/risk";
import {
  isAudioSupported,
  playDecreeRulingSound,
  playVerdictSound,
} from "./utils/sound";

type ViewMode = "spymaster" | "judge";

interface TurnLogEntry {
  turn: number;
  crisisTitle: string;
  decreeSummary: string;
  dominantDoctrine: string;
  detectedUpayas: string[];
  saptangaDeltas: SaptangaDelta;
  routing: RoutingTelemetry | null;
}

const DECREE_PRESETS: Array<{ id: string; label: string; pillar: string; text: string }> = [
  {
    id: "kosa",
    label: "Kosa · Treasury",
    pillar: "Dana",
    text: "Audit merchant guild granaries, issue targeted silver credit to stabilize grain prices, and seal royal mint reserves.",
  },
  {
    id: "danda",
    label: "Danda · Garrison",
    pillar: "Danda",
    text: "Deploy Senapati garrisons to secure border supply roads, deter raiders, and enforce emergency levy quotas.",
  },
  {
    id: "janapada",
    label: "Janapada · Relief",
    pillar: "Sama",
    text: "Open royal grain stores for public relief, convene temple and artisan leaders, and lower municipal food tariffs.",
  },
  {
    id: "covert",
    label: "Covert · Bheda",
    pillar: "Bheda",
    text: "Dispatch Gudhapurusha agents to infiltrate guild-frontier networks, sow distrust among conspirators, and seize black-market ledgers.",
  },
];

function formatDeltaSummary(deltas: SaptangaDelta): string {
  const parts: string[] = [];
  const entries: Array<[string, number]> = [
    ["Kosa", deltas.kosa],
    ["Danda", deltas.danda],
    ["Janapada", deltas.janapada],
    ["Amatya", deltas.amatya],
    ["Gudhapurusha", deltas.gudhapurusha],
  ];
  for (const [label, val] of entries) {
    if (val !== 0) {
      parts.push(`${label} ${val > 0 ? `+${val}` : val}`);
    }
  }
  return parts.length > 0 ? parts.join(", ") : "No net pillar shift";
}

function formatShortModel(modelId: string): string {
  const cleaned = modelId.trim().toLowerCase();
  if (cleaned.includes("carbon")) return "Carbon";
  if (cleaned.includes("neon")) return "Neon";
  if (cleaned.includes("hydrogen")) return "Hydrogen";
  return modelId;
}

const SAPTANGA_LABELS: Array<{ key: keyof GameState["saptanga"]; label: string; sub: string }> = [
  { key: "kosa", label: "Kosa", sub: "Treasury" },
  { key: "danda", label: "Danda", sub: "Army" },
  { key: "janapada", label: "Janapada", sub: "People" },
  { key: "amatya", label: "Amatya", sub: "Council" },
  { key: "gudhapurusha", label: "Gudhapurusha", sub: "Spies" },
];

export default function App() {
  const [gameState, setGameState] = useState<GameState | null>(null);
  const [arbiter, setArbiter] = useState<ArbiterResponse | null>(null);
  const [ministerTurns, setMinisterTurns] = useState<Record<string, MinisterTurnResponse>>({});
  const [routing, setRouting] = useState<RoutingTelemetry | null>(null);
  const [decreeInput, setDecreeInput] = useState("");
  const [seedInput, setSeedInput] = useState("");
  const [viewMode, setViewMode] = useState<ViewMode>("spymaster");
  const [loading, setLoading] = useState(false);
  const [whisperLoading, setWhisperLoading] = useState(false);
  const [verdictDismissed, setVerdictDismissed] = useState(false);
  const [turnLog, setTurnLog] = useState<TurnLogEntry[]>([]);
  const [chronicleOpen, setChronicleOpen] = useState(true);
  const [copyStatus, setCopyStatus] = useState<"idle" | "copied" | "failed">("idle");
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => isAudioSupported());
  const [error, setError] = useState<string | null>(null);

  const audioSupported = isAudioSupported();

  const maxTurns = gameState?.max_turns ?? 6;
  const status = gameState?.status ?? "active";
  const isConcluded = status !== "active" || Boolean(gameState?.verdict);
  const isRequestInFlight = loading || whisperLoading;

  async function handleStartGame(overrideSeed?: string) {
    if (isRequestInFlight) return;
    setLoading(true);
    setError(null);
    const chosenSeed = typeof overrideSeed === "string" ? overrideSeed : seedInput;
    try {
      const state = await startGame(chosenSeed);
      setGameState(state);
      setArbiter(null);
      setMinisterTurns({});
      setRouting(state.last_routing ?? null);
      setDecreeInput("");
      setVerdictDismissed(false);
      setTurnLog([]);
      setCopyStatus("idle");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to start court session");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void handleStartGame("");
  }, []);

  async function handleSubmitDecree(e: React.FormEvent) {
    e.preventDefault();
    if (!gameState || isRequestInFlight || isConcluded) return;

    const trimmedDecree = decreeInput.trim();
    if (!trimmedDecree) {
      setError("Please enter a royal decree before issuing.");
      return;
    }

    const resolvedTurn = gameState.turn;
    const resolvedCrisis =
      typeof gameState.active_crisis?.title === "string"
        ? gameState.active_crisis.title
        : `Turn ${resolvedTurn} Crisis`;

    setLoading(true);
    setError(null);
    try {
      const res = await submitDecree(gameState, trimmedDecree);
      const nextRouting = res.routing ?? res.state.last_routing ?? null;
      setGameState(res.state);
      setArbiter(res.arbiter);
      setMinisterTurns(res.ministers);
      setRouting(nextRouting);
      setDecreeInput("");
      setTurnLog((prev) => [
        ...prev,
        {
          turn: resolvedTurn,
          crisisTitle: resolvedCrisis,
          decreeSummary: trimmedDecree,
          dominantDoctrine: res.state.dominant_doctrine ?? "Unformed",
          detectedUpayas: res.arbiter.detected_upayas ?? [],
          saptangaDeltas: res.arbiter.saptanga_deltas,
          routing: nextRouting,
        },
      ]);

      const hasVerdict = Boolean(
        res.state.verdict || (res.state.status && res.state.status !== "active")
      );
      if (hasVerdict) {
        setVerdictDismissed(false);
        const outcome =
          res.state.verdict?.outcome ??
          (res.state.status === "victory" ? "victory" : "collapse");
        playVerdictSound(outcome, !soundEnabled);
      } else {
        playDecreeRulingSound(!soundEnabled);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to process decree");
    } finally {
      setLoading(false);
    }
  }

  async function handleCopyRunSummary() {
    if (!gameState) return;
    const lines: string[] = [
      `# Chanakya's Court — Run Summary`,
      `Realm Seed: ${gameState.realm_seed || "N/A"}`,
      `Turn: ${gameState.turn} / ${maxTurns} | Status: ${status.toUpperCase()}`,
      `Dominant Doctrine: ${gameState.dominant_doctrine ?? "Unformed"}`,
      `Saptanga: Kosa ${gameState.saptanga.kosa}, Danda ${gameState.saptanga.danda}, Janapada ${gameState.saptanga.janapada}, Amatya ${gameState.saptanga.amatya}, Gudhapurusha ${gameState.saptanga.gudhapurusha}`,
      ``,
      `## Turn Chronicle (${turnLog.length} resolved)`,
    ];

    if (turnLog.length === 0) {
      lines.push("No decrees resolved yet.");
    } else {
      for (const entry of turnLog) {
        const modelInfo = entry.routing
          ? `${formatShortModel(entry.routing.arbiter_model_used)}/${formatShortModel(entry.routing.minister_model_used)}${entry.routing.escalated_to_carbon ? " [Escalated]" : ""}${entry.routing.fallback_triggered ? " [503 Fallback]" : ""}${entry.routing.mock_mode ? " [Mock]" : ""}`
          : "N/A";
        lines.push(
          `- T${entry.turn} (${entry.crisisTitle}): "${entry.decreeSummary}" | Doctrine: ${entry.dominantDoctrine} | Deltas: ${formatDeltaSummary(entry.saptangaDeltas)} | Routing: ${modelInfo}`
        );
      }
    }

    if (gameState.verdict) {
      lines.push(
        ``,
        `## Court Verdict (${gameState.verdict.outcome.toUpperCase()})`,
        `${gameState.verdict.title}: ${gameState.verdict.summary}`
      );
    }

    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      setCopyStatus("copied");
      window.setTimeout(() => setCopyStatus("idle"), 2000);
    } catch {
      setCopyStatus("failed");
      window.setTimeout(() => setCopyStatus("idle"), 2500);
    }
  }

  async function handleFetchWhisper() {
    if (!gameState || isRequestInFlight || isConcluded) return;

    setWhisperLoading(true);
    setError(null);
    try {
      const updated = await fetchWhisper(gameState);
      setGameState(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to summon whisper");
    } finally {
      setWhisperLoading(false);
    }
  }

  const whisperEntries = (gameState?.whisper_log ?? []).slice(-4);
  const activeRouting = routing ?? gameState?.last_routing ?? null;
  const dominantDoctrine = gameState?.dominant_doctrine ?? "Unformed";
  const hasDoctrinePattern =
    (gameState?.danda_count ?? 0) +
      (gameState?.kosa_count ?? 0) +
      (gameState?.janapada_count ?? 0) +
      (gameState?.bheda_count ?? 0) >
    0;

  const routingToneClass = activeRouting?.fallback_triggered
    ? "bg-rose-500/15 text-rose-200 border-rose-400/50"
    : activeRouting?.escalated_to_carbon
      ? "bg-fuchsia-500/15 text-fuchsia-200 border-fuchsia-400/50"
      : "bg-sky-500/10 text-sky-200 border-sky-400/40";

  const routingPrimaryLabel = activeRouting
    ? `Arbiter: ${formatShortModel(activeRouting.arbiter_model_used)}`
    : "Gemini 4 · Neon / Hydrogen Ready";

  const routingTooltip = activeRouting
    ? [
        `Arbiter: ${activeRouting.arbiter_model_used}`,
        `Ministers: ${activeRouting.minister_model_used} (${activeRouting.batched ? "Batched" : "Isolated"})`,
        `Escalated to Carbon: ${activeRouting.escalated_to_carbon ? "Yes" : "No"}${activeRouting.escalation_reason ? ` (${activeRouting.escalation_reason})` : ""}`,
        `503 Fallback Triggered: ${activeRouting.fallback_triggered ? "Yes" : "No"}`,
        activeRouting.mock_mode ? "Mode: DEV_MOCK_AI" : "Mode: Live Gemini 4",
      ].join(" | ")
    : "Gemini 4 routing telemetry updates after each royal decree.";

  const crisisTitle =
    typeof gameState?.active_crisis?.title === "string"
      ? gameState.active_crisis.title
      : "Awaiting Royal Dispatch";
  const crisisDescription =
    typeof gameState?.active_crisis?.description === "string"
      ? gameState.active_crisis.description
      : "No active crisis reported.";

  return (
    <div className="min-h-screen overflow-x-hidden bg-[var(--bg-canvas)] text-[var(--text-primary)] flex flex-col">
      {/* Error Banner */}
      {error && (
        <div className="bg-rose-950/90 border-b border-rose-500/50 px-5 py-2.5 text-sm text-rose-100 flex items-center justify-between gap-3">
          <span className="min-w-0">{error}</span>
          <button
            type="button"
            onClick={() => setError(null)}
            className="text-rose-200 hover:text-white text-xs uppercase tracking-wider px-2.5 py-0.5 border border-rose-400/40 rounded transition shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Top: Header, Saptanga Bar & Controls */}
      <header className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 backdrop-blur px-6 py-4">
        <div className="max-w-7xl mx-auto flex flex-col gap-3.5 min-w-0">
          {/* Row 1: Brand + Compact Routing Pill + Balanced Controls */}
          <div className="flex flex-wrap items-center justify-between gap-4 min-w-0">
            <div className="flex items-center gap-3 min-w-0">
              <div className="h-9 w-9 rounded-md border border-[#d4af37]/60 bg-[#d4af37]/12 flex items-center justify-center text-[var(--accent-gold)] font-semibold text-sm shrink-0">
                C
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2.5">
                  <h1 className="text-sm font-semibold tracking-wider text-[var(--accent-gold)] uppercase">
                    Chanakya's Court
                  </h1>
                  <span className="text-xs text-[var(--text-secondary)] tabular-nums">
                    {gameState ? `Turn ${gameState.turn} / ${maxTurns}` : "Initializing War Room..."}
                  </span>
                  {gameState && isConcluded && (
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase border ${
                        status === "victory" || gameState.verdict?.outcome === "victory"
                          ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/40"
                          : "bg-rose-500/15 text-rose-300 border-rose-500/40"
                      }`}
                    >
                      {status === "victory" || gameState.verdict?.outcome === "victory"
                        ? "Victory"
                        : "Collapsed"}
                    </span>
                  )}
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-2">
                  <span
                    title={routingTooltip}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium border tracking-tight ${routingToneClass}`}
                  >
                    <span
                      className={`h-1.5 w-1.5 rounded-full shrink-0 ${
                        activeRouting?.fallback_triggered
                          ? "bg-rose-400"
                          : activeRouting?.escalated_to_carbon
                            ? "bg-fuchsia-400"
                            : "bg-sky-400"
                      }`}
                    />
                    <span>{routingPrimaryLabel}</span>
                    {activeRouting && (
                      <>
                        <span className="opacity-80 font-normal">
                          · {formatShortModel(activeRouting.minister_model_used)} ·{" "}
                          {activeRouting.batched ? "Batched" : "Isolated"}
                          {activeRouting.mock_mode ? " · Mock" : ""}
                        </span>
                        {activeRouting.escalated_to_carbon && (
                          <span
                            title={activeRouting.escalation_reason ?? "Escalated to Carbon"}
                            className="ml-0.5 px-1.5 py-0.2 rounded-full bg-fuchsia-500/25 text-fuchsia-200 border border-fuchsia-400/50 text-[9px] uppercase tracking-wider"
                          >
                            Escalated
                          </span>
                        )}
                        {activeRouting.fallback_triggered && (
                          <span className="ml-0.5 px-1.5 py-0.2 rounded-full bg-rose-500/25 text-rose-200 border border-rose-400/50 text-[9px] uppercase tracking-wider">
                            503 Fallback
                          </span>
                        )}
                      </>
                    )}
                  </span>
                </div>
              </div>
            </div>

            {/* Sound, Seed input, and New Court on one balanced row */}
            <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 shrink-0">
              {isConcluded && verdictDismissed && gameState?.verdict && (
                <button
                  type="button"
                  onClick={() => setVerdictDismissed(false)}
                  className="px-3 py-1.5 text-xs font-medium rounded-md border border-emerald-400/50 text-emerald-300 hover:bg-emerald-400/10 transition whitespace-nowrap"
                >
                  View Verdict
                </button>
              )}
              <button
                type="button"
                onClick={() => setSoundEnabled((prev) => !prev)}
                disabled={!audioSupported}
                aria-pressed={soundEnabled && audioSupported}
                title={
                  !audioSupported
                    ? "Web Audio API unavailable in this browser"
                    : soundEnabled
                      ? "Mute subtle court chimes"
                      : "Unmute subtle court chimes"
                }
                className={`px-3 py-1.5 text-xs font-medium rounded-md border transition whitespace-nowrap ${
                  !audioSupported
                    ? "border-[var(--border-subtle)] text-slate-400 cursor-not-allowed opacity-60"
                    : soundEnabled
                      ? "border-[#d4af37]/50 text-[var(--accent-gold)] bg-[#d4af37]/12 hover:bg-[#d4af37]/20"
                      : "border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-slate-400"
                }`}
              >
                {!audioSupported ? "Sound N/A" : soundEnabled ? "Sound: On" : "Muted"}
              </button>
              <input
                type="text"
                value={seedInput}
                onChange={(e) => setSeedInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !isRequestInFlight) {
                    e.preventDefault();
                    void handleStartGame();
                  }
                }}
                placeholder="Realm seed (optional)"
                aria-label="Realm seed override"
                maxLength={24}
                disabled={isRequestInFlight}
                className="w-40 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/60 focus:outline-none focus:border-[var(--accent-gold)] disabled:opacity-50"
              />
              <button
                type="button"
                onClick={() => void handleStartGame()}
                disabled={isRequestInFlight}
                className="px-3.5 py-1.5 text-xs font-semibold rounded-md border border-[#d4af37]/60 bg-[#d4af37]/15 text-[var(--accent-gold)] hover:bg-[#d4af37]/25 disabled:opacity-50 transition whitespace-nowrap"
              >
                {loading ? "Loading..." : "New Court"}
              </button>
            </div>
          </div>

          {/* Row 2: Grouped Saptanga Metrics */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 pt-1 border-t border-[var(--border-subtle)]/70 min-w-0">
            {SAPTANGA_LABELS.map(({ key, label, sub }) => {
              const rawValue = gameState ? gameState.saptanga[key] : null;
              const value = rawValue !== null ? Math.max(0, Math.min(100, rawValue)) : 0;
              const delta = arbiter?.saptanga_deltas?.[key];
              const barColor =
                value >= 65
                  ? "bg-emerald-400"
                  : value >= 35
                    ? "bg-amber-400"
                    : "bg-rose-400";

              return (
                <div
                  key={key}
                  className="min-w-0 px-3 py-2 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)]"
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-xs font-semibold text-[var(--accent-gold)]">{label}</span>
                    <div className="flex items-center gap-1.5">
                      {typeof delta === "number" && delta !== 0 && (
                        <span
                          className={`text-[10px] font-semibold px-1.5 py-0.2 rounded-full tabular-nums ${
                            delta > 0
                              ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40"
                              : "bg-rose-500/20 text-rose-300 border border-rose-500/40"
                          }`}
                        >
                          {delta > 0 ? `+${delta}` : delta}
                        </span>
                      )}
                      <span className="text-sm font-bold text-[var(--text-primary)] tabular-nums">
                        {rawValue !== null ? rawValue : "--"}
                      </span>
                    </div>
                  </div>
                  <div className="text-[11px] text-[var(--text-secondary)]/85 mb-1.5">{sub}</div>
                  <div className="h-1.5 w-full rounded-full bg-[var(--bg-canvas)] overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${barColor}`}
                      style={{ width: `${rawValue !== null ? value : 0}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </header>

      {/* Main 3-Column War-Room Shell */}
      <main className="flex-1 max-w-7xl w-full min-w-0 mx-auto p-6 grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left Column: Active Crisis, Turn Chronicle & Whisper Log */}
        <section className="lg:col-span-4 min-w-0 flex flex-col gap-5">
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-sm">
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <div className="text-[11px] uppercase tracking-wider text-[var(--accent-gold)] font-semibold">
                {isConcluded ? "Court Verdict Summary" : "Active Crisis"}
              </div>
              {gameState && (
                <span className="text-[11px] text-[var(--text-secondary)] tabular-nums">
                  Turn {gameState.turn} / {maxTurns}
                </span>
              )}
            </div>
            <h2 className="text-base font-semibold text-[var(--text-primary)] mb-2 leading-snug">
              {crisisTitle}
            </h2>
            <p className="text-sm text-[var(--text-secondary)] leading-relaxed">{crisisDescription}</p>
            {gameState?.realm_summary && (
              <p className="mt-3 pt-2.5 border-t border-[var(--border-subtle)] text-xs text-[var(--text-secondary)]/90 leading-relaxed">
                <span className="text-[var(--accent-gold)] font-semibold mr-1">Realm:</span>
                {gameState.realm_summary}
              </p>
            )}
            {hasDoctrinePattern && (
              <div className="mt-3 pt-2.5 border-t border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <span className="px-2.5 py-0.5 rounded-full bg-indigo-500/20 border border-indigo-400/45 text-indigo-100 font-semibold">
                  Doctrine: {dominantDoctrine}
                </span>
                <div className="flex items-center gap-2.5 text-[var(--text-secondary)] tabular-nums">
                  <span>Danda {gameState?.danda_count ?? 0}</span>
                  <span>Kosa {gameState?.kosa_count ?? 0}</span>
                  <span>Janapada {gameState?.janapada_count ?? 0}</span>
                  {(gameState?.bheda_count ?? 0) > 0 && (
                    <span>Bheda {gameState?.bheda_count ?? 0}</span>
                  )}
                </div>
              </div>
            )}
          </div>

          {gameState && (
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 flex flex-col min-w-0 shadow-sm">
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setChronicleOpen((prev) => !prev)}
                  aria-expanded={chronicleOpen}
                  className="flex items-center gap-1.5 text-left text-xs uppercase tracking-wider text-[var(--accent-gold)] font-semibold hover:text-[#e5c158] transition"
                >
                  <span>{chronicleOpen ? "▾" : "▸"}</span>
                  <span>Turn Chronicle</span>
                  <span className="text-[11px] font-normal text-[var(--text-secondary)] tabular-nums lowercase">
                    ({turnLog.length} resolved)
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleCopyRunSummary()}
                  disabled={!gameState}
                  className="px-2.5 py-1 text-[11px] font-medium rounded-md border border-[#d4af37]/45 text-[var(--accent-gold)] hover:bg-[#d4af37]/12 disabled:opacity-50 transition"
                >
                  {copyStatus === "copied"
                    ? "Copied!"
                    : copyStatus === "failed"
                      ? "Copy Failed"
                      : "Copy Run Summary"}
                </button>
              </div>

              {chronicleOpen && (
                <div className="mt-3 max-h-[220px] space-y-2 overflow-y-auto pr-1">
                  {turnLog.length > 0 ? (
                    turnLog
                      .slice()
                      .reverse()
                      .map((rec) => (
                        <div
                          key={`${rec.turn}-${rec.crisisTitle}`}
                          className="p-2.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-xs space-y-1.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-[var(--accent-gold)] truncate">
                              T{rec.turn}: {rec.crisisTitle}
                            </span>
                            <span className="px-2 py-0.2 rounded-full bg-indigo-500/20 border border-indigo-400/40 text-indigo-100 text-[10px] shrink-0">
                              {rec.dominantDoctrine}
                            </span>
                          </div>
                          <p className="text-[var(--text-secondary)] line-clamp-2">{rec.decreeSummary}</p>
                          <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] text-[var(--text-secondary)]/85">
                            <span className="tabular-nums">
                              {formatDeltaSummary(rec.saptangaDeltas)}
                            </span>
                            {rec.routing && (
                              <span className="text-sky-300 shrink-0">
                                {formatShortModel(rec.routing.arbiter_model_used)}/
                                {formatShortModel(rec.routing.minister_model_used)}
                                {rec.routing.escalated_to_carbon ? " · Escalated" : ""}
                                {rec.routing.fallback_triggered ? " · Fallback" : ""}
                              </span>
                            )}
                          </div>
                        </div>
                      ))
                  ) : (
                    <p className="text-xs text-[var(--text-secondary)]/75 italic">
                      No decrees resolved yet. Issued decrees will be logged here.
                    </p>
                  )}
                </div>
              )}
            </div>
          )}

          <div className="flex-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 flex flex-col min-w-0 min-h-[220px] shadow-sm">
            <div className="flex items-center justify-between gap-2 mb-3">
              <h3 className="text-xs uppercase tracking-wider text-[var(--accent-gold)] font-semibold">
                Whisper & Intelligence Log
              </h3>
              <button
                type="button"
                onClick={() => void handleFetchWhisper()}
                disabled={!gameState || isRequestInFlight || isConcluded}
                className="px-3 py-1 text-xs font-medium rounded-md border border-[#d4af37]/50 text-[var(--accent-gold)] hover:bg-[#d4af37]/12 disabled:opacity-50 transition"
              >
                {whisperLoading ? "Listening..." : "Summon Whisper"}
              </button>
            </div>

            <div className="flex-1 space-y-2.5 overflow-y-auto text-sm text-[var(--text-secondary)]">
              {whisperEntries.length > 0 ? (
                whisperEntries.map((entry, idx) => {
                  const lines = Array.isArray(entry.lines)
                    ? (entry.lines as Array<{ speaker_name?: string; line?: string }>)
                    : null;
                  const entryTurn = typeof entry.turn === "number" ? entry.turn : null;
                  return (
                    <div
                      key={idx}
                      className="p-3 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-xs leading-relaxed space-y-1.5"
                    >
                      {entryTurn !== null && (
                        <div className="text-[10px] uppercase tracking-wider text-[var(--accent-gold)] font-semibold">
                          Turn {entryTurn} Intercept
                        </div>
                      )}
                      {lines && lines.length > 0 ? (
                        lines.map((item, lineIdx) => (
                          <p key={lineIdx} className="text-[var(--text-secondary)]">
                            <span className="font-semibold text-[var(--text-primary)]">
                              {item.speaker_name ?? "Whisper"}:
                            </span>{" "}
                            {item.line ?? ""}
                          </p>
                        ))
                      ) : typeof entry.text === "string" ? (
                        <p>{entry.text}</p>
                      ) : typeof entry.whisper === "string" ? (
                        <p>{entry.whisper}</p>
                      ) : (
                        <p>{JSON.stringify(entry)}</p>
                      )}
                    </div>
                  );
                })
              ) : (
                <p className="text-xs text-[var(--text-secondary)]/75 italic">
                  No whispers intercepted yet. Summon Gudhapurusha intelligence.
                </p>
              )}
            </div>
          </div>
        </section>

        {/* Center Column: Layered Realm & Alliance Map + Bottom Minister Roster */}
        <section className="lg:col-span-4 min-w-0 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 flex flex-col shadow-sm">
          <div className="flex items-center justify-between gap-2 mb-3.5 min-w-0">
            <h3 className="text-xs uppercase tracking-wider text-[var(--accent-gold)] font-semibold">
              Realm & Alliance Map
            </h3>
            <span className="text-xs text-[var(--text-secondary)] shrink-0">
              {gameState
                ? `${gameState.ministers.length} Ministers · ${gameState.active_factions?.length ?? 0} Factions`
                : "—"}
            </span>
          </div>

          <AllianceGraph
            ministers={gameState?.ministers ?? []}
            ministerTurns={ministerTurns}
            viewMode={viewMode}
            realmSeed={gameState?.realm_seed}
            realmSummary={gameState?.realm_summary}
            activeFactions={gameState?.active_factions}
            crisisTitle={crisisTitle}
            dominantDoctrine={dominantDoctrine}
            saptanga={gameState?.saptanga}
          />

          {gameState && (
            <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-2.5 min-w-0">
              {gameState.ministers.map((m) => {
                const risk = assessDissentRisk(m);
                const turnResp = ministerTurns[m.id];
                const riskBadgeClass =
                  risk.level === "Mutiny Risk"
                    ? "bg-rose-500/20 text-rose-200 border-rose-400/50"
                    : risk.level === "Watchlist"
                      ? "bg-amber-500/20 text-amber-200 border-amber-400/50"
                      : "bg-emerald-500/15 text-emerald-200 border-emerald-400/40";

                return (
                  <div
                    key={m.id}
                    className="min-w-0 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3 text-xs space-y-1.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-semibold text-[var(--text-primary)] truncate">
                          {m.name}
                        </div>
                        <div className="text-[11px] text-[var(--text-secondary)] truncate">
                          {m.role}
                        </div>
                      </div>
                      <span
                        className={`px-1.5 py-0.5 rounded-full text-[10px] font-semibold border shrink-0 ${riskBadgeClass}`}
                      >
                        {risk.level}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-[var(--text-secondary)] tabular-nums">
                      <span>Loyalty {m.loyalty}%</span>
                      {turnResp && (
                        <span className="uppercase tracking-wider text-[var(--accent-gold)]">
                          {turnResp.public_stance}
                        </span>
                      )}
                    </div>
                    {viewMode === "spymaster" && turnResp?.hidden_thought && (
                      <p className="text-[11px] text-amber-200/90 italic border-t border-[var(--border-subtle)]/70 pt-1.5">
                        {turnResp.hidden_thought}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Right Column: Decree Console + Arbiter Ruling */}
        <section className="lg:col-span-4 min-w-0 flex flex-col gap-5">
          <form
            onSubmit={handleSubmitDecree}
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 flex flex-col gap-3.5 shadow-sm min-w-0"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs uppercase tracking-wider text-[var(--accent-gold)] font-semibold">
                Decree Console
              </h3>
              <div className="inline-flex rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setViewMode("spymaster")}
                  className={`px-2.5 py-1 rounded transition ${
                    viewMode === "spymaster"
                      ? "bg-[#d4af37]/20 text-[var(--accent-gold)] font-semibold"
                      : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  Spymaster
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode("judge")}
                  className={`px-2.5 py-1 rounded transition ${
                    viewMode === "judge"
                      ? "bg-[#d4af37]/20 text-[var(--accent-gold)] font-semibold"
                      : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  Judge
                </button>
              </div>
            </div>

            <div>
              <div className="text-[11px] uppercase tracking-wider text-[var(--text-secondary)] mb-2">
                Arthashastra Presets
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {DECREE_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    disabled={!gameState || isRequestInFlight || isConcluded}
                    onClick={() => setDecreeInput(preset.text)}
                    className="px-3 py-2 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] hover:border-[var(--accent-gold)]/70 text-left text-xs text-[var(--text-primary)] disabled:opacity-50 transition truncate"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <textarea
              value={decreeInput}
              onChange={(e) => setDecreeInput(e.target.value)}
              disabled={!gameState || isRequestInFlight || isConcluded}
              rows={4}
              placeholder={
                isConcluded
                  ? "Court session concluded. Click New Court to start another reign."
                  : "Issue your royal decree to the court..."
              }
              className="w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/60 focus:outline-none focus:border-[var(--accent-gold)] disabled:opacity-50 resize-y"
            />

            <button
              type="submit"
              disabled={!gameState || isRequestInFlight || isConcluded}
              className="w-full py-2.5 rounded-md border border-[#d4af37]/70 bg-[#d4af37]/20 hover:bg-[#d4af37]/30 text-sm font-semibold text-[var(--accent-gold)] disabled:opacity-50 transition"
            >
              {loading ? "Deliberating..." : "Issue Royal Decree"}
            </button>
          </form>

          <div className="flex-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 flex flex-col gap-3 shadow-sm min-w-0">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs uppercase tracking-wider text-[var(--accent-gold)] font-semibold">
                {viewMode === "judge" ? "Arbiter Ruling" : "Court Reactions (Spymaster View)"}
              </h3>
              <span className="text-[11px] text-[var(--text-secondary)]">
                {viewMode === "judge" ? "Official Upayas & Gloss" : "Hidden Thoughts & Divergence"}
              </span>
            </div>

            {arbiter ? (
              <div className="space-y-3 text-xs text-[var(--text-secondary)]">
                <div className="flex flex-wrap gap-1.5">
                  {(arbiter.detected_upayas ?? []).map((upaya) => (
                    <span
                      key={upaya}
                      className="px-2 py-0.5 rounded-full bg-[#d4af37]/15 border border-[#d4af37]/40 text-[var(--accent-gold)] font-medium uppercase text-[10px]"
                    >
                      {upaya}
                    </span>
                  ))}
                </div>
                <p className="text-sm text-[var(--text-primary)] leading-relaxed">
                  {arbiter.reasoning}
                </p>
                {arbiter.subhashita_quote && (
                  <blockquote className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3 space-y-1">
                    <p className="italic text-[var(--accent-gold)]">{arbiter.subhashita_quote}</p>
                    {arbiter.plain_gloss && (
                      <p className="text-[11px] text-[var(--text-secondary)]">
                        {arbiter.plain_gloss}
                      </p>
                    )}
                  </blockquote>
                )}
              </div>
            ) : (
              <p className="text-xs text-[var(--text-secondary)]/75 italic">
                Issue a decree to observe minister stances and hidden thoughts.
              </p>
            )}
          </div>
        </section>
      </main>

      {gameState?.verdict && !verdictDismissed && (
        <CourtVerdictModal
          verdict={gameState.verdict}
          gameState={gameState}
          loading={loading}
          onNewCourt={() => void handleStartGame()}
          onDismiss={() => setVerdictDismissed(true)}
        />
      )}
    </div>
  );
}
