import type { AgoraToken, City } from "./types";

const API = (process.env.NEXT_PUBLIC_API_URL ?? "").replace(/\/$/, "");

export function wsUrl(code: string) {
  const base = API || window.location.origin;
  return `${base.replace(/^http/, "ws")}/ws/${code}`;
}

export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

type Keys = { secret?: string | null; micKey?: string | null };

async function call<T>(path: string, body?: unknown, keys: Keys = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(API + path, {
      method: body === undefined ? "GET" : "POST",
      headers: {
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
        ...(keys.secret ? { "X-Room-Secret": keys.secret } : {}),
        ...(keys.micKey ? { "X-Mic-Key": keys.micKey } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, "Can't reach the game server. Check your connection and try again.");
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, typeof data.detail === "string" ? data.detail : "Something went wrong. Please try again.");
  return data as T;
}

let city: Promise<City> | null = null;
export const getCity = () => (city ??= call<City>("/city").catch((e) => { city = null; throw e; }));
export const createRoom = (mode: "solo" | "class") =>
  call<{ code: string; secret: string }>("/rooms", { mode, clientId: clientId() });
export const act = (code: string, action: string, body: object, keys: Keys) =>
  call<{ ok: true }>(`/rooms/${code}/${action}`, body, keys);
export const getToken = (code: string, role: "mic" | "projector", keys: Keys = {}) =>
  call<AgoraToken>(`/rooms/${code}/token`, { role }, keys);

function stored(store: () => Storage, key: string, value?: string | null) {
  try {
    if (value === undefined) return store().getItem(key);
    if (value === null) store().removeItem(key); else store().setItem(key, value);
  } catch { /* private browsing: the game still works until the tab closes */ }
  return value ?? null;
}
export const local = (key: string, value?: string | null) => stored(() => localStorage, `saigon:${key}`, value);

let memoryId = "";
export function clientId() {
  memoryId ||= local("client") ?? "";
  if (!memoryId) { memoryId = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, "0")).join(""); local("client", memoryId); }
  return memoryId;
}

/** The room code in /projector/ABCD. */
export const codeFromPath = () => (window.location.pathname.split("/")[2] ?? "").toUpperCase();
