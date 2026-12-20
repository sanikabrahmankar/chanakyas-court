export interface Saptanga {
  kosa: number;
  danda: number;
  janapada: number;
  amatya: number;
  gudhapurusha: number;
}

export interface SaptangaDelta {
  kosa: number;
  danda: number;
  janapada: number;
  amatya: number;
  gudhapurusha: number;
}

export interface MinisterState {
  id: string;
  name: string;
  role: string;
  loyalty: number;
  secret_goal: string;
  memory_summary: string;
  trust_map: Record<string, number>;
}

export type PublicStance = "support" | "oppose" | "evade";

export interface MinisterTurnResponse {
  dialogue: string;
  public_stance: PublicStance;
  hidden_thought: string;
  loyalty_delta: number;
  target_minister_id: string | null;
}

export interface ArbiterResponse {
  detected_upayas: string[];
  reasoning: string;
  saptanga_deltas: SaptangaDelta;
  minister_loyalty_deltas: Record<string, number>;
  next_crisis_title: string;
  next_crisis_description: string;
  subhashita_quote: string;
  plain_gloss: string;
}

export type GameStatus = "active" | "victory" | "collapse";

export interface TurnRecord {
  turn: number;
  crisis_title: string;
  decree: string;
  detected_upayas: string[];
  saptanga_deltas: SaptangaDelta;
  reasoning?: string;
}

export interface RealmFaction {
  id: string;
  name: string;
  category: "border" | "guild" | "secondary";
  pressure: number;
  pillar: keyof Saptanga;
  disposition: string;
  brief?: string;
}

export interface RoutingTelemetry {
  arbiter_model_used: string;
  minister_model_used: string;
  escalated_to_carbon: boolean;
  fallback_triggered: boolean;
  batched: boolean;
  arbiter_fallback_triggered?: boolean;
  minister_fallback_triggered?: boolean;
  escalation_reason?: string | null;
  mock_mode?: boolean;
}

export interface CourtVerdict {
  outcome: "victory" | "collapse";
  title: string;
  summary: string;
  failed_pillars: string[];
  dominant_upayas: string[];
  dominant_doctrine?: string;
  subhashita_quote: string;
  plain_gloss: string;
}

export interface GameState {
  turn: number;
  saptanga: Saptanga;
  ministers: MinisterState[];
  active_crisis: Record<string, unknown>;
  whisper_log: Array<Record<string, unknown>>;
  last_arbiter: Record<string, unknown> | null;
  max_turns?: number;
  status?: GameStatus;
  turn_history?: TurnRecord[];
  verdict?: CourtVerdict | null;
  realm_seed?: string;
  active_factions?: RealmFaction[];
  realm_summary?: string;
  danda_count?: number;
  kosa_count?: number;
  janapada_count?: number;
  bheda_count?: number;
  dominant_doctrine?: string;
  recent_decree_themes?: string[];
  last_routing?: RoutingTelemetry | null;
}

export interface DecreeRequest {
  state: GameState;
  player_decree: string;
}

export interface DecreeResponse {
  state: GameState;
  arbiter: ArbiterResponse;
  ministers: Record<string, MinisterTurnResponse>;
  routing?: RoutingTelemetry | null;
}
