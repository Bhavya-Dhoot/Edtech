"use client";
import { useEffect, useState } from "react";
import { Notice, RoomProblem, TeamTag } from "@/components/Bits";
import { TalkButton } from "@/components/TalkButton";
import { TypeBox } from "@/components/TypeBox";
import { act, codeFromPath } from "@/lib/api";
import { useRoom } from "@/lib/useRoom";
import { useVoice, useWakeLock } from "@/lib/useVoice";

export default function Phone() {
  const [code, setCode] = useState<string | null>(null);
  useEffect(() => setCode(codeFromPath()), []);
  const { state, connection, send, micGranted, micKey } = useRoom(code, "mic");
  const voice = useVoice(code, { speak: true, listen: false }, () => ({ micKey: micKey.current }));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [typing, setTyping] = useState(false);
  useWakeLock(voice.status === "on");

  const on = voice.status === "on", live = state?.agent.status === "live";
  useEffect(() => { if (on && connection === "open" && micGranted) send("mic.ready"); }, [on, connection, micGranted, send]);
  useEffect(() => { if (micGranted === false && on) voice.leave(); }, [micGranted, on, voice]);

  // Rush Hour with the speaker lock: the microphone stays open and Agora follows the captain.
  const open = state?.phase === "rush" && on && live && ["locking", "live"].includes(state.rush.status);
  useEffect(() => {
    if (!open) return;
    const channel = voice.channel.current;
    void channel?.startTalking();
    return () => channel?.stopTalking();
  }, [open, voice.channel]);

  if (!state || connection === "gone") return <RoomProblem connection={connection} role="the phone" />;
  const say = async (text: string) => {
    setBusy(true); setError("");
    try { await act(state.code, "text-turn", { text }, { micKey: micKey.current }); return true; } catch (e) { setError((e as Error).message); return false; } finally { setBusy(false); }
  };
  const voiceDead = !state.voice.available || state.agent.status === "failed" || voice.status === "failed";
  const status = connection === "retrying" ? "Reconnecting…" : state.agent.status === "starting" ? "Ben is waking up…" : state.agent.status === "off" ? "Hold once to wake Ben" : "";

  let body;
  if (!micGranted) body = <Message title="Another phone has the microphone" text="Ask your teacher to approve this phone. This page changes by itself." />;
  else if (state.phase === "done") body = <Message title="You did it!" text="Ben is not lost anymore. Give the phone back to your teacher." />;
  else if (state.phase === "paused") body = <Message title="Paused" text="Your teacher will start again soon." />;
  else if (state.voice.available && voice.status !== "on" && voice.status !== "failed") body = (
    <div className="grid flex-1 place-content-center gap-4 text-center">
      <button className="btn-go px-8 py-6 text-2xl" disabled={voice.status === "joining"} onClick={() => void voice.join()}>{voice.status === "joining" ? "Connecting…" : "Turn on the microphone"}</button>
      <p>Do this once. Then pass the phone around.<br />Speech is processed live and never recorded.</p>
    </div>
  );
  else if (state.phase === "lobby") body = <Message title={on ? "Microphone ready" : "Phone ready"} text="Waiting for your teacher to start." />;
  else if (open) body = (
    <div className="grid flex-1 place-content-center gap-3 rounded-2xl border-4 border-ink bg-[#C22F25] p-6 text-center text-white">
      <p className="text-xl font-bold">RUSH HOUR</p><p className="text-4xl font-extrabold">Captain {state.rush.captain?.nickname}</p>
      <p className="text-xl font-semibold">{state.rush.status === "locking" ? "Hold the phone close and say: “Ben, I'm your captain!”" : "The mic is open. Just talk! Keep the phone close."}</p>
    </div>
  );
  else body = (
    <>
      <div className="text-center">
        <p className="flex items-center justify-center gap-2 font-semibold">{state.phase === "rush" ? "Captain" : "Now speaking"} {state.current && <TeamTag team={state.current.team} />}</p>
        <p className="text-5xl font-extrabold leading-tight [overflow-wrap:anywhere]">{state.current?.nickname}</p>
      </div>
      <p className="panel px-3 py-2 text-center text-lg font-semibold">{state.task.type === "local" ? state.task.text : `Help Ben find ${state.task.landmark}`}</p>
      {state.task.starter && <p className="rounded-lg bg-[#FBE7B8] px-3 py-2 text-center text-lg"><b>Try:</b> {state.task.starter}</p>}
      <div className="grid flex-1 place-items-center py-2">
        {voiceDead ? <p className="text-center font-semibold">{state.voice.available ? "Voice is not working, so type to Ben." : "Voice is off, so type to Ben."}</p> : (
          <TalkButton big state={state.mic.state} disabled={state.agent.status === "starting" || connection !== "open"} label={status || undefined}
            onPress={() => { void voice.channel.current?.startTalking(); send("mic.press"); }} onRelease={() => { voice.channel.current?.stopTalking(); send("mic.release"); }} />
        )}
      </div>
      {(voiceDead || typing) ? <TypeBox onSend={say} busy={busy} placeholder={state.task.type === "local" ? "Your advice for Ben" : "Turn left"} label="Type to Ben" /> : <button className="mx-auto min-h-[44px] px-4 text-sm font-semibold underline underline-offset-4" onClick={() => setTyping(true)}>Type instead</button>}
      {voiceDead && state.voice.available && <button className="btn" onClick={() => (on ? send("voice.retry") : void voice.join())}>Try voice again</button>}
      {state.next && state.phase !== "rush" && <p className="rounded-xl border-2 border-ink bg-ink px-4 py-3 text-center text-xl font-bold text-paper">Pass to {state.next.nickname} next</p>}
    </>
  );

  return (
    <main className="mx-auto flex min-h-dvh max-w-md select-none flex-col gap-3 p-4">
      <header className="flex items-center justify-between text-sm font-bold"><span className="street-sign">Lost in Saigon</span><span className="tracking-widest">{state.code}</span></header>
      {status && !voiceDead && on && state.phase === "playing" && <p role="status" className="text-center font-semibold">{status}</p>}
      <Notice tone="bad">{error || voice.problem}</Notice>
      <Notice>{state.notice || (state.agent.status === "failed" && on ? state.agent.reason : "")}</Notice>
      {body}
    </main>
  );
}

function Message({ title, text }: { title: string; text: string }) {
  return <div className="grid flex-1 place-content-center gap-2 text-center"><h1 className="text-3xl font-extrabold">{title}</h1><p className="text-lg">{text}</p></div>;
}
