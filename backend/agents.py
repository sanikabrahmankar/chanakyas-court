import asyncio
from collections import Counter
import os
import re
from pathlib import Path
from dotenv import load_dotenv
from google import genai
from google.genai import errors, types
from pydantic import BaseModel

from schemas import (
    ArbiterResponse,
    CourtVerdict,
    GameState,
    MinisterState,
    MinisterTurnResponse,
    RoutingTelemetry,
    Saptanga,
    SaptangaDelta,
    TurnRecord,
)

_ENV_PATH = Path(__file__).resolve().parent / ".env"


def _load_env() -> None:
    load_dotenv(dotenv_path=_ENV_PATH, override=True)
    load_dotenv(override=True)


_load_env()

DEFAULT_ARBITER_MODEL = "gemini-4-neon"
DEFAULT_MINISTER_MODEL = "gemini-4-hydrogen"
DEFAULT_WHISPER_MODEL = "gemini-4-hydrogen"
DEFAULT_ESCALATION_MODEL = "gemini-4-carbon"
DEFAULT_FALLBACK_MODEL = "gemini-4-hydrogen"
DEFAULT_MAX_TURNS = 6
WHISPER_LOG_LIMIT = 4
_ESCALATION_SAPTANGA_THRESHOLD = 25
_CRITICAL_CRISIS_THRESHOLD = 30
# Only auto-fallback on transient unavailability; keep 400/404 visible during setup.
_FALLBACK_STATUS_CODES = {503}
_RETRY_DELAYS = (0.3, 0.8)
_MINISTER_CONCURRENCY = 4
_REQUEST_TIMEOUT_SECONDS = 12.0

_PILLAR_LABELS: dict[str, str] = {
    "kosa": "Kosa (Treasury)",
    "danda": "Danda (Army)",
    "janapada": "Janapada (People)",
    "amatya": "Amatya (Council)",
    "gudhapurusha": "Gudhapurusha (Spies)",
}

_COLLAPSE_TITLES: dict[str, str] = {
    "Kosa (Treasury)": "Treasury Ruin",
    "Danda (Army)": "Military Mutiny",
    "Janapada (People)": "Peasant Uprising",
    "Amatya (Council)": "Council Dissolution",
    "Gudhapurusha (Spies)": "Intelligence Blindness",
    "Council Loyalty": "Palace Coup",
}

_CRITICAL_PILLAR_CRISES: dict[str, tuple[str, str]] = {
    "kosa": (
        "Royal Treasury Insolvency",
        "Royal coffers near exhaustion. Mint masters refuse credit, and mercenaries demand immediate silver.",
    ),
    "danda": (
        "Frontier Garrison Mutiny",
        "Unpaid captains on the northern march threaten to march on the capital unless discipline or pay is restored.",
    ),
    "janapada": (
        "Capital Bread Riots",
        "Crowds blockade the inner markets as grain prices triple and rumors of hoarding spark open unrest.",
    ),
    "amatya": (
        "Ministerial Factional Deadlock",
        "Rival factions inside the Mantriparishad stall royal edicts and quietly sabotage provincial administration.",
    ),
    "gudhapurusha": (
        "Foreign Spy Ring Breach",
        "Enemy envoys have compromised the cipher network, leaving the court blind to imminent betrayal.",
    ),
}

_TURN_CRISIS_ARC: dict[int, tuple[str, str]] = {
    2: (
        "Guild Caravan Tariff Standoff",
        "Provincial merchants demand tariff concessions before releasing winter grain reserves to the capital.",
    ),
    3: (
        "Border Satrap Incursion & Supply Lines",
        "A tributary governor tests your frontier forts while raiding supply caravans bound for the royal storehouses.",
    ),
    4: (
        "Temple Land Audit & Purohita Ultimatum",
        "Orthodox patrons oppose taxing temple endowments to fund defense and relief, threatening moral legitimacy.",
    ),
    5: (
        "Conspirators in the Mantriparishad",
        "Intercepted seals reveal a covert pact among dissatisfied elites plotting to dictate succession terms.",
    ),
    6: (
        "Final Reckoning of the Empire",
        "Guilds, army commanders, and foreign envoys converge before the throne; your final decree seals the realm's fate.",
    ),
}

_DOCTRINE_MIDGAME_CRISES: dict[str, dict[int, tuple[str, str]]] = {
    "Iron Danda": {
        3: (
            "Generals' Ultimatum & Underground Guild Boycott",
            "Repeated martial decrees have emboldened army captains to demand provincial fiefs while merchants quietly shutter granaries.",
        ),
        4: (
            "Martial Law Backlash in the Capital Wards",
            "Citizens whisper of tyranny after repeated crackdowns; orthodox elders question whether royal Danda has eclipsed Dharma.",
        ),
        5: (
            "Praetorian Pact Against the Throne",
            "Vajra's junior commanders and fearful nobles debate curbing royal authority before the next military purge.",
        ),
    },
    "Kosa Mercantilism": {
        3: (
            "Artisan Tax Revolt & Silver Hoarding",
            "Relentless fiscal extraction fills the treasury, but urban craft guilds strike and demand immediate grain price caps.",
        ),
        4: (
            "Merchant Oligarchy Demands a Council Seat",
            "Emboldened by your treasury-first decrees, wealthy shreni masters threaten to withhold credit unless granted ministerial vetoes.",
        ),
        5: (
            "Mercenary Pay Dispute & Empty Granary Riots",
            "Coin sits locked in royal vaults while frontier captains and hungry citizens accuse the throne of valuing silver over loyalty.",
        ),
    },
    "Janapada Dharma": {
        3: (
            "Strained Royal Granaries & Border Opportunism",
            "Generous relief edicts won public acclaim, yet rival frontier lords sense fiscal strain and test your garrison resolve.",
        ),
        4: (
            "Populist Assembly Challenges Noble Privileges",
            "City elders emboldened by royal clemency petition to strip tax exemptions from merchant patrons and royal courtiers alike.",
        ),
        5: (
            "Treasury Deficit & Discontented Commanders",
            "Sustained welfare decrees leave military stipends thin as elites quietly plot to force a stricter fiscal regency.",
        ),
    },
    "Shadow Bheda": {
        3: (
            "Double-Agent Purge in the Cipher Network",
            "Your habit of covert manipulation sparks counter-espionage; rival factions feed forged intelligence into court channels.",
        ),
        4: (
            "Paranoid Mantriparishad Demands Public Oaths",
            "Ministers suspect one another of secret traps after repeated Bheda maneuvers, stalling routine provincial decrees.",
        ),
        5: (
            "Exposed Whisper Dossier Before the Court",
            "Leaked intelligence notes implicate palace insiders, threatening to shatter ministerial cohesion unless the throne answers openly.",
        ),
    },
}

_DANDA_KEYWORDS = {
    "army", "troops", "seize", "arrest", "execute", "force", "martial", "raid",
    "crush", "garrison", "march", "punish", "sword", "senapati", "soldier", "war",
    "fort", "blockade", "conscript", "crackdown",
}
_KOSA_KEYWORDS = {
    "tax", "tariff", "treasury", "gold", "silver", "coin", "merchant", "guild",
    "audit", "confiscate", "toll", "revenue", "kosa", "debt", "fine", "loan",
    "bullion", "shreni", "mint", "customs", "levy",
}
_JANAPADA_KEYWORDS = {
    "relief", "feed", "distribute", "charity", "people", "citizen",
    "peasant", "welfare", "temple", "pardon", "mercy", "dharma", "janapada",
    "subsidy", "amnesty", "public", "poor", "ration", "negotiate", "peace",
}
_BHEDA_KEYWORDS = {
    "spy", "informant", "bribe", "blackmail", "divide", "infiltrate", "covert",
    "whisper", "shadow", "gudhapurusha", "chhaya", "secret", "plant", "sabotage",
    "cipher", "agent", "double", "entrap",
}


def _parse_bool(raw: str | None, default: bool) -> bool:
    if raw is None or not raw.strip():
        return default
    return raw.strip().lower() not in {"0", "false", "no", "off"}


def _parse_int(raw: str | None, default: int) -> int:
    if raw is None or not raw.strip():
        return default
    try:
        value = int(raw.strip())
        return value if value > 0 else default
    except ValueError:
        return default


def _get_model_id(env_var: str, default: str) -> str:
    _load_env()
    return os.getenv(env_var, default).strip() or default


def _get_bool_env(env_var: str, default: bool) -> bool:
    _load_env()
    return _parse_bool(os.getenv(env_var), default)


def _get_int_env(env_var: str, default: int) -> int:
    _load_env()
    return _parse_int(os.getenv(env_var), default)


ARBITER_MODEL = _get_model_id("ARBITER_MODEL", DEFAULT_ARBITER_MODEL)
ARB_MODEL = ARBITER_MODEL
MINISTER_MODEL = _get_model_id("MINISTER_MODEL", DEFAULT_MINISTER_MODEL)
WHISPER_MODEL = _get_model_id("WHISPER_MODEL", DEFAULT_WHISPER_MODEL)
ESCALATION_MODEL = _get_model_id("ESCALATION_MODEL", DEFAULT_ESCALATION_MODEL)
FALLBACK_MODEL = _get_model_id("FALLBACK_MODEL", DEFAULT_FALLBACK_MODEL)
BATCH_MINISTERS = _get_bool_env("BATCH_MINISTERS", True)
MAX_TURNS = _get_int_env("MAX_TURNS", DEFAULT_MAX_TURNS)
DEV_MOCK_AI = _get_bool_env("DEV_MOCK_AI", False)

RoutingMeta = RoutingTelemetry


class _MinisterLoyaltyDelta(BaseModel):
    minister_id: str
    delta: int


class _ArbiterModelResponse(BaseModel):
    detected_upayas: list[str]
    reasoning: str
    saptanga_deltas: SaptangaDelta
    minister_loyalty_deltas: list[_MinisterLoyaltyDelta]
    next_crisis_title: str
    next_crisis_description: str
    subhashita_quote: str
    plain_gloss: str


class _BatchedMinisterReaction(BaseModel):
    minister_id: str
    response: MinisterTurnResponse


class _BatchedMinistersResponse(BaseModel):
    reactions: list[_BatchedMinisterReaction]


class _WhisperLine(BaseModel):
    speaker_id: str
    speaker_name: str
    line: str


class _WhisperExchange(BaseModel):
    lines: list[_WhisperLine]


def _escalation_reason(state: GameState, max_turns: int) -> str | None:
    saptanga_values = (
        state.saptanga.kosa,
        state.saptanga.danda,
        state.saptanga.janapada,
        state.saptanga.amatya,
        state.saptanga.gudhapurusha,
    )
    is_final_arc = state.turn >= max_turns - 1
    is_critical_pillar = any(value < _ESCALATION_SAPTANGA_THRESHOLD for value in saptanga_values)
    if is_final_arc and is_critical_pillar:
        return "Final-turn climax & critical pillar (<25)"
    if is_critical_pillar:
        return "Critical Saptanga pillar (<25)"
    if is_final_arc:
        return "Final-turn climax"
    return None


def _should_escalate_arbiter(state: GameState, max_turns: int) -> bool:
    return _escalation_reason(state, max_turns) is not None


def _get_client() -> genai.Client:
    _load_env()
    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    if not api_key:
        raise RuntimeError(
            "GEMINI_API_KEY is missing. Set GEMINI_API_KEY in backend/.env or environment variables."
        )
    return genai.Client(api_key=api_key)


def _clamp(value: int, low: int, high: int) -> int:
    return max(low, min(high, value))


def _is_unavailable_error(exc: Exception) -> bool:
    if isinstance(exc, errors.APIError):
        if exc.code == 503:
            return True
        status = (getattr(exc, "status", None) or "").upper()
        if status == "UNAVAILABLE":
            return True
        text = str(exc).upper()
        return "503" in text or "UNAVAILABLE" in text
    return False


def _is_quota_error(exc: Exception) -> bool:
    if isinstance(exc, errors.APIError):
        if exc.code == 429:
            return True
        status = (getattr(exc, "status", None) or "").upper()
        if status == "RESOURCE_EXHAUSTED":
            return True
        text = str(exc).upper()
        return "429" in text or "RESOURCE_EXHAUSTED" in text
    return False


def _is_retryable_error(exc: Exception) -> bool:
    if _is_quota_error(exc):
        return False
    return _is_unavailable_error(exc)


def _should_fallback(exc: Exception, model: str, fallback_model: str) -> bool:
    if _is_quota_error(exc):
        return False
    if model == fallback_model:
        return False
    if isinstance(exc, errors.APIError):
        if exc.code is not None and (exc.code in _FALLBACK_STATUS_CODES or 500 <= exc.code < 600):
            return True
        return _is_unavailable_error(exc)
    return isinstance(exc, asyncio.TimeoutError)


async def _generate_with_retry(
    client: genai.Client,
    model: str,
    contents: str,
    config: types.GenerateContentConfig,
    fail_fast_on_unavailable: bool = False,
):
    for attempt in range(len(_RETRY_DELAYS) + 1):
        try:
            return await asyncio.wait_for(
                client.aio.models.generate_content(
                    model=model,
                    contents=contents,
                    config=config,
                ),
                timeout=_REQUEST_TIMEOUT_SECONDS,
            )
        except Exception as exc:
            if _is_quota_error(exc):
                raise RuntimeError(
                    "Gemini API quota exceeded (429 RESOURCE_EXHAUSTED). Wait and retry or set DEV_MOCK_AI=true."
                ) from exc
            if fail_fast_on_unavailable and _is_unavailable_error(exc):
                raise
            if attempt >= len(_RETRY_DELAYS) or not _is_retryable_error(exc):
                raise
            await asyncio.sleep(_RETRY_DELAYS[attempt])


async def _generate_with_fallback(
    client: genai.Client,
    model: str,
    contents: str,
    config: types.GenerateContentConfig,
    fallback_model: str | None = None,
) -> tuple[object, str, bool]:
    resolved_fallback = fallback_model or _get_model_id("FALLBACK_MODEL", DEFAULT_FALLBACK_MODEL)
    try:
        response = await _generate_with_retry(
            client=client,
            model=model,
            contents=contents,
            config=config,
            fail_fast_on_unavailable=(model != resolved_fallback),
        )
        return response, model, False
    except Exception as exc:
        if not _should_fallback(exc, model, resolved_fallback):
            raise
        response = await _generate_with_retry(
            client=client,
            model=resolved_fallback,
            contents=contents,
            config=config,
            fail_fast_on_unavailable=False,
        )
        return response, resolved_fallback, True


def _parse_response(response, model_cls):
    parsed = getattr(response, "parsed", None)
    if isinstance(parsed, model_cls):
        return parsed
    if isinstance(parsed, dict):
        return model_cls.model_validate(parsed)
    text = (getattr(response, "text", None) or "").strip()
    if not text:
        raise ValueError(f"Model returned an empty response for {model_cls.__name__}")
    if text.startswith("```"):
        text = re.sub(r"^```(?:json)?\s*|\s*```$", "", text, flags=re.DOTALL).strip()
    return model_cls.model_validate_json(text)


def _trim_to_two_sentences(text: str) -> str:
    parts = [s.strip() for s in re.split(r"(?<=[.!?])\s+", text.strip()) if s.strip()]
    if not parts:
        return ""
    return " ".join(parts[:2])


def _classify_decree_tendencies(
    decree: str,
    arbiter: ArbiterResponse,
) -> tuple[bool, bool, bool, bool, str]:
    tokens = set(re.findall(r"[a-z]+", decree.lower()))
    upayas_lower = {u.strip().lower() for u in arbiter.detected_upayas}

    is_danda = bool(tokens & _DANDA_KEYWORDS) or ("danda" in upayas_lower)
    is_kosa = bool(tokens & _KOSA_KEYWORDS) or ("dana" in upayas_lower)
    is_janapada = bool(tokens & _JANAPADA_KEYWORDS) or ("sama" in upayas_lower)
    is_bheda = bool(tokens & _BHEDA_KEYWORDS) or ("bheda" in upayas_lower)

    scores = {
        "Iron Danda": int(is_danda) + arbiter.saptanga_deltas.danda,
        "Kosa Mercantilism": int(is_kosa) + arbiter.saptanga_deltas.kosa,
        "Janapada Dharma": int(is_janapada) + arbiter.saptanga_deltas.janapada,
        "Shadow Bheda": int(is_bheda) + arbiter.saptanga_deltas.gudhapurusha,
    }
    dominant = max(scores.items(), key=lambda kv: kv[1])[0]
    return is_danda, is_kosa, is_janapada, is_bheda, dominant


def _next_crisis_for_turn(
    state: GameState,
    arbiter: ArbiterResponse,
    next_turn: int,
    dominant_doctrine: str,
) -> tuple[str, str]:
    for pillar, (title, desc) in _CRITICAL_PILLAR_CRISES.items():
        if getattr(state.saptanga, pillar) < _CRITICAL_CRISIS_THRESHOLD:
            return title, desc

    doctrine_arc = _DOCTRINE_MIDGAME_CRISES.get(dominant_doctrine, {})
    if next_turn in doctrine_arc:
        return doctrine_arc[next_turn]
    if next_turn in _TURN_CRISIS_ARC:
        return _TURN_CRISIS_ARC[next_turn]
    return arbiter.next_crisis_title, arbiter.next_crisis_description


def _evaluate_verdict(state: GameState, arbiter: ArbiterResponse) -> CourtVerdict | None:
    failed = [
        label
        for attr, label in _PILLAR_LABELS.items()
        if getattr(state.saptanga, attr) <= 0
    ]
    min_loyalty = min((m.loyalty for m in state.ministers), default=50)
    if failed or min_loyalty <= 0:
        if not failed:
            failed = ["Council Loyalty"]
        title = _COLLAPSE_TITLES.get(failed[0], "Court Collapse")
        return CourtVerdict(
            outcome="collapse",
            title=title,
            summary=f"The realm fell into disarray ({', '.join(failed)}).",
            failed_pillars=failed,
            dominant_upayas=arbiter.detected_upayas[:3],
            dominant_doctrine=state.dominant_doctrine,
            subhashita_quote=arbiter.subhashita_quote,
            plain_gloss=arbiter.plain_gloss,
        )

    if state.turn >= state.max_turns:
        return CourtVerdict(
            outcome="victory",
            title="Sovereignty Endures",
            summary=f"You guided the court through {state.max_turns} turns under {state.dominant_doctrine}.",
            failed_pillars=[],
            dominant_upayas=arbiter.detected_upayas[:3],
            dominant_doctrine=state.dominant_doctrine,
            subhashita_quote=arbiter.subhashita_quote,
            plain_gloss=arbiter.plain_gloss,
        )
    return None


def _mock_arbiter(state: GameState, decree: str, escalated: bool) -> ArbiterResponse:
    lower = decree.lower()
    upayas = ["sama"]
    deltas = SaptangaDelta(kosa=-2, danda=1, janapada=3, amatya=1, gudhapurushe=0)
    if any(k in lower for k in _DANDA_KEYWORDS):
        upayas = ["danda"]
        deltas = SaptangaDelta(kosa=1, danda=4, janapada=-4, amatya=-2, gudhapurushe=2)
    elif any(k in lower for k in _KOSA_KEYWORDS):
        upayas = ["dana"]
        deltas = SaptangaDelta(kosa=5, danda=-1, janapada=-2, amatya=1, gudhapurushe=-1)
    elif any(k in lower for k in _BHEDA_KEYWORDS):
        upayas = ["bheda"]
        deltas = SaptangaDelta(kosa=-1, danda=0, janapada=-1, amatya=-2, gudhapurushe=5)

    return ArbiterResponse(
        detected_upayas=upayas,
        reasoning=_trim_to_two_sentences(
            f"{'Escalated council review: ' if escalated else ''}Decree weighed against {state.realm_summary}"
        ),
        saptanga_deltas=deltas,
        minister_loyalty_deltas={m.id: 1 for m in state.ministers},
        next_crisis_title="Court Repercussions",
        next_crisis_description="Factions recalibrate their expectations following your edict.",
        subhashita_quote="Udyamena hi sidhyanti karyani na manorathaih.",
        plain_gloss="Effort, not wishful thinking, accomplishes statecraft.",
    )


async def run_arbiter(
    state: GameState,
    player_decree: str,
    max_turns: int | None = None,
) -> tuple[GameState, ArbiterResponse, RoutingTelemetry]:
    effective_max_turns = max_turns or _get_int_env("MAX_TURNS", DEFAULT_MAX_TURNS)
    reason = _escalation_reason(state, effective_max_turns)
    escalated = reason is not None

    arbiter_model = _get_model_id("ARBITER_MODEL", DEFAULT_ARBITER_MODEL)
    escalation_model = _get_model_id("ESCALATION_MODEL", DEFAULT_ESCALATION_MODEL)
    fallback_model = _get_model_id("FALLBACK_MODEL", DEFAULT_FALLBACK_MODEL)
    minister_model = _get_model_id("MINISTER_MODEL", DEFAULT_MINISTER_MODEL)
    batched = _get_bool_env("BATCH_MINISTERS", True)

    target_model = escalation_model if escalated else arbiter_model

    if _get_bool_env("DEV_MOCK_AI", False):
        arbiter = _mock_arbiter(state, player_decree, escalated)
        used_model = target_model
        fallback_used = False
    else:
        client = _get_client()
        prompt = (
            f"You are the Kautilya Arbiter for Chanakya's Court. Turn {state.turn}/{effective_max_turns}.\n"
            f"Realm: {state.realm_summary}\n"
            f"Dominant doctrine: {state.dominant_doctrine}\n"
            f"Saptanga: {state.saptanga.model_dump()}\n"
            f"Crisis: {state.active_crisis}\n"
            f"Decree: {player_decree}\n"
            "Return JSON matching the schema with concise reasoning and bounded deltas (-8..8)."
        )
        config = types.GenerateContentConfig(
            response_mime_type="application/json",
            response_schema=_ArbiterModelResponse,
            temperature=0.4,
        )
        response, used_model, fallback_used = await _generate_with_fallback(
            client=client,
            model=target_model,
            contents=prompt,
            config=config,
            fallback_model=fallback_model,
        )
        raw = _parse_response(response, _ArbiterModelResponse)
        loyalty_map = {item.minister_id: item.delta for item in raw.minister_loyalty_deltas}
        arbiter = ArbiterResponse(
            detected_upayas=raw.detected_upayas,
            reasoning=_trim_to_two_sentences(raw.reasoning),
            saptanga_deltas=SaptangaDelta(
                kosa=_clamp(raw.saptanga_deltas.kosa, -12, 12),
                danda=_clamp(raw.saptanga_deltas.danda, -12, 12),
                janapada=_clamp(raw.saptanga_deltas.janapada, -12, 12),
                amatya=_clamp(raw.saptanga_deltas.amatya, -12, 12),
                gudhapurusha=_clamp(raw.saptanga_deltas.gudhapurusha, -12, 12),
            ),
            minister_loyalty_deltas=loyalty_map,
            next_crisis_title=raw.next_crisis_title,
            next_crisis_description=raw.next_crisis_description,
            subhashita_quote=raw.subhashita_quote,
            plain_gloss=raw.plain_gloss,
        )

    is_danda, is_kosa, is_janapada, is_bheda, dominant = _classify_decree_tendencies(
        player_decree, arbiter
    )
    new_saptanga = Saptanga(
        kosa=_clamp(state.saptanga.kosa + arbiter.saptanga_deltas.kosa, 0, 100),
        danda=_clamp(state.saptanga.danda + arbiter.saptanga_deltas.danda, 0, 100),
        janapada=_clamp(state.saptanga.janapada + arbiter.saptanga_deltas.janapada, 0, 100),
        amatya=_clamp(state.saptanga.amatya + arbiter.saptanga_deltas.amatya, 0, 100),
        gudhapurusha=_clamp(state.saptanga.gudhapurusha + arbiter.saptanga_deltas.gudhapurusha, 0, 100),
    )

    updated_ministers = [
        m.model_copy(
            update={
                "loyalty": _clamp(
                    m.loyalty + arbiter.minister_loyalty_deltas.get(m.id, 0), 0, 100
                )
            }
        )
        for m in state.ministers
    ]

    record = TurnRecord(
        turn=state.turn,
        crisis_title=str(state.active_crisis.get("title", "")),
        decree=player_decree.strip(),
        detected_upayas=arbiter.detected_upayas,
        saptanga_deltas=arbiter.saptanga_deltas,
        reasoning=arbiter.reasoning,
    )

    next_turn = state.turn + 1
    next_title, next_desc = _next_crisis_for_turn(
        state.model_copy(update={"saptanga": new_saptanga}),
        arbiter,
        next_turn,
        dominant,
    )

    themes = (state.recent_decree_themes + [dominant])[-5:]
    routing = RoutingTelemetry(
        arbiter_model_used=used_model,
        minister_model_used=minister_model,
        escalated_to_carbon=escalated,
        fallback_triggered=fallback_used,
        batched=batched,
        arbiter_fallback_triggered=fallback_used,
        minister_fallback_triggered=False,
        escalation_reason=reason,
        mock_mode=_get_bool_env("DEV_MOCK_AI", False),
    )

    next_state = state.model_copy(
        update={
            "turn": next_turn,
            "max_turns": effective_max_turns,
            "saptanga": new_saptanga,
            "ministers": updated_ministers,
            "active_crisis": {"id": f"crisis_{next_turn}", "title": next_title, "description": next_desc},
            "last_arbiter": arbiter.model_dump(),
            "turn_history": (state.turn_history + [record])[-12:],
            "danda_count": state.danda_count + int(is_danda),
            "kosa_count": state.kosa_count + int(is_kosa),
            "janapada_count": state.janapada_count + int(is_janapada),
            "bheda_count": state.bheda_count + int(is_bheda),
            "dominant_doctrine": dominant,
            "recent_decree_themes": themes,
            "last_routing": routing,
        }
    )

    verdict = _evaluate_verdict(state.model_copy(update={"saptanga": new_saptanga, "ministers": updated_ministers, "dominant_doctrine": dominant}), arbiter)
    if verdict is not None:
        next_state = next_state.model_copy(
            update={"status": verdict.outcome, "verdict": verdict}
        )

    return next_state, arbiter, routing


async def run_ministers_parallel(
    state: GameState,
    player_decree: str,
    arbiter: ArbiterResponse,
) -> tuple[GameState, dict[str, MinisterTurnResponse], RoutingTelemetry]:
    minister_model = _get_model_id("MINISTER_MODEL", DEFAULT_MINISTER_MODEL)
    fallback_model = _get_model_id("FALLBACK_MODEL", DEFAULT_FALLBACK_MODEL)
    batched = _get_bool_env("BATCH_MINISTERS", True)
    mock_mode = _get_bool_env("DEV_MOCK_AI", False)

    prior_routing = state.last_routing or RoutingTelemetry(
        arbiter_model_used=_get_model_id("ARBITER_MODEL", DEFAULT_ARBITER_MODEL),
        minister_model_used=minister_model,
        batched=batched,
        mock_mode=mock_mode,
    )

    responses: dict[str, MinisterTurnResponse] = {}
    used_minister_model = minister_model
    minister_fallback = False

    if mock_mode:
        for m in state.ministers:
            responses[m.id] = MinisterTurnResponse(
                dialogue=f"{m.name} notes your edict on '{player_decree[:60]}'.",
                public_stance="support" if m.loyalty >= 55 else "evade",
                hidden_thought=f"Protecting {m.secret_goal.lower()}",
                loyalty_delta=0,
                target_minister_id=None,
            )
    else:
        client = _get_client()
        roster_text = "\n".join(
            f"- id={m.id}, name={m.name}, loyalty={m.loyalty}, goal={m.secret_goal}"
            for m in state.ministers
        )
        prompt = (
            f"Generate reactions for all 4 ministers in Chanakya's Court.\n"
            f"Decree: {player_decree}\nArbiter upayas: {arbiter.detected_upayas}\n"
            f"Dominant doctrine: {state.dominant_doctrine}\nMinisters:\n{roster_text}"
        )
        config = types.GenerateContentConfig(
            response_mime_type="application/json",
            response_schema=_BatchedMinistersResponse,
            temperature=0.5,
        )
        response, used_minister_model, minister_fallback = await _generate_with_fallback(
            client=client,
            model=minister_model,
            contents=prompt,
            config=config,
            fallback_model=fallback_model,
        )
        parsed = _parse_response(response, _BatchedMinistersResponse)
        for item in parsed.reactions:
            responses[item.minister_id] = item.response
        for m in state.ministers:
            responses.setdefault(
                m.id,
                MinisterTurnResponse(
                    dialogue="The minister bows in measured silence.",
                    public_stance="evade",
                    hidden_thought="Awaiting clearer court alignment.",
                    loyalty_delta=0,
                ),
            )

    updated_ministers: list[MinisterState] = []
    for m in state.ministers:
        resp = responses[m.id]
        updated_ministers.append(
            m.model_copy(
                update={
                    "loyalty": _clamp(m.loyalty + resp.loyalty_delta, 0, 100),
                    "memory_summary": _trim_to_two_sentences(
                        f"Turn {state.turn - 1}: {resp.dialogue} | {resp.hidden_thought}"
                    ),
                }
            )
        )

    combined_routing = prior_routing.model_copy(
        update={
            "minister_model_used": used_minister_model,
            "minister_fallback_triggered": minister_fallback,
            "fallback_triggered": prior_routing.arbiter_fallback_triggered or minister_fallback,
            "batched": batched,
            "mock_mode": mock_mode,
        }
    )

    final_state = state.model_copy(
        update={
            "ministers": updated_ministers,
            "whisper_log": state.whisper_log[-WHISPER_LOG_LIMIT:],
            "last_routing": combined_routing,
        }
    )
    return final_state, responses, combined_routing


async def run_whisper(state: GameState) -> GameState:
    whisper_model = _get_model_id("WHISPER_MODEL", DEFAULT_WHISPER_MODEL)
    fallback_model = _get_model_id("FALLBACK_MODEL", DEFAULT_FALLBACK_MODEL)

    if _get_bool_env("DEV_MOCK_AI", False):
        lines = [
            {
                "speaker_id": "gudhapurusha",
                "speaker_name": "Chhaya",
                "line": f"Informants report shifting margins around {state.realm_seed or 'the capital'}.",
            }
        ]
    else:
        client = _get_client()
        prompt = (
            f"Generate 2 brief palace whispers for Chanakya's Court (turn {state.turn}). "
            f"Realm: {state.realm_summary}. Crisis: {state.active_crisis}."
        )
        config = types.GenerateContentConfig(
            response_mime_type="application/json",
            response_schema=_WhisperExchange,
            temperature=0.7,
        )
        response, _, _ = await _generate_with_fallback(
            client=client,
            model=whisper_model,
            contents=prompt,
            config=config,
            fallback_model=fallback_model,
        )
        parsed = _parse_response(response, _WhisperExchange)
        lines = [line.model_dump() for line in parsed.lines[:2]]

    entry = {"turn": state.turn, "lines": lines}
    capped_log = (state.whisper_log + [entry])[-WHISPER_LOG_LIMIT:]
    return state.model_copy(update={"whisper_log": capped_log})
