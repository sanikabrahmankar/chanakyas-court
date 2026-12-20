import type { DecreeResponse, GameState } from "./types";

const API_BASE = (import.meta.env.VITE_API_BASE_URL || "http://127.0.0.1:8000").replace(/\/+$/, "");

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: {
      "Content-Type": "application/json",
    },
    ...options,
  });

  if (!res.ok) {
    let detail = `Request failed (${res.status})`;
    try {
      const data = (await res.json()) as {
        detail?: string | Array<{ msg?: string }>;
      };
      if (typeof data?.detail === "string" && data.detail) {
        detail = data.detail;
      } else if (Array.isArray(data?.detail) && data.detail.length > 0) {
        detail = data.detail
          .map((item) => item.msg || JSON.stringify(item))
          .join("; ");
      }
    } catch {
      // ignore non-JSON error body
    }
    throw new Error(detail);
  }

  return (await res.json()) as T;
}

export function startGame(realmSeed?: string): Promise<GameState> {
  const trimmed = realmSeed?.trim();
  const query = trimmed ? `?realm_seed=${encodeURIComponent(trimmed)}` : "";
  return request<GameState>(`/api/game/start${query}`, {
    method: "POST",
  });
}

export function submitDecree(state: GameState, decree: string): Promise<DecreeResponse> {
  const trimmed = decree.trim();
  if (!trimmed) {
    return Promise.reject(new Error("Royal decree cannot be empty."));
  }
  return request<DecreeResponse>("/api/game/decree", {
    method: "POST",
    body: JSON.stringify({
      state,
      player_decree: trimmed,
    }),
  });
}

export function fetchWhisper(state: GameState): Promise<GameState> {
  return request<GameState>("/api/game/whisper", {
    method: "POST",
    body: JSON.stringify(state),
  });
}
