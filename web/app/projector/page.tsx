"use client";
import { QRCodeSVG } from "qrcode.react";
import { useEffect, useRef, useState } from "react";
import { Captions, RoomProblem, TaskCard, TeamTag, useCity } from "@/components/Bits";
import { CityMap } from "@/components/CityMap";
import { LockIcon } from "@/components/TalkButton";
import { codeFromPath } from "@/lib/api";
import { hush, readAloud, sounds, unlockSound } from "@/lib/sound";
import type { RoomState } from "@/lib/types";
import { useRoom } from "@/lib/useRoom";
import { useVoice, useWakeLock } from "@/lib/useVoice";

const BIG = "clamp(20px, 1.9vw, 60px)";

export default function Projector() {
  const [code, setCode] = useState<string | null>(null);
  const [origin, setOrigin] = useState("");
  useEffect(() => { setCode(codeFromPath()); setOrigin(window.location.origin); }, []);
  const { city } = useCity();
  const { state, connection } = useRoom(code, "projector");
  const [sound, setSound] = useState(false);
  const voice = useVoice(code, { speak: false, listen: true }, () => ({}));
  useWakeLock(sound);

  const available = state?.voice.available, live = state && state.phase !== "lobby" && state.phase !== "done";
  useEffect(() => { if (sound && available && live && voice.status === "off") void voice.join(); }, [sound, available, live, voice]);

  // Go quiet as soon as a student presses the button, so the phone does not hear Ben.
  const listening = state?.mic.state === "listening" && state.phase !== "rush";
  useEffect(() => { voice.channel.current?.duck(!!listening); if (listening) hush(); }, [listening, voice.channel, voice.status]);

  const said = useRef<number | null>(null);
  useEffect(() => {
    const line = state?.lastLine;
    if (!line || !sound || line.id === said.current) return;
    said.current = line.id;
    if (line.voiced === "browser") readAloud(line.text);
  }, [state?.lastLine, sound]);
  useEffect(() => { if (state?.rush.status === "live" && sound) sounds.motorbike(); }, [state?.rush.status, sound]);

  if (!state || !city || connection === "gone") return <RoomProblem connection={connection} role="the projector" />;
  const join = `${origin}/mic/${state.code}`;
  const done = state.phase === "done", rush = state.phase === "rush";

  return (
    <main className="relative grid min-h-dvh gap-[1vw] p-[1vw] lg:h-dvh lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
      <div className={`panel flex min-h-0 items-center justify-center overflow-hidden ${rush ? "outline outline-[6px] outline-alert" : ""}`}>
        <CityMap city={city} ben={state.ben} goal={done || state.phase === "lobby" ? null : state.task.goal} stops={state.mission.stops} stopIndex={state.stopIndex} blocked={state.mission.blocked}
          start={state.mission.start} move={state.lastMove} celebrating={done} quiet={!sound} className="block h-full max-h-[calc(100dvh-2.4vw)] w-full" />
      </div>
      <div className="flex min-h-0 flex-col gap-[.8vw]">
        <header className="flex items-start justify-between gap-4">
          <div><h1 className="font-extrabold leading-tight" style={{ fontSize: BIG }}>{state.mission.title}</h1><p style={{ fontSize: "clamp(14px,1.05vw,34px)" }}>{state.mission.brief}</p></div>
          {state.phase !== "lobby" && <div className="flex shrink-0 items-center gap-2 text-right"><div><p className="text-sm font-semibold">Phone joins at</p><p className="font-extrabold tracking-[.15em]" style={{ fontSize: BIG }}>{state.code}</p></div><div className="border-2 border-ink bg-white p-1"><QRCodeSVG value={join} size={72} /></div></div>}
        </header>
        {state.phase === "lobby" ? <Lobby join={join} state={state} /> : (
          <>
            {rush && state.rush.status === "live" ? <RushBanner state={state} /> : !done && <Speakers state={state} />}
            <TaskCard state={state} size={BIG} />
            <Captions move={state.lastMove} line={state.lastLine} size={BIG} />
            {connection === "retrying" && <p className="font-semibold">Reconnecting…</p>}
            <Scores state={state} />
          </>
        )}
      </div>
      {state.phase === "paused" && <Overlay><p className="text-[6vw] font-extrabold">Paused</p><p className="text-[2vw]">Ben is eating noodles.</p></Overlay>}
      {rush && state.rush.status !== "live" && <RushBanner state={state} />}
      {!sound && <div className="fixed inset-0 z-20 grid place-items-center bg-ink/55"><button className="btn-main px-10 py-6 text-3xl" onClick={() => { unlockSound(); sounds.horn(); setSound(true); }}>Click to enable sound</button></div>}
    </main>
  );
}

function Lobby({ join, state }: { join: string; state: RoomState }) {
  return (
    <div className="panel flex flex-1 flex-col items-center justify-center gap-4 p-6 text-center">
      <p className="font-bold" style={{ fontSize: BIG }}>Scan with the class phone</p>
      <div className="border-2 border-ink bg-white p-3"><QRCodeSVG value={join} size={260} style={{ width: "min(20vw,38vh)", minWidth: 180, height: "auto" }} /></div>
      <p style={{ fontSize: "clamp(16px,1.2vw,36px)" }}>or open <b>{join.replace(/^https?:\/\//, "")}</b></p>
      <p className="font-extrabold tracking-[.2em]" style={{ fontSize: "clamp(40px,5vw,150px)" }}>{state.code}</p>
      <p className="font-semibold" style={{ fontSize: BIG }}>{state.mic.connected ? "✓ Phone connected" : "Waiting for the phone…"}</p>
    </div>
  );
}

function Speakers({ state }: { state: RoomState }) {
  if (!state.current) return null;
  return (
    <div className="flex items-stretch gap-[.8vw]">
      <div className={`panel flex-1 px-4 py-2 ${state.mic.state === "listening" ? "bg-[#FBE0DA]" : ""}`}>
        <p className="flex items-center gap-2 font-semibold">{state.phase === "rush" ? "Captain" : state.mic.state === "listening" ? "● Speaking now" : "Your turn"} <TeamTag team={state.current.team} /></p>
        <p className="font-extrabold leading-tight [overflow-wrap:anywhere]" style={{ fontSize: "clamp(32px,3.6vw,120px)" }}>{state.current.nickname}</p>
      </div>
      {state.next && state.phase !== "rush" && <div className="panel max-w-[36%] px-4 py-2"><p className="font-semibold">Next</p><p className="font-bold [overflow-wrap:anywhere]" style={{ fontSize: BIG }}>{state.next.nickname}</p></div>}
    </div>
  );
}

function Scores({ state }: { state: RoomState }) {
  const part = state.total ? (state.spoken / state.total) * 100 : 0;
  return (
    <div className="mt-auto grid grid-cols-[auto_auto_1fr] items-center gap-[1vw]" style={{ fontSize: BIG }}>
      {(["A", "B"] as const).map((t) => <p key={t} className="panel flex items-center gap-2 px-3 py-1 font-extrabold tabular-nums"><TeamTag team={t} />{state.scores[t]}</p>)}
      <div><p className="text-[.65em] font-semibold">{state.spoken} of {state.total} have spoken</p><div className="h-4 overflow-hidden rounded-full border-2 border-ink bg-white"><div className="h-full bg-tile transition-all" style={{ width: `${part}%` }} /></div></div>
    </div>
  );
}

function RushBanner({ state }: { state: RoomState }) {
  const { rush } = state;
  const [left, setLeft] = useState(rush.secondsLeft ?? 0);
  const [count, setCount] = useState(3);
  useEffect(() => { setLeft(rush.secondsLeft ?? 0); }, [rush.secondsLeft]);
  useEffect(() => {
    if (rush.status === "live") { const t = setInterval(() => setLeft((s) => Math.max(0, s - 1)), 1000); return () => clearInterval(t); }
    if (rush.status === "locking") { setCount(3); const t = setInterval(() => setCount((c) => Math.max(0, c - 1)), 1000); return () => clearInterval(t); }
  }, [rush.status]);
  const name = rush.captain?.nickname;
  if (rush.status !== "live") return (
    <Overlay>
      <p className="text-[3vw] font-extrabold text-[#FBE7B8]">RUSH HOUR</p>
      {rush.status === "starting" ? <p className="text-[3.4vw] font-bold">Ben is putting his earplugs in…</p>
        : count > 0 ? <><p className="text-[3.4vw] font-bold">Everybody quiet! Captain only.</p><p className="text-[12vw] font-extrabold leading-none tabular-nums">{count}</p></>
        : <><p className="text-[2.4vw]">{name}, say:</p><p className="text-[4.6vw] font-extrabold">“Ben, I&apos;m your captain!”</p></>}
    </Overlay>
  );
  return (
    <div className="flex items-center gap-4 rounded-xl border-4 border-ink bg-[#C22F25] px-5 py-3 text-white shadow-print" style={{ fontSize: BIG }}>
      <LockIcon open={!rush.locked} className="h-[1.6em] w-[1.6em] shrink-0" />
      <div className="min-w-0 flex-1 leading-tight [overflow-wrap:anywhere]"><p className="font-extrabold">RUSH HOUR: Captain {name}</p><p className="text-[.65em] font-semibold">{rush.locked ? "Speaker lock is on. Everyone else, shout wrong directions!" : "Speaker lock is off. The captain holds the button."}</p></div>
      <p className="text-[2em] font-extrabold tabular-nums">{left}</p>
    </div>
  );
}

function Overlay({ children }: { children: React.ReactNode }) {
  return <div className="fixed inset-0 z-10 grid place-content-center gap-4 bg-ink/90 p-8 text-center text-paper" role="status">{children}</div>;
}
