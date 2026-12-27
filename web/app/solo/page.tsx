"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Captions, Logo, Notice, RoomProblem, TaskCard, useCity } from "@/components/Bits";
import { CityMap } from "@/components/CityMap";
import { TalkButton } from "@/components/TalkButton";
import { TypeBox } from "@/components/TypeBox";
import { act, createRoom, local } from "@/lib/api";
import { hush, readAloud, sounds, unlockSound } from "@/lib/sound";
import { useRoom } from "@/lib/useRoom";
import { useVoice } from "@/lib/useVoice";

export default function Solo() {
  const { city, error: cityError, retry } = useCity();
  const [room, setRoom] = useState<{ code: string; secret: string } | null>(null);
  const [error, setError] = useState("");
  const making = useRef(false);

  const begin = useCallback(async () => {
    if (making.current) return;
    making.current = true; setError("");
    try {
      const r = await createRoom("solo");
      local(`secret:${r.code}`, r.secret);
      setRoom(r);
    } catch (e) { setError((e as Error).message); }
    making.current = false;
  }, []);
  useEffect(() => { void begin(); }, [begin]);

  if (error || cityError) return (
    <main className="grid min-h-dvh place-items-center p-6"><div className="panel max-w-md space-y-4 p-8 text-center shadow-print">
      <h1 className="text-2xl font-bold">Ben is stuck at the airport</h1><p>{error || cityError}</p>
      <button className="btn-main" onClick={() => { retry(); void begin(); }}>Try again</button></div></main>
  );
  if (!room || !city) return <RoomProblem connection="connecting" role="" />;
  return <Game key={room.code} room={room} city={city} again={() => { setRoom(null); void begin(); }} />;
}

function Game({ room, city, again }: { room: { code: string; secret: string }; city: NonNullable<ReturnType<typeof useCity>["city"]>; again: () => void }) {
  const { state, connection, send } = useRoom(room.code, "solo", room.secret);
  const voice = useVoice(room.code, { speak: true, listen: true }, () => ({ secret: room.secret }));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  const live = state?.agent.status === "live", voiceOn = voice.status === "on";

  useEffect(() => { if (voiceOn && connection === "open") send("mic.ready"); }, [voiceOn, connection, send]);

  // Ben's stand-in voice for typed play.
  const said = useRef(0);
  useEffect(() => {
    const line = state?.lastLine;
    if (!line || line.id === said.current) return;
    said.current = line.id;
    if (line.voiced === "browser" && state?.mic.state !== "listening") readAloud(line.text);
  }, [state?.lastLine, state?.mic.state]);
  useEffect(() => () => hush(), []);

  useEffect(() => setSecondsLeft(state?.voice.secondsLeft ?? null), [state?.voice.secondsLeft, state?.agent.status]);
  useEffect(() => {
    if (!live) return;
    const t = setInterval(() => setSecondsLeft((s) => (s ? s - 1 : s)), 1000);
    return () => clearInterval(t);
  }, [live]);

  if (!state) return <RoomProblem connection={connection} role="solo" />;
  if (connection === "gone") return <RoomProblem connection="gone" role="solo" />;

  const say = async (text: string) => {
    unlockSound(); setBusy(true); setError("");
    try { await act(room.code, "text-turn", { text }, { secret: room.secret }); return true; } catch (e) { setError((e as Error).message); return false; } finally { setBusy(false); }
  };
  const press = () => { hush(); voice.channel.current?.duck(true); void voice.channel.current?.startTalking(); send("mic.press"); };
  const release = () => { voice.channel.current?.stopTalking(); voice.channel.current?.duck(false); send("mic.release"); };
  const done = state.phase === "done";
  const canTalk = voiceOn && state.agent.status !== "failed" && state.voice.available;
  const status = state.agent.status === "starting" ? "Ben is waking up…"
    : { idle: "Hold the button or the space bar, then speak", listening: "Listening…", thinking: "Ben is thinking…", speaking: "Ben is talking. Hold to interrupt" }[state.mic.state];

  return (
    <main className="mx-auto grid max-w-[1500px] gap-4 p-3 sm:p-5 lg:h-dvh lg:grid-cols-[minmax(0,1.25fr)_minmax(360px,1fr)]">
      <div className="panel flex min-h-0 items-center justify-center overflow-hidden shadow-print">
        <CityMap city={city} ben={state.ben} goal={done ? null : state.task.goal} stops={state.mission.stops} stopIndex={state.stopIndex} blocked={state.mission.blocked}
          start={state.mission.start} move={state.lastMove} celebrating={done} className="block max-h-[56dvh] w-full lg:max-h-full" />
      </div>
      <div className="flex min-h-0 flex-col gap-3 lg:overflow-y-auto lg:pr-1">
        <header className="flex items-center justify-between gap-3"><Logo />
          {state.voice.available && secondsLeft !== null && voiceOn && <span className="rounded border-2 border-ink bg-card px-2 py-1 text-sm font-bold tabular-nums" aria-label="Voice time left">{Math.floor(secondsLeft / 60)}:{String(secondsLeft % 60).padStart(2, "0")} voice</span>}
        </header>
        <TaskCard state={state} size="22px" />
        <Captions move={state.lastMove} line={state.lastLine} size="19px" />
        {connection === "retrying" && <Notice>Reconnecting…</Notice>}
        <Notice tone="bad">{error || voice.problem}</Notice>
        {voiceOn && <Notice>{state.notice || (state.agent.status === "failed" ? `${state.agent.reason} Keep playing by typing!` : "")}</Notice>}
        {done ? (
          <div className="panel space-y-3 p-4">
            <p className="text-lg font-bold">You scored {state.scores.A} points. Ben owes you a coffee.</p>
            <div className="flex flex-wrap gap-2"><button className="btn-main" onClick={() => { voice.leave(); again(); }}>Play again</button><Link className="btn" href="/teacher">Run a class</Link><Link className="btn" href={`/debug/${room.code}`} prefetch={false} target="_blank">See how it worked</Link></div>
          </div>
        ) : (
          <div className="panel space-y-3 p-4">
            {canTalk ? (
              <div className="flex items-center gap-4"><TalkButton state={state.mic.state} disabled={state.agent.status === "starting"} onPress={press} onRelease={release} /><p className="font-semibold" role="status">{status}</p></div>
            ) : state.voice.available && voice.status !== "on" ? (
              <div className="space-y-2">
                <button className="btn-go w-full py-3 text-lg" disabled={voice.status === "joining"} onClick={() => { unlockSound(); sounds.motorbike(); void voice.join(); }}>{voice.status === "joining" ? "Connecting…" : "Turn on my microphone"}</button>
                <p className="text-sm">Headphones work best. Your speech is processed live and never recorded.</p>
              </div>
            ) : !state.voice.available ? <p className="text-sm font-medium">Voice is off right now, so type to Ben. It is the same game.</p> : null}
            <TypeBox onSend={say} busy={busy} placeholder={state.task.type === "local" ? "Type your advice for Ben" : "Turn left and go two blocks"} />
          </div>
        )}
        <footer className="mt-auto flex flex-wrap justify-between gap-2 text-sm"><Link className="py-2 underline underline-offset-4" href={`/debug/${room.code}`} prefetch={false} target="_blank">Live engine log</Link><Link className="py-2 underline underline-offset-4" href="/credits">Credits and privacy</Link></footer>
      </div>
    </main>
  );
}
