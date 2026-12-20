import os
import random
import secrets
from pathlib import Path
from dotenv import load_dotenv
from fastapi import Body, FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

load_dotenv(dotenv_path=Path(__file__).resolve().parent / ".env", override=True)
load_dotenv(override=True)

from agents import (
    DEFAULT_MAX_TURNS,
    WHISPER_LOG_LIMIT,
    _get_int_env,
    run_arbiter,
    run_ministers_parallel,
    run_whisper,
)
from schemas import (
    ArbiterResponse,
    GameState,
    MinisterState,
    MinisterTurnResponse,
    RealmFaction,
    RoutingTelemetry,
    Saptanga,
)


class StartGameRequest(BaseModel):
    realm_seed: str | None = None
    seed: str | None = None


class DecreeRequest(BaseModel):
    state: GameState
    player_decree: str
    max_turns: int | None = None


class DecreeResponse(BaseModel):
    state: GameState
    arbiter: ArbiterResponse
    ministers: dict[str, MinisterTurnResponse]
    routing: RoutingTelemetry | None = None


_SEED_PREFIXES = ("MAGADHA", "MAURYA", "PATALI", "AVANTI", "TAKSHA", "KALINGA")

_BORDER_PROVINCES = [
    ("gandhara_marches", "Gandhara Marches", "Northern mountain passes report cavalry raids and tax evasion."),
    ("kalinga_frontier", "Kalinga Frontier", "Coastal garrisons face defiant tributary lords along the eastern march."),
    ("avanti_corridor", "Avanti Corridor", "Western trade roads endure armed banditry and rival satrap probes."),
    ("vanga_riverlands", "Vanga Riverlands", "Delta forts struggle against riverine smugglers and flooded supply routes."),
    ("koshala_uplands", "Koshala Uplands", "Restless highland barons delay levy quotas and fortify hill citadels."),
]

_MERCHANT_GUILDS = [
    ("pataliputra_grain_shreni", "Pataliputra Grain Shreni", "Capital grain syndicates hold storehouses hostage for tariff relief."),
    ("uttarapatha_caravan_league", "Uttarapatha Caravan League", "Long-haul traders threaten to reroute silver caravans past royal tolls."),
    ("tamralipti_river_merchants", "Tamralipti River Merchants", "Port merchants lobby fiercely against emergency customs audits."),
    ("ujjayini_silver_guild", "Ujjayini Silver Guild", "Bullion lenders tighten credit to the royal mint during harvest strain."),
]

_SECONDARY_FACTIONS = [
    ("kashi_temple_conclave", "Kashi Temple Conclave", "janapada", "Temple patrons guard tax-exempt endowments and public dharma rites."),
    ("takshashila_jurists", "Takshashila Jurist Circle", "amatya", "Administrative scholars scrutinize ministerial appointments and edicts."),
    ("champa_river_syndicate", "Champa River Syndicate", "gudhapurusha", "Covert boatmen broker whispers, ciphers, and black-market grain."),
    ("magadha_artisan_shreni", "Magadha Artisan Shreni", "janapada", "Urban weavers and smiths agitate over food prices and municipal levies."),
    ("saurashtra_sea_traders", "Saurashtra Sea Traders", "kosa", "Maritime syndicates offer bullion loans in exchange for monopoly charters."),
    ("vindhya_atavika_chiefs", "Vindhya Forest Chiefs", "danda", "Forest auxiliaries control southern timber routes and mercenary levies."),
]


def _clamp_stat(value: int, low: int, high: int) -> int:
    return max(low, min(high, value))


def _disposition_for_pressure(pressure: int) -> str:
    if pressure >= 72:
        return "volatile"
    if pressure >= 56:
        return "restless"
    return "wary"


def _build_seeded_realm(seed: str | None = None) -> GameState:
    cleaned_seed = (seed or "").strip().upper()[:24]
    if not cleaned_seed:
        prefix = secrets.choice(_SEED_PREFIXES)
        cleaned_seed = f"{prefix}-{secrets.randbelow(9000) + 1000}"

    rng = random.Random(cleaned_seed)

    border_id, border_name, border_brief = rng.choice(_BORDER_PROVINCES)
    guild_id, guild_name, guild_brief = rng.choice(_MERCHANT_GUILDS)
    sec_choices = rng.sample(_SECONDARY_FACTIONS, 2)

    border_pressure = rng.randint(46, 82)
    guild_pressure = rng.randint(48, 84)
    sec1_pressure = rng.randint(40, 76)
    sec2_pressure = rng.randint(40, 76)

    active_factions = [
        RealmFaction(
            id=border_id,
            name=border_name,
            category="border",
            pressure=border_pressure,
            pillar="danda",
            disposition=_disposition_for_pressure(border_pressure),
            brief=border_brief,
        ),
        RealmFaction(
            id=guild_id,
            name=guild_name,
            category="guild",
            pressure=guild_pressure,
            pillar="kosa",
            disposition=_disposition_for_pressure(guild_pressure),
            brief=guild_brief,
        ),
        RealmFaction(
            id=sec_choices[0][0],
            name=sec_choices[0][1],
            category="secondary",
            pressure=sec1_pressure,
            pillar=sec_choices[0][2],
            disposition=_disposition_for_pressure(sec1_pressure),
            brief=sec_choices[0][3],
        ),
        RealmFaction(
            id=sec_choices[1][0],
            name=sec_choices[1][1],
            category="secondary",
            pressure=sec2_pressure,
            pillar=sec_choices[1][2],
            disposition=_disposition_for_pressure(sec2_pressure),
            brief=sec_choices[1][3],
        ),
    ]

    base_saptanga = {
        "kosa": 60,
        "danda": 65,
        "janapada": 55,
        "amatya": 60,
        "gudhapurusha": 65,
    }
    modifiers = {
        "kosa": (60 - guild_pressure) // 4 + rng.randint(-4, 4),
        "danda": (60 - border_pressure) // 4 + rng.randint(-4, 4),
        "janapada": rng.randint(-6, 6),
        "amatya": rng.randint(-5, 6),
        "gudhapurusha": rng.randint(-5, 6),
    }
    for sec in active_factions[2:]:
        modifiers[sec.pillar] += (55 - sec.pressure) // 6

    saptanga = Saptanga(
        kosa=_clamp_stat(base_saptanga["kosa"] + modifiers["kosa"], 44, 78),
        danda=_clamp_stat(base_saptanga["danda"] + modifiers["danda"], 46, 78),
        janapada=_clamp_stat(base_saptanga["janapada"] + modifiers["janapada"], 42, 74),
        amatya=_clamp_stat(base_saptanga["amatya"] + modifiers["amatya"], 45, 76),
        gudhapurusha=_clamp_stat(base_saptanga["gudhapurusha"] + modifiers["gudhapurusha"], 46, 78),
    )

    sec1_name = active_factions[2].name
    sec2_name = active_factions[3].name

    opening_crises = [
        (
            f"Monsoon Grain Shortage & {guild_name} Hoarding",
            (
                f"Delayed monsoon rains cut the harvest by a third. The {guild_name} is hoarding grain "
                f"while unrest simmers along the {border_name} and the {sec1_name} demands royal clarity."
            ),
        ),
        (
            f"Tariff Deadlock & {border_name} Supply Raid",
            (
                f"Raiders along the {border_name} ambushed a royal silver convoy. Now the {guild_name} "
                f"refuses war-loan disbursements unless exemptions are granted over objections from the {sec1_name}."
            ),
        ),
        (
            f"Silver Mint Strain & {sec1_name} Petition",
            (
                f"Coin shortages rattle capital markets as the {guild_name} restricts credit. "
                f"Both the {sec1_name} and {sec2_name} press conflicting demands while {border_name} garrisons await pay."
            ),
        ),
        (
            f"Smuggled Grain Barges & {border_name} Alert",
            (
                f"Spy intercepts reveal illicit stockpiles linked to the {guild_name} and {sec2_name}, "
                f"just as scouts warn of escalating mobilization across the {border_name}."
            ),
        ),
        (
            f"Emergency War Levy & {sec2_name} Ultimatum",
            (
                f"To fortify the {border_name}, the treasury needs immediate bullion. "
                f"The {guild_name} threatens a market strike while the {sec2_name} warns of citywide dissent."
            ),
        ),
    ]
    crisis_title, crisis_description = rng.choice(opening_crises)

    def _shift_trust(base_map: dict[str, int]) -> dict[str, int]:
        return {k: _clamp_stat(v + rng.randint(-5, 5), 20, 80) for k, v in base_map.items()}

    ministers = [
        MinisterState(
            id="samahartr",
            name="Kautilya's Samahartr",
            role="Samahartr (Collector-General)",
            loyalty=_clamp_stat(65 + rng.randint(-4, 4), 45, 80),
            secret_goal="Protect merchant guild tax revenues and expand royal treasury reserves.",
            memory_summary=f"Monitoring {guild_name} leverage ({guild_pressure}% pressure) and treasury reserves.",
            trust_map=_shift_trust({"senapati": 45, "purohita": 55, "gudhapurusha": 40}),
        ),
        MinisterState(
            id="senapati",
            name="Vajra",
            role="Senapati (Commander-in-Chief)",
            loyalty=_clamp_stat(70 + rng.randint(-4, 4), 50, 82),
            secret_goal="Secure emergency grain rations for the standing army and crush dissent.",
            memory_summary=f"Tracking {border_name} tension ({border_pressure}%) and ready to deploy garrisons.",
            trust_map=_shift_trust({"samahartr": 40, "purohita": 50, "gudhapurusha": 60}),
        ),
        MinisterState(
            id="purohita",
            name="Acharya Devadatta",
            role="Purohita (Royal Priest & Counselor)",
            loyalty=_clamp_stat(60 + rng.randint(-4, 4), 45, 78),
            secret_goal="Preserve dharma and public legitimacy without alienating temple patrons.",
            memory_summary=f"Urges measured legitimacy as {sec1_name} watches the throne's opening decree.",
            trust_map=_shift_trust({"samahartr": 55, "senapati": 45, "gudhapurusha": 35}),
        ),
        MinisterState(
            id="gudhapurusha",
            name="Chhaya",
            role="Gudhapurusha Head (Spymaster)",
            loyalty=_clamp_stat(55 + rng.randint(-4, 4), 42, 75),
            secret_goal="Leverage intelligence on guild-minister collusion for covert influence.",
            memory_summary=f"Has informants embedded inside {guild_name} and {sec2_name}.",
            trust_map=_shift_trust({"samahartr": 30, "senapati": 55, "purohita": 40}),
        ),
    ]

    realm_summary = (
        f"{border_name} border tension ({border_pressure}%, {active_factions[0].disposition}) & "
        f"{guild_name} pressure ({guild_pressure}%); secondary powers: {sec1_name} & {sec2_name}."
    )

    return GameState(
        turn=1,
        max_turns=_get_int_env("MAX_TURNS", DEFAULT_MAX_TURNS),
        status="active",
        saptanga=saptanga,
        ministers=ministers,
        active_crisis={
            "id": "crisis_1",
            "title": crisis_title,
            "description": crisis_description,
        },
        whisper_log=[],
        last_arbiter=None,
        turn_history=[],
        verdict=None,
        realm_seed=cleaned_seed,
        active_factions=active_factions,
        realm_summary=realm_summary,
        danda_count=0,
        kosa_count=0,
        janapada_count=0,
        bheda_count=0,
        dominant_doctrine="Unformed",
        recent_decree_themes=[],
        last_routing=None,
    )


def _build_cors_origins() -> list[str]:
    origins = [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ]
    raw_origins = os.getenv("CORS_ORIGINS", "")
    for origin in raw_origins.split(","):
        cleaned = origin.strip().rstrip("/")
        if cleaned and cleaned not in origins:
            origins.append(cleaned)
    return origins


app = FastAPI(title="Chanakya's Court API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=_build_cors_origins(),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/")
def root():
    return {"service": "Chanakya's Court API", "status": "ok", "docs": "/docs"}


@app.get("/health")
def health():
    return {"status": "ok"}


@app.post("/api/game/start", response_model=GameState)
def start_game(
    realm_seed: str | None = None,
    seed: str | None = None,
    req: StartGameRequest | None = Body(default=None),
):
    chosen_seed = (
        realm_seed
        or (req.realm_seed if req else None)
        or seed
        or (req.seed if req else None)
    )
    return _build_seeded_realm(seed=chosen_seed)


def _map_runtime_error_status(exc: Exception) -> int:
    msg = str(exc).upper()
    if "429" in msg or "RESOURCE_EXHAUSTED" in msg:
        return 429
    if "402" in msg or "BILLING" in msg or "PAYMENT_REQUIRED" in msg:
        return 402
    return 500


@app.post("/api/game/decree", response_model=DecreeResponse)
async def apply_decree(req: DecreeRequest):
    if not req.player_decree.strip():
        raise HTTPException(status_code=400, detail="player_decree cannot be empty")
    if req.state.status != "active" or req.state.verdict is not None:
        raise HTTPException(
            status_code=400,
            detail="Court session has concluded. Start a New Court to play again.",
        )
    try:
        updated_state, arbiter_result, _ = await run_arbiter(
            req.state, req.player_decree, max_turns=req.max_turns
        )
        final_state, minister_responses, routing_meta = await run_ministers_parallel(
            updated_state, req.player_decree, arbiter_result
        )
        return DecreeResponse(
            state=final_state,
            arbiter=arbiter_result,
            ministers=minister_responses,
            routing=routing_meta,
        )
    except RuntimeError as exc:
        raise HTTPException(status_code=_map_runtime_error_status(exc), detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"{type(exc).__name__}: {exc}") from exc


@app.post("/api/game/whisper", response_model=GameState)
async def generate_whisper(state: GameState):
    if state.status != "active" or state.verdict is not None:
        return state.model_copy(update={"whisper_log": state.whisper_log[-WHISPER_LOG_LIMIT:]})
    try:
        return await run_whisper(state)
    except RuntimeError as exc:
        raise HTTPException(status_code=_map_runtime_error_status(exc), detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"{type(exc).__name__}: {exc}") from exc
