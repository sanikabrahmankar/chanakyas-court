from typing import Literal
from pydantic import BaseModel, Field


class Saptanga(BaseModel):
    kosa: int = Field(ge=0, le=100)
    danda: int = Field(ge=0, le=100)
    janapada: int = Field(ge=0, le=100)
    amatya: int = Field(ge=0, le=100)
    gudhapurusha: int = Field(ge=0, le=100)


class SaptangaDelta(BaseModel):
    kosa: int = 0
    danda: int = 0
    janapada: int = 0
    amatya: int = 0
    gudhapurusha: int = 0


class MinisterState(BaseModel):
    id: str
    name: str
    role: str
    loyalty: int
    secret_goal: str
    memory_summary: str
    trust_map: dict[str, int]


class MinisterTurnResponse(BaseModel):
    dialogue: str
    public_stance: Literal["support", "oppose", "evade"]
    hidden_thought: str
    loyalty_delta: int
    target_minister_id: str | None = None


class ArbiterResponse(BaseModel):
    detected_upayas: list[str]
    reasoning: str
    saptanga_deltas: SaptangaDelta
    minister_loyalty_deltas: dict[str, int]
    next_crisis_title: str
    next_crisis_description: str
    subhashita_quote: str
    plain_gloss: str


class TurnRecord(BaseModel):
    turn: int
    crisis_title: str
    decree: str
    detected_upayas: list[str] = Field(default_factory=list)
    saptanga_deltas: SaptangaDelta
    reasoning: str = ""


class RealmFaction(BaseModel):
    id: str
    name: str
    category: Literal["border", "guild", "secondary"] = "secondary"
    pressure: int = Field(default=50, ge=0, le=100)
    pillar: Literal["kosa", "danda", "janapada", "amatya", "gudhapurusha"] = "kosa"
    disposition: str = "restless"
    brief: str = ""


class RoutingTelemetry(BaseModel):
    arbiter_model_used: str
    minister_model_used: str
    escalated_to_carbon: bool = False
    fallback_triggered: bool = False
    batched: bool = True
    arbiter_fallback_triggered: bool = False
    minister_fallback_triggered: bool = False
    escalation_reason: str | None = None
    mock_mode: bool = False


class CourtVerdict(BaseModel):
    outcome: Literal["victory", "collapse"]
    title: str
    summary: str
    failed_pillars: list[str] = Field(default_factory=list)
    dominant_upayas: list[str] = Field(default_factory=list)
    dominant_doctrine: str = ""
    subhashita_quote: str = ""
    plain_gloss: str = ""


class GameState(BaseModel):
    turn: int
    saptanga: Saptanga
    ministers: list[MinisterState]
    active_crisis: dict
    whisper_log: list[dict]
    last_arbiter: dict | None = None
    max_turns: int = 6
    status: Literal["active", "victory", "collapse"] = "active"
    turn_history: list[TurnRecord] = Field(default_factory=list)
    verdict: CourtVerdict | None = None
    realm_seed: str = ""
    active_factions: list[RealmFaction] = Field(default_factory=list)
    realm_summary: str = ""
    danda_count: int = 0
    kosa_count: int = 0
    janapada_count: int = 0
    bheda_count: int = 0
    dominant_doctrine: str = "Unformed"
    recent_decree_themes: list[str] = Field(default_factory=list)
    last_routing: RoutingTelemetry | None = None
