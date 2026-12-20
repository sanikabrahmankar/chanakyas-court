import type { MinisterState } from "../types";

export type DissentRiskLevel = "Low" | "Watchlist" | "Mutiny Risk";

export interface DissentRiskAssessment {
  level: DissentRiskLevel;
  badgeClass: string;
  avgTrust: number;
  minTrust: number;
  reason: string;
}

/**
 * Derive a minister's defection/dissent risk from their loyalty and trust map.
 */
export function assessDissentRisk(minister: MinisterState): DissentRiskAssessment {
  const trustValues = Object.values(minister.trust_map ?? {}).filter(
    (v): v is number => typeof v === "number" && !Number.isNaN(v)
  );
  const avgTrust =
    trustValues.length > 0
      ? trustValues.reduce((sum, v) => sum + v, 0) / trustValues.length
      : 50;
  const minTrust = trustValues.length > 0 ? Math.min(...trustValues) : 50;

  if (minister.loyalty <= 35 || (minister.loyalty <= 45 && avgTrust < 40) || minTrust <= 20) {
    return {
      level: "Mutiny Risk",
      badgeClass: "bg-rose-500/20 text-rose-200 border-rose-500/50",
      avgTrust: Math.round(avgTrust),
      minTrust,
      reason: `Loyalty ${minister.loyalty} · Avg Trust ${Math.round(avgTrust)} · Min Trust ${minTrust}`,
    };
  }

  if (minister.loyalty < 58 || avgTrust < 46 || minTrust < 35) {
    return {
      level: "Watchlist",
      badgeClass: "bg-amber-500/20 text-amber-200 border-amber-400/50",
      avgTrust: Math.round(avgTrust),
      minTrust,
      reason: `Loyalty ${minister.loyalty} · Avg Trust ${Math.round(avgTrust)} · Min Trust ${minTrust}`,
    };
  }

  return {
    level: "Low",
    badgeClass: "bg-emerald-500/15 text-emerald-300 border-emerald-500/40",
    avgTrust: Math.round(avgTrust),
    minTrust,
    reason: `Loyalty ${minister.loyalty} · Avg Trust ${Math.round(avgTrust)} · Min Trust ${minTrust}`,
  };
}
