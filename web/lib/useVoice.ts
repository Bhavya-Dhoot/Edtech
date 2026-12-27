"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { getToken } from "./api";
import { VoiceChannel, micProblem } from "./voice";

export type VoiceStatus = "off" | "joining" | "on" | "failed";

export function useVoice(code: string | null, role: { speak: boolean; listen: boolean }, keys: () => { secret?: string | null; micKey?: string | null }) {
  const [status, setStatus] = useState<VoiceStatus>("off");
  const [problem, setProblem] = useState("");
  const channel = useRef<VoiceChannel | null>(null);
  const { speak, listen } = role;
  const readKeys = useRef(keys);
  readKeys.current = keys;

  const join = useCallback(async () => {
    if (!code || channel.current) return false;
    const c = (channel.current = new VoiceChannel(() => getToken(code, speak ? "mic" : "projector", readKeys.current()), { speak, listen }));
    setStatus("joining"); setProblem("");
    try {
      await c.join();
      setStatus("on");
      return true;
    } catch (error) {
      console.warn("Voice did not start", error);
      channel.current = null;
      setProblem(speak ? micProblem(error) : "Ben's voice did not connect. Captions still work.");
      setStatus("failed");
      return false;
    }
  }, [code, speak, listen]);

  const leave = useCallback(() => { void channel.current?.leave(); channel.current = null; setStatus("off"); }, []);
  useEffect(() => () => { void channel.current?.leave(); channel.current = null; }, []);
  return { status, problem, join, leave, channel };
}

/** Keeps a phone or projector awake where the browser allows it. */
export function useWakeLock(active: boolean) {
  useEffect(() => {
    if (!active || !("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | null = null, stopped = false;
    const ask = () => document.visibilityState === "visible" && navigator.wakeLock.request("screen").then((l) => { if (stopped) void l.release(); else lock = l; }).catch(() => {});
    ask();
    document.addEventListener("visibilitychange", ask);
    return () => { stopped = true; document.removeEventListener("visibilitychange", ask); void lock?.release(); };
  }, [active]);
}
