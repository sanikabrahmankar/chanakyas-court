import type { CourtVerdict, GameState } from "../types";

interface CourtVerdictModalProps {
  verdict: CourtVerdict;
  gameState: GameState;
  loading: boolean;
  onNewCourt: () => void;
  onDismiss: () => void;
}

const PILLARS: Array<{ key: keyof GameState["saptanga"]; label: string }> = [
  { key: "kosa", label: "Kosa" },
  { key: "danda", label: "Danda" },
  { key: "janapada", label: "Janapada" },
  { key: "amatya", label: "Amatya" },
  { key: "gudhapurusha", label: "Gudhapurusha" },
];

export default function CourtVerdictModal({
  verdict,
  gameState,
  loading,
  onNewCourt,
  onDismiss,
}: CourtVerdictModalProps) {
  const isVictory = verdict.outcome === "victory";
  const maxTurns = gameState.max_turns ?? 6;
  const totalDecrees = gameState.turn_history?.length ?? gameState.turn;

  return (
    <div
      className="fixed inset-0 z-50 bg-[#1e2433]/80 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="court-verdict-title"
    >
      <div
        className={`w-full max-w-lg rounded-xl border bg-[var(--bg-surface)] shadow-2xl overflow-hidden ${
          isVictory ? "border-emerald-400/50" : "border-rose-500/60"
        }`}
      >
        {/* Header */}
        <div
          className={`px-5 py-4 border-b flex items-center justify-between gap-3 ${
            isVictory
              ? "bg-emerald-950/40 border-emerald-500/30"
              : "bg-rose-950/40 border-rose-500/30"
          }`}
        >
          <div>
            <span
              className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] uppercase tracking-wider font-semibold border mb-1.5 ${
                isVictory
                  ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/40"
                  : "bg-rose-500/15 text-rose-300 border-rose-500/40"
              }`}
            >
              {isVictory ? "Royal Victory" : "Court Collapse"}
            </span>
            <h2
              id="court-verdict-title"
              className="text-lg font-semibold text-[var(--text-primary)] leading-tight"
            >
              {verdict.title}
            </h2>
          </div>
          <div className="text-right shrink-0">
            <div className="text-[10px] uppercase tracking-wider text-[var(--text-secondary)]">
              Final Turn
            </div>
            <div className="text-sm font-bold text-[var(--accent-gold)] tabular-nums">
              {gameState.turn} / {maxTurns}
            </div>
          </div>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4">
          <p className="text-sm text-[var(--text-secondary)] leading-relaxed">{verdict.summary}</p>

          {/* Final Saptanga Row */}
          <div>
            <div className="text-[10px] uppercase tracking-wider text-[var(--accent-gold)] font-semibold mb-1.5">
              Final Saptanga State
            </div>
            <div className="grid grid-cols-5 gap-1.5">
              {PILLARS.map(({ key, label }) => {
                const value = gameState.saptanga[key];
                const isFailed =
                  value <= 0 ||
                  verdict.failed_pillars.some((fp) =>
                    fp.toLowerCase().includes(label.toLowerCase())
                  );
                return (
                  <div
                    key={key}
                    className={`rounded border px-2 py-1.5 text-center ${
                      isFailed
                        ? "border-rose-500/60 bg-rose-950/50 text-rose-200"
                        : value >= 65
                          ? "border-emerald-500/35 bg-[var(--bg-elevated)] text-emerald-300"
                          : value >= 35
                            ? "border-[#d4af37]/35 bg-[var(--bg-elevated)] text-[var(--accent-gold)]"
                            : "border-rose-500/35 bg-[var(--bg-elevated)] text-rose-300"
                    }`}
                  >
                    <div className="text-[9px] uppercase tracking-wide text-[var(--text-secondary)] truncate">
                      {label}
                    </div>
                    <div className="text-sm font-bold tabular-nums">{value}</div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Failed Pillars */}
          {verdict.failed_pillars.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-semibold text-rose-300 mr-1">
                Collapsed:
              </span>
              {verdict.failed_pillars.map((pillar) => (
                <span
                  key={pillar}
                  className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-rose-500/15 text-rose-200 border border-rose-500/40"
                >
                  {pillar}
                </span>
              ))}
            </div>
          )}

          {/* Dominant Upayas, Doctrine & Decrees Count */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs pt-2 border-t border-[var(--border-subtle)]">
            <div className="flex flex-wrap items-center gap-1.5">
              {(verdict.dominant_doctrine || gameState.dominant_doctrine) &&
                (verdict.dominant_doctrine || gameState.dominant_doctrine) !== "Unformed" && (
                  <span className="px-2 py-0.5 rounded-full bg-indigo-500/20 border border-indigo-400/45 text-indigo-100 text-[11px] font-semibold">
                    Doctrine: {verdict.dominant_doctrine || gameState.dominant_doctrine}
                  </span>
                )}
              <span className="text-[11px] text-[var(--text-secondary)]">Upayas:</span>
              {verdict.dominant_upayas.length > 0 ? (
                verdict.dominant_upayas.map((upaya) => (
                  <span
                    key={upaya}
                    className="px-2 py-0.5 rounded-full bg-amber-400/15 border border-amber-400/40 text-amber-200 text-[11px] font-medium"
                  >
                    {upaya}
                  </span>
                ))
              ) : (
                <span className="text-[var(--text-secondary)]/70 italic">None recorded</span>
              )}
            </div>
            <span className="text-[11px] text-[var(--text-secondary)] tabular-nums">
              {totalDecrees} {totalDecrees === 1 ? "Decree" : "Decrees"}
            </span>
          </div>

          {/* Subhashita */}
          {(verdict.subhashita_quote || verdict.plain_gloss) && (
            <div className="p-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] italic text-xs text-[#d4af37]/95">
              {verdict.subhashita_quote && <p>&ldquo;{verdict.subhashita_quote}&rdquo;</p>}
              {verdict.plain_gloss && (
                <p className="not-italic text-[var(--text-secondary)] mt-1">{verdict.plain_gloss}</p>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-[var(--border-subtle)] bg-[var(--bg-elevated)] flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onDismiss}
            className="px-3.5 py-2 text-xs font-medium rounded-md border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)] transition"
          >
            Inspect Board
          </button>
          <button
            type="button"
            onClick={onNewCourt}
            disabled={loading}
            className="px-4 py-2 text-xs font-semibold rounded-md bg-[var(--accent-gold)] text-[var(--bg-canvas)] hover:bg-[#e5c158] disabled:opacity-50 transition"
          >
            {loading ? "Starting..." : "New Court"}
          </button>
        </div>
      </div>
    </div>
  );
}
