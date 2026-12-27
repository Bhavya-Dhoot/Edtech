"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { getCity } from "@/lib/api";
import type { City, Line, RoomState, Step, Turn } from "@/lib/types";
import type { Connection } from "@/lib/useRoom";

export function useCity() {
  const [city, setCity] = useState<City | null>(null);
  const [error, setError] = useState("");
  const [again, setAgain] = useState(0);
  useEffect(() => { let on = true; setError(""); getCity().then((c) => on && setCity(c), (e) => on && setError(e.message)); return () => { on = false; }; }, [again]);
  return { city, error, retry: () => setAgain((n) => n + 1) };
}

export function Logo({ className = "" }: { className?: string }) {
  return <Link href="/" className={`street-sign whitespace-nowrap ${className}`}>Lost in Saigon</Link>;
}

export function Notice({ children, tone = "info" }: { children: React.ReactNode; tone?: "info" | "bad" }) {
  if (!children) return null;
  return <p role="status" className={`rounded-lg border-2 border-ink px-3 py-2 text-sm font-medium ${tone === "bad" ? "bg-[#FBE0DA]" : "bg-[#FBE7B8]"}`}>{children}</p>;
}

export function RoomProblem({ connection, role }: { connection: Connection; role: string }) {
  const text = connection === "gone" ? ["This game has ended", "The room is closed, or the code is not right."]
    : connection === "refused" ? ["This page is for the teacher", `Open ${role} from the browser that created the room.`]
    : ["Connecting…", "Finding Ben in the traffic."];
  return (
    <main className="grid min-h-dvh place-items-center p-6 text-center">
      <div className="panel max-w-md space-y-4 p-8 shadow-print">
        <h1 className="text-2xl font-bold">{text[0]}</h1><p>{text[1]}</p>
        {connection !== "connecting" && connection !== "retrying" && <Link href="/" className="btn-main">Go to the start page</Link>}
      </div>
    </main>
  );
}

export function TeamTag({ team }: { team: "A" | "B" }) {
  return <span className={`inline-block rounded border-2 border-ink px-2 text-sm font-bold text-white ${team === "A" ? "bg-[#26695C]" : "bg-[#B4531F]"}`}>Team {team}</span>;
}

/** What Ben understood, in the student's words and in game steps. */
export function heardLabel(turn: Turn) {
  const outcome: Record<string, string> = {
    moved: "Ben walks", turned: "Ben turns", partial: turn.closed ? "Road closed" : "Dead end", blocked: turn.closed ? "Road closed" : "Bump!",
    not_ahead: "Ben can't see it", unclear: "Ben didn't catch that", needs_directions: "How do I get there?", arrived: "Arrived!",
    off_topic: "Back to the task", local: "Thanks!", captain: "Captain found", not_captain: "Waiting for the captain",
  };
  return outcome[turn.status] ?? turn.status;
}
export const stepWords = (s: Step) =>
  s.op === "turn" ? (s.dir === "around" ? "turn around" : `turn ${s.dir}`) : s.op === "go" ? `go ${s.blocks} block${s.blocks === 1 ? "" : "s"}` : `go until ${s.landmark}`;

export function Captions({ move, line, size }: { move: Turn | null; line: Line | null; size: string }) {
  return (
    <div className="space-y-3" aria-live="polite" style={{ fontSize: size, lineHeight: 1.3 }}>
      {move?.transcript && (
        <div className="rounded-xl border-2 border-dashed border-ink/50 px-4 py-2">
          <span className="mr-2 text-[.6em] font-bold uppercase tracking-wide text-ink/75">{move.speaker} said</span>
          <span className="font-medium [overflow-wrap:anywhere]">“{move.transcript}”</span>
          <span className="ml-2 inline-block rounded bg-ink px-2 align-middle text-[.55em] font-semibold text-paper">{heardLabel(move)}{move.points ? ` +${move.points}` : ""}</span>
        </div>
      )}
      <div className="panel relative bg-white px-4 py-3">
        <span className="mr-2 text-[.6em] font-bold uppercase tracking-wide text-[#B4531F]">Ben</span>
        <span className="font-semibold">{line?.text ?? "…"}</span>
      </div>
    </div>
  );
}

export function TaskCard({ state, size }: { state: RoomState; size: string }) {
  const local = state.task.type === "local";
  return (
    <div className="panel p-4" style={{ fontSize: size, lineHeight: 1.25 }}>
      <p className="text-[.6em] font-bold uppercase tracking-wide text-ink/75">
        {state.phase === "done" ? "Mission complete" : local ? `Help Ben at ${state.task.landmark}` : "Ben needs to find"}
      </p>
      <p className="font-bold">{state.phase === "done" ? "Ben is not lost anymore!" : local ? state.task.text : state.task.landmark}</p>
      {state.task.starter && state.phase !== "done" && (
        <p className="mt-2 rounded-lg bg-[#FBE7B8] px-3 py-1 text-[.8em]"><span className="font-bold">Try:</span> {state.task.starter}</p>
      )}
    </div>
  );
}
