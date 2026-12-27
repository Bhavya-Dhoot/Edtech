"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { MicState } from "@/lib/types";

const MAX_HOLD_MS = 20000;
const WORDS: Record<MicState, string> = { idle: "Hold to talk", listening: "Listening…", thinking: "Ben is thinking…", speaking: "Hold to interrupt Ben" };

/** Hold with a finger, the mouse or the space bar. */
export function TalkButton({ state, disabled, onPress, onRelease, label, big }: {
  state: MicState; disabled?: boolean; onPress: () => void; onRelease: () => void; label?: string; big?: boolean;
}) {
  const held = useRef(false);
  const [down, setDown] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const act = useRef({ onPress, onRelease });
  act.current = { onPress, onRelease };

  const release = useCallback(() => {
    if (!held.current) return;
    held.current = false; setDown(false); clearTimeout(timer.current);
    act.current.onRelease();
  }, []);
  const press = useCallback(() => {
    if (held.current || disabled) return;
    held.current = true; setDown(true);
    timer.current = setTimeout(release, MAX_HOLD_MS);
    navigator.vibrate?.(20);
    act.current.onPress();
  }, [disabled, release]);

  useEffect(() => {
    const free = (e: KeyboardEvent) => e.code === "Space" && !(e.target as HTMLElement)?.closest?.("input,textarea,select,a,button:not([data-talk])");
    const keydown = (e: KeyboardEvent) => { if (free(e)) { e.preventDefault(); if (!e.repeat) press(); } };
    const keyup = (e: KeyboardEvent) => { if (e.code === "Space" && held.current) { e.preventDefault(); release(); } };
    window.addEventListener("keydown", keydown); window.addEventListener("keyup", keyup); window.addEventListener("blur", release);
    document.addEventListener("visibilitychange", release);
    return () => {
      window.removeEventListener("keydown", keydown); window.removeEventListener("keyup", keyup); window.removeEventListener("blur", release);
      document.removeEventListener("visibilitychange", release);
    };
  }, [press, release]);
  useEffect(() => release, [release]);

  const shown = down ? "listening" : state;
  return (
    <button type="button" data-talk disabled={disabled} aria-pressed={down}
      onPointerDown={(e) => { if (e.button) return; e.currentTarget.setPointerCapture(e.pointerId); press(); }}
      onPointerUp={release} onPointerCancel={release} onLostPointerCapture={release} onContextMenu={(e) => e.preventDefault()}
      style={{ touchAction: "none", WebkitUserSelect: "none", userSelect: "none", WebkitTouchCallout: "none" }}
      className={`relative grid shrink-0 place-items-center rounded-full border-4 border-ink text-white transition disabled:opacity-45 ${big ? "h-[min(62vw,40vh)] w-[min(62vw,40vh)]" : "h-24 w-24"} ${down ? "translate-x-1 translate-y-1 bg-[#C22F25]" : "bg-[#26695C] shadow-print"}`}>
      <span className="pointer-events-none grid place-items-center gap-2 px-3 text-center">
        <MicIcon className={big ? "h-16 w-16" : "h-9 w-9"} />
        <span className={big ? "text-xl font-bold leading-tight" : "sr-only"}>{(shown === "idle" && label) || WORDS[shown]}</span>
      </span>
    </button>
  );
}

export function MicIcon({ className }: { className?: string }) {
  return <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden><rect x="8.5" y="2.5" width="7" height="12" rx="3.5" fill="currentColor" /><path d="M5 11.5a7 7 0 0 0 14 0M12 18.5V22M8.5 22h7" /></svg>;
}
export function LockIcon({ open, className }: { open?: boolean; className?: string }) {
  return <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinejoin="round" aria-hidden><path d={open ? "M7 11V7a5 5 0 0 1 9.5-2" : "M7 11V7a5 5 0 0 1 10 0v4"} /><rect x="4" y="11" width="16" height="10.5" rx="2" fill="currentColor" /></svg>;
}
