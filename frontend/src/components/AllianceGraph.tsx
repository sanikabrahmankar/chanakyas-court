import type {
  MinisterState,
  MinisterTurnResponse,
  RealmFaction,
  Saptanga,
} from "../types";

interface AllianceGraphProps {
  ministers: MinisterState[];
  ministerTurns: Record<string, MinisterTurnResponse>;
  viewMode: "spymaster" | "judge";
  realmSeed?: string;
  realmSummary?: string;
  activeFactions?: RealmFaction[];
  crisisTitle?: string;
  dominantDoctrine?: string;
  saptanga?: Saptanga;
}

interface NodePosition {
  x: number;
  y: number;
  labelAnchor: "middle" | "start" | "end";
  labelDx: number;
  labelDy: number;
}

const CENTER_X = 250;
const CENTER_Y = 205;

const POSITIONS: NodePosition[] = [
  { x: 250, y: 65, labelAnchor: "middle", labelDx: 0, labelDy: -58 },
  { x: 415, y: 205, labelAnchor: "start", labelDx: 42, labelDy: -4 },
  { x: 250, y: 345, labelAnchor: "middle", labelDx: 0, labelDy: 52 },
  { x: 85, y: 205, labelAnchor: "end", labelDx: -42, labelDy: -4 },
];

function getConciseMinisterLabel(minister: MinisterState): string {
  const haystack = `${minister.id} ${minister.name}`.toLowerCase();
  if (haystack.includes("samahartr")) return "Samahartr";
  if (haystack.includes("vajra")) return "Vajra";
  if (haystack.includes("devadatta")) return "Devadatta";
  if (haystack.includes("chhaya")) return "Chhaya";

  const stripped = minister.name
    .replace(/^(Kautilya's|Acharya|Senapati|Mahamatya|Spymaster|Chief)\s+/i, "")
    .trim();
  const parts = stripped.split(/\s+/);
  return parts[parts.length - 1] || minister.name;
}

function getLoyaltyColor(loyalty: number): string {
  if (loyalty >= 65) return "#34d399"; // emerald-400
  if (loyalty >= 40) return "#fbbf24"; // amber-400
  return "#fb7185"; // rose-400
}

function getTrustColor(trust: number): string {
  if (trust >= 65) return "#34d399";
  if (trust >= 40) return "#fbbf24";
  return "#fb7185";
}

function getPressureColor(pressure: number): string {
  if (pressure >= 72) return "#fb7185"; // rose-400
  if (pressure >= 52) return "#fbbf24"; // amber-400
  return "#34d399"; // emerald-400
}

function getStanceColor(stance?: string): string | null {
  if (stance === "support") return "#34d399";
  if (stance === "oppose") return "#fb7185";
  if (stance === "evade") return "#fbbf24";
  return null;
}

function getCategoryLabel(category: RealmFaction["category"]): string {
  if (category === "border") return "BORDER";
  if (category === "guild") return "GUILD";
  return "FACTION";
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export default function AllianceGraph({
  ministers,
  ministerTurns,
  viewMode,
  realmSeed,
  realmSummary,
  activeFactions = [],
  crisisTitle,
  dominantDoctrine,
  saptanga,
}: AllianceGraphProps) {
  const visibleMinisters = ministers.slice(0, 4);
  const visibleFactions = activeFactions.slice(0, 4);

  if (visibleMinisters.length === 0) {
    return (
      <div className="flex-1 min-w-0 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] flex items-center justify-center p-6 min-h-[320px] text-xs text-[var(--text-secondary)]/80">
        Awaiting realm &amp; minister council data...
      </div>
    );
  }

  const edges: Array<{
    fromIdx: number;
    toIdx: number;
    trust: number;
    isTargeted: boolean;
  }> = [];

  for (let i = 0; i < visibleMinisters.length; i++) {
    for (let j = i + 1; j < visibleMinisters.length; j++) {
      const mA = visibleMinisters[i];
      const mB = visibleMinisters[j];
      const trustAB = mA.trust_map?.[mB.id];
      const trustBA = mB.trust_map?.[mA.id];
      const values = [trustAB, trustBA].filter(
        (v): v is number => typeof v === "number"
      );
      const trust =
        values.length > 0
          ? Math.round(values.reduce((acc, v) => acc + v, 0) / values.length)
          : 50;

      const turnA = ministerTurns[mA.id];
      const turnB = ministerTurns[mB.id];
      const isTargeted =
        turnA?.target_minister_id === mB.id ||
        turnB?.target_minister_id === mA.id;

      edges.push({ fromIdx: i, toIdx: j, trust, isTargeted });
    }
  }

  const avgSaptanga = saptanga
    ? Math.round(
        (saptanga.kosa +
          saptanga.danda +
          saptanga.janapada +
          saptanga.amatya +
          saptanga.gudhapurusha) /
          5
      )
    : 60;
  const throneColor = getLoyaltyColor(avgSaptanga);

  const radius = 24;
  const circumference = 2 * Math.PI * radius;

  return (
    <div className="flex-1 min-w-0 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] flex flex-col justify-between p-3.5 min-h-[340px] gap-3">
      {/* Compact Realm Seed / Crisis Banner */}
      <div
        className="min-w-0 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 space-y-1.5"
        title={realmSummary || undefined}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
            <span className="px-2 py-0.5 rounded bg-[#d4af37]/15 border border-[#d4af37]/45 text-[var(--accent-gold)] font-mono text-[10px] font-semibold tracking-wider shrink-0">
              SEED {realmSeed || "MAURYA"}
            </span>
            {dominantDoctrine && dominantDoctrine !== "Unformed" && (
              <span className="px-2 py-0.5 rounded bg-indigo-500/20 border border-indigo-400/45 text-indigo-100 text-[10px] font-semibold">
                {dominantDoctrine}
              </span>
            )}
          </div>
          <span className="text-[11px] text-[var(--text-secondary)] tabular-nums shrink-0">
            Realm Health <span className="font-semibold text-[var(--text-primary)]">{avgSaptanga}%</span>
          </span>
        </div>
        {crisisTitle && (
          <div className="text-[11px] text-[var(--text-secondary)] leading-snug">
            <span className="text-[var(--accent-gold)] font-semibold mr-1">Crisis:</span>
            {crisisTitle}
          </div>
        )}
      </div>

      {/* Layered SVG Realm & Court Map */}
      <div className="w-full min-w-0 flex items-center justify-center py-1">
        <svg
          viewBox="-75 -55 650 520"
          width="100%"
          height="auto"
          style={{ display: "block" }}
          className="w-full h-auto"
          role="img"
          aria-label="Layered SVG Realm and Minister Alliance Map"
        >
          <defs>
            <radialGradient id="realmMandalaGlow" cx="50%" cy="50%" r="55%">
              <stop offset="0%" stopColor={throneColor} stopOpacity="0.14" />
              <stop offset="60%" stopColor="#333e57" stopOpacity="0.22" />
              <stop offset="100%" stopColor="#272f42" stopOpacity="0.95" />
            </radialGradient>
          </defs>

          {/* Layer 1: Realm Mandala Backdrop */}
          <rect
            x={-67}
            y={-47}
            width={634}
            height={504}
            rx={14}
            fill="url(#realmMandalaGlow)"
            stroke="#475569"
            strokeOpacity={0.85}
            strokeWidth={1.25}
          />
          <ellipse
            cx={CENTER_X}
            cy={CENTER_Y}
            rx={235}
            ry={172}
            fill="none"
            stroke="#d4af37"
            strokeOpacity={0.18}
            strokeWidth={1}
            strokeDasharray="4 4"
          />
          <circle
            cx={CENTER_X}
            cy={CENTER_Y}
            r={138}
            fill="none"
            stroke="#d4af37"
            strokeOpacity={0.26}
            strokeWidth={1}
          />

          {/* Layer 2: Trust Edges (rendered beneath nodes & center COURT ring) */}
          {edges.map(({ fromIdx, toIdx, trust, isTargeted }) => {
            const p1 = POSITIONS[fromIdx];
            const p2 = POSITIONS[toIdx];
            const color = getTrustColor(trust);
            const isVerticalCross = fromIdx === 0 && toIdx === 2;
            const isHorizontalCross = fromIdx === 1 && toIdx === 3;
            const t = isVerticalCross ? 0.27 : isHorizontalCross ? 0.24 : 0.5;
            const badgeX = p1.x + (p2.x - p1.x) * t;
            const badgeY = p1.y + (p2.y - p1.y) * t;
            const scaledWidth = Number((1.2 + (trust / 100) * 2.4).toFixed(2));
            const strokeWidth = isTargeted ? Math.max(scaledWidth + 0.9, 3.2) : scaledWidth;

            return (
              <g key={`${fromIdx}-${toIdx}`}>
                <line
                  x1={p1.x}
                  y1={p1.y}
                  x2={p2.x}
                  y2={p2.y}
                  stroke={color}
                  strokeOpacity={isTargeted ? 0.94 : 0.58}
                  strokeWidth={strokeWidth}
                  strokeDasharray={trust < 40 ? "4 3" : undefined}
                />
                {viewMode === "spymaster" && (
                  <g transform={`translate(${badgeX}, ${badgeY})`}>
                    <rect
                      x={-14}
                      y={-9}
                      width={28}
                      height={18}
                      rx={5}
                      fill="#333e57"
                      stroke={color}
                      strokeOpacity={0.85}
                      strokeWidth={1.1}
                    />
                    <text
                      x={0}
                      y={3.5}
                      textAnchor="middle"
                      fill={color}
                      fontSize="10"
                      fontWeight="700"
                    >
                      {trust}
                    </text>
                  </g>
                )}
              </g>
            );
          })}

          {/* Layer 3: Center COURT Metric Badge inside its own clear ring */}
          <g>
            <circle
              cx={CENTER_X}
              cy={CENTER_Y}
              r={44}
              fill="#1e2433"
              stroke="#475569"
              strokeWidth={1.6}
            />
            <circle
              cx={CENTER_X}
              cy={CENTER_Y}
              r={34}
              fill="#272f42"
              stroke={throneColor}
              strokeOpacity={0.75}
              strokeWidth={1.6}
            />
            <text
              x={CENTER_X}
              y={CENTER_Y - 4}
              textAnchor="middle"
              fill="#d4af37"
              fontSize="9"
              fontWeight="700"
              letterSpacing="1.2"
              className="map-svg-label"
            >
              COURT
            </text>
            <text
              x={CENTER_X}
              y={CENTER_Y + 11}
              textAnchor="middle"
              fill={throneColor}
              fontSize="11.5"
              fontWeight="700"
              className="map-svg-label"
            >
              {avgSaptanga}%
            </text>
          </g>

          {/* Layer 4: 4 Minister Nodes with Loyalty & Alignment Styling */}
          {visibleMinisters.map((minister, idx) => {
            const pos = POSITIONS[idx];
            const loyalty = Math.max(0, Math.min(100, minister.loyalty));
            const loyaltyColor = getLoyaltyColor(loyalty);
            const dashOffset = circumference * (1 - loyalty / 100);
            const turn = ministerTurns[minister.id];
            const stanceColor = getStanceColor(turn?.public_stance);
            const conciseLabel = getConciseMinisterLabel(minister);
            const fullTitle = minister.role
              ? `${minister.name} — ${minister.role}`
              : minister.name;
            const alignmentFill =
              turn?.public_stance === "support"
                ? "#11423b"
                : turn?.public_stance === "oppose"
                  ? "#4c1828"
                  : turn?.public_stance === "evade"
                    ? "#453211"
                    : "#333e57";

            return (
              <g key={minister.id} transform={`translate(${pos.x}, ${pos.y})`}>
                <title>{fullTitle}</title>
                {/* Alignment outer aura */}
                {stanceColor && (
                  <circle
                    r={radius + 5}
                    fill="none"
                    stroke={stanceColor}
                    strokeOpacity={0.48}
                    strokeWidth={2}
                  />
                )}
                {/* Base circle */}
                <circle
                  r={radius}
                  fill={alignmentFill}
                  stroke="#475569"
                  strokeWidth={3.5}
                />
                {/* Loyalty arc */}
                <circle
                  r={radius}
                  fill="none"
                  stroke={loyaltyColor}
                  strokeWidth={3.5}
                  strokeDasharray={circumference}
                  strokeDashoffset={dashOffset}
                  strokeLinecap="round"
                  transform="rotate(-90)"
                />
                {/* Initials */}
                <text
                  x={0}
                  y={4.5}
                  textAnchor="middle"
                  fill="#f8fafc"
                  fontSize="12"
                  fontWeight="700"
                  letterSpacing="0.5"
                >
                  {getInitials(minister.name)}
                </text>

                {/* Stance indicator dot */}
                {stanceColor && (
                  <circle
                    cx={17}
                    cy={-17}
                    r={5}
                    fill={stanceColor}
                    stroke="#272f42"
                    strokeWidth={1.5}
                  />
                )}

                {/* Concise Minister Label & Loyalty stacked with explicit dy and halo stroke */}
                <text
                  x={pos.labelDx}
                  y={pos.labelDy}
                  textAnchor={pos.labelAnchor}
                  className="map-svg-label"
                >
                  <title>{fullTitle}</title>
                  <tspan
                    x={pos.labelDx}
                    dy={0}
                    fill="#f8fafc"
                    fontSize="12"
                    fontWeight="600"
                  >
                    {conciseLabel}
                  </tspan>
                  <tspan
                    x={pos.labelDx}
                    dy={15}
                    fill={loyaltyColor}
                    fontSize="10.5"
                    fontWeight="600"
                  >
                    {loyalty}%{turn?.public_stance ? ` · ${turn.public_stance}` : " loyalty"}
                  </tspan>
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      {/* Non-truncating Faction Pressure Pills */}
      {visibleFactions.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {visibleFactions.map((faction) => {
            const pColor = getPressureColor(faction.pressure);
            const tooltip =
              faction.brief ||
              `${faction.name} · ${faction.disposition} (${faction.pillar.toUpperCase()} ${faction.pressure}%)`;

            return (
              <div
                key={faction.id}
                title={tooltip}
                className="min-w-0 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-2 space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className="text-[9px] font-bold tracking-wider uppercase"
                    style={{ color: pColor }}
                  >
                    {getCategoryLabel(faction.category)}
                  </span>
                  <span
                    className="text-[11px] font-bold tabular-nums"
                    style={{ color: pColor }}
                  >
                    {faction.pressure}%
                  </span>
                </div>
                <div className="text-xs font-medium text-[var(--text-primary)] leading-snug break-words">
                  {faction.name}
                </div>
                <div className="h-1.5 w-full rounded-full bg-[var(--bg-canvas)] overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{
                      width: `${Math.max(4, Math.min(100, faction.pressure))}%`,
                      backgroundColor: pColor,
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Compact Legend */}
      <div className="flex flex-wrap items-center justify-center gap-4 text-[11px] text-[var(--text-secondary)] border-t border-[var(--border-subtle)] pt-2">
        <span className="flex items-center gap-1.5">
          <span className="inline-block w-2 h-2 rounded-full bg-emerald-400" />
          High Trust / Calm
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block w-2 h-2 rounded-full bg-amber-400" />
          Wary / Evade
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block w-2 h-2 rounded-full bg-rose-400" />
          Hostile / High Pressure
        </span>
      </div>
    </div>
  );
}
