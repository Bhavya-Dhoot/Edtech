"use client";
import { useEffect, useState } from "react";
import { Logo, RoomProblem, stepWords } from "@/components/Bits";
import { codeFromPath, local } from "@/lib/api";
import { useRoom } from "@/lib/useRoom";

const BY: Record<string, string> = { rules: "rules", claude: "Claude", offline: "rules (Claude off)" };
const ms = (n: number | null) => (n === null ? "–" : n < 10 ? `${n} ms` : `${Math.round(n)} ms`);

export default function Debug() {
  const [code, setCode] = useState<string | null>(null);
  const [secret, setSecret] = useState<string | null>(null);
  useEffect(() => { const c = codeFromPath(); setSecret(local(`secret:${c}`)); setCode(c); }, []);
  const { state, log, connection } = useRoom(code, "debug", secret);
  if (!state || connection === "gone") return <RoomProblem connection={connection} role="the engine log" />;
  return (
    <main className="mx-auto max-w-6xl space-y-4 p-4">
      <header className="flex flex-wrap items-center justify-between gap-3"><Logo /><p className="font-bold">Live engine log, room {state.code}</p></header>
      <p className="max-w-3xl">Speech becomes steps, the engine decides, then Ben talks. <b>The language model never moves Ben.</b> It only reads unclear sentences and writes his jokes.</p>
      <p className="text-sm font-medium">Agent: {state.agent.status}{state.agent.reason && ` (${state.agent.reason})`} · Ben: {state.ben.node} facing {state.ben.heading} · Phase: {state.phase}</p>
      {!log.length && <div className="panel p-6 text-center font-semibold">Say or type something in the game. Each turn appears here.</div>}
      <ol className="space-y-3">{[...log].reverse().map((e) => (
        <li key={e.at} className="panel overflow-hidden">
          <div className="grid divide-y-2 divide-ink/15 text-sm md:grid-cols-4 md:divide-x-2 md:divide-y-0">
            <Cell title={`1. ${e.speaker} ${e.source === "voice" ? "said" : "typed"}`}><p className="text-base font-semibold [overflow-wrap:anywhere]">“{e.transcript}”</p></Cell>
            <Cell title={`2. Parsed by ${BY[e.parsedBy] ?? e.parsedBy}`}><p className="font-semibold">{e.intent}</p>{e.steps.map((s, i) => <code key={i} className="mr-1 inline-block rounded bg-ink px-1.5 text-paper">{stepWords(s)}</code>)}</Cell>
            <Cell title="3. Engine result"><p className="font-semibold">{e.status}</p><p className="font-mono text-xs">{e.path.join(" › ")} · {e.heading}</p></Cell>
            <Cell title={`4. Ben (${e.lineBy === "claude" ? "Claude" : "written line"})`}><p>{e.line}</p></Cell>
          </div>
          <p className="flex flex-wrap gap-x-5 border-t-2 border-ink/15 bg-sand/60 px-3 py-1.5 text-xs font-medium tabular-nums">
            <span>Release to server: {ms(e.ms.speechToServer)}</span><span>Parse: {ms(e.ms.parse)}</span><span>Engine: {ms(e.ms.engine)}</span><span>Ben moves: {ms(e.ms.benMoves)}</span><span>First words: {ms(e.ms.firstWords)}</span><span className="ml-auto">{new Date(e.at * 1000).toLocaleTimeString()}</span>
          </p>
        </li>))}</ol>
    </main>
  );
}
function Cell({ title, children }: { title: string; children: React.ReactNode }) {
  return <div className="space-y-1 p-3"><p className="text-xs font-bold uppercase tracking-wide text-ink/75">{title}</p>{children}</div>;
}
