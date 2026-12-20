# Chanakya's Court
A full-stack multi-agent AI strategy game inspired by Kautilya's *Arthashastra*. Play as the ruler balancing the five **Saptanga** pillars of state (**Kosa**, **Danda**, **Janapada**, **Amatya**, and **Gudhapurusha**) while managing ministers whose loyalty, dissent risk, and hidden thoughts shift with every decree.

## Live Deployment
- **Frontend (Vercel):** https://chanakyas-court.vercel.app
- **Backend API (Google Cloud Run, `asia-south1`):** https://chanakyas-court-api-82220156472.asia-south1.run.app
- **Health & Docs:** `/health` and `/docs` on the backend service

## Architecture & Tiered Gemini 4 Routing
- **Frontend:** React, Vite, and TypeScript (`frontend/`), wired to the backend via `VITE_API_BASE_URL` in `frontend/src/api.ts`.
- **Backend:** Python + FastAPI (`backend/`), containerized with Docker for Google Cloud Run.
- **Model Orchestration:**
  - **Arbiter (`ARBITER_MODEL=gemini-4-neon`):** Evaluates decrees, detects classical *Upayas* (*Sama*, *Dana*, *Danda*, *Bheda*), computes Saptanga deltas, and produces rulings and *Subhashita* glosses.
  - **Ministers & Whispers (`MINISTER_MODEL=gemini-4-hydrogen`, `WHISPER_MODEL=gemini-4-hydrogen`):** Runs batched minister reactions (`BATCH_MINISTERS=true`) for lower latency and handles *Gudhapurusha* whispers.
  - **Escalation (`ESCALATION_MODEL=gemini-4-carbon`):** Escalates high-conflict decrees or severe crises, surfaced in the header routing telemetry pill.

## Key Features
- **Three-Column War-Room UI:** Saptanga gauges with per-turn deltas, Active Crisis briefing, collapsible Turn Chronicle, Alliance Map, Whisper & Intelligence Log, and Decree Console.
- **Spymaster vs. Judge Lens:** Toggle between official rulings/Upayas and hidden minister thoughts/divergence.
- **Reproducible Sessions & Export:** Optional realm seeds, one-click **Copy Run Summary** (Markdown), Web Audio cues, and a **Court Verdict** modal.

## Project Structure
```text
chanakyas-court/
├── .gitignore
├── README.md
├── backend/
│   ├── .dockerignore
│   ├── .env.example
│   ├── Dockerfile
│   ├── agents.py
│   ├── main.py
│   ├── requirements.txt
│   └── schemas.py
└── frontend/
    ├── .gitignore
    ├── index.html
    ├── package.json
    ├── package-lock.json
    ├── tsconfig.json
    ├── vite.config.ts
    └── src/
        ├── App.tsx
        ├── api.ts
        ├── index.css
        ├── main.tsx
        ├── types.ts
        ├── components/
        │   ├── AllianceGraph.tsx
        │   └── CourtVerdictModal.tsx
        └── utils/
            ├── risk.ts
            └── sound.ts
