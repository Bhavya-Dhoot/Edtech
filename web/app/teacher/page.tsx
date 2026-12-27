"use client";
import { QRCodeSVG } from "qrcode.react";
import { useEffect, useState } from "react";
import { Captions, Logo, Notice, RoomProblem, TaskCard, TeamTag, useCity } from "@/components/Bits";
import { TypeBox } from "@/components/TypeBox";
import { act, codeFromPath, createRoom, local } from "@/lib/api";
import type { City, RoomState, TeacherState } from "@/lib/types";
import { useRoom } from "@/lib/useRoom";

const SAMPLE = "An\nBình\nChi\nDũng\nGiang\nHà\nKhoa\nLan\nMinh\nNga\nPhúc\nQuỳnh";
const split = (text: string) => text.split(/[\n,;]+/).map((n) => n.trim()).filter(Boolean);

export default function Teacher() {
  const { city } = useCity();
  const [code, setCode] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [names, setNames] = useState("");
  const [mission, setMission] = useState("m1");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { setCode(codeFromPath() || null); setNames(local("names") ?? ""); setReady(true); }, []);

  if (!ready || !city) return <RoomProblem connection="connecting" role="" />;
  if (code) return <Desk code={code} city={city} names={names} setNames={setNames} mission={mission} setMission={setMission} />;
  return (
    <main className="mx-auto max-w-2xl space-y-5 p-5"><Logo />
      <h1 className="text-3xl font-extrabold">Run a class</h1>
      <form className="space-y-5" onSubmit={async (e) => {
        e.preventDefault(); setBusy(true); setError("");
        try {
          const room = await createRoom("class");
          local(`secret:${room.code}`, room.secret); local("names", names);
          window.history.replaceState(null, "", `/teacher/${room.code}`);
          setCode(room.code);
        } catch (x) { setError((x as Error).message); }
        setBusy(false);
      }}>
        <Setup {...{ city, names, setNames, mission, setMission }} />
        <Notice tone="bad">{error}</Notice>
        <button className="btn-main w-full py-3 text-lg" disabled={busy || !split(names).length}>Create the room</button>
      </form>
    </main>
  );
}

type SetupProps = { city: City; names: string; setNames: (v: string) => void; mission: string; setMission: (v: string) => void };
function Setup({ city, names, setNames, mission, setMission }: SetupProps) {
  const count = split(names).length;
  return (
    <>
      <div>
        <div className="flex items-end justify-between gap-2"><label htmlFor="names" className="font-bold">Nicknames, one per line</label><button type="button" className="min-h-[44px] text-sm font-semibold underline underline-offset-4" onClick={() => setNames(SAMPLE)}>Use a sample class</button></div>
        <textarea id="names" className="field h-44" value={names} onChange={(e) => setNames(e.target.value)} placeholder={"An\nBình\nChi"} />
        <p className="text-sm">{count > 60 ? "The first 60 will play." : `${count} student${count === 1 ? "" : "s"}.`} Nicknames only, please. They are deleted with the room.</p>
      </div>
      <fieldset><legend className="mb-1 font-bold">Mission</legend>
        <div className="grid gap-2">{city.missions.filter((m) => m.id !== "m0").map((m) => (
          <label key={m.id} className={`panel flex cursor-pointer gap-3 p-3 ${mission === m.id ? "bg-[#DDEBE3]" : ""}`}>
            <input type="radio" name="mission" checked={mission === m.id} onChange={() => setMission(m.id)} className="mt-1 h-5 w-5 accent-[#26695C]" />
            <span><b>{m.title}</b> <span className="text-sm">({m.level})</span><br /><span className="text-sm">{m.stops.map((s) => city.nodes[s].landmark).join(" › ")}</span></span>
          </label>))}</div>
      </fieldset>
    </>
  );
}

function Desk({ code, ...setup }: SetupProps & { code: string }) {
  const [secret] = useState(() => local(`secret:${code}`));
  const { state, teacher, connection } = useRoom(code, "teacher", secret);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [origin, setOrigin] = useState("");
  useEffect(() => setOrigin(window.location.origin), []);
  if (!state || !teacher || connection === "gone") return <RoomProblem connection={connection} role="the teacher page" />;

  const run = async (action: string, body: object = {}) => {
    setBusy(true); setError("");
    try { await act(code, action, body, { secret }); return true; } catch (e) { setError((e as Error).message); return false; } finally { setBusy(false); }
  };
  const start = () => { local("names", setup.names); return run("start", { missionId: setup.mission, nicknames: split(setup.names) }); };
  const playing = state.phase === "playing" || state.phase === "rush", over = state.phase === "done";

  return (
    <main className="mx-auto max-w-6xl space-y-4 p-4">
      <header className="flex flex-wrap items-center justify-between gap-3"><Logo />
        <p className="text-lg font-bold">Room <span className="tracking-[.2em]">{code}</span></p>
        <div className="flex flex-wrap gap-2"><a className="btn" href={`/projector/${code}`} target="_blank">Open projector ↗</a><a className="btn" href={`/debug/${code}`} target="_blank">Debug log ↗</a></div>
      </header>
      {connection === "retrying" && <Notice>Reconnecting…</Notice>}
      <Notice tone="bad">{error}</Notice>
      <Notice>{state.notice || (state.agent.status === "failed" ? `${state.agent.reason} Typing still works.` : !state.voice.available ? "Voice is not set up on this server, so this class plays by typing." : "")}</Notice>
      {teacher.micRequests.map((id) => <div key={id} className="panel flex flex-wrap items-center gap-3 bg-[#FBE7B8] p-3"><b className="mr-auto">Another phone wants the microphone.</b><button className="btn-go" onClick={() => run("mic", { clientId: id, approve: true })}>Use the new phone</button><button className="btn" onClick={() => run("mic", { clientId: id, approve: false })}>No</button></div>)}

      {state.phase === "lobby" ? (
        <div className="grid gap-5 lg:grid-cols-2">
          <section className="space-y-4"><Setup {...setup} /></section>
          <section className="panel h-fit space-y-4 p-5">
            <h1 className="text-2xl font-extrabold">Get ready</h1>
            <p><b>1.</b> Open the projector page on the big screen and click for sound.</p>
            <p><b>2.</b> Scan this with the one phone the class will share.</p>
            <div className="w-fit border-2 border-ink bg-white p-2"><QRCodeSVG value={`${origin}/mic/${code}`} size={170} /></div>
            <a className="block text-sm underline [overflow-wrap:anywhere]" href={`/mic/${code}`} target="_blank">{origin}/mic/{code}</a>
            <p className="font-semibold">{state.mic.connected ? "✓ Phone connected" : "Waiting for the phone…"}</p>
            <button className="btn-main w-full py-3 text-lg" disabled={busy || !split(setup.names).length} onClick={start}>Start the mission</button>
          </section>
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[1.15fr_1fr]">
          <section className="space-y-4">
            <div className="panel flex flex-wrap items-center gap-x-6 gap-y-1 p-4">
              <p><span className="block text-sm font-semibold">{over ? "Finished" : state.phase === "rush" ? "Captain" : "Now"}</span><b className="text-2xl">{over ? state.mission.title : state.current?.nickname}</b></p>
              {state.next && !over && <p><span className="block text-sm font-semibold">Next</span><b className="text-lg">{state.next.nickname}</b></p>}
              <p className="ml-auto flex items-center gap-2 text-lg font-bold tabular-nums"><TeamTag team="A" />{state.scores.A}<TeamTag team="B" />{state.scores.B}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button className="btn" disabled={busy || !teacher.canUndo || state.phase === "paused"} onClick={() => run("undo")}>{state.phase === "rush" ? "Undo a shout" : "Undo"}</button>
              <button className="btn" disabled={busy || state.phase !== "playing"} onClick={() => run("skip")}>Skip student</button>
              {!over && <button className="btn" disabled={busy} onClick={() => run("pause", { paused: state.phase !== "paused" })}>{state.phase === "paused" ? "Resume" : "Pause"}</button>}
              {!over && <button className="btn" disabled={busy} onClick={() => run("end")}>End mission</button>}
            </div>
            <TaskCard state={state} size="20px" />
            <Captions move={state.lastMove} line={state.lastLine} size="17px" />
            {playing && <div className="panel p-4"><TypeBox onSend={(text) => run("text-turn", { text })} busy={busy} label={`Type for ${state.current?.nickname ?? "a student"}`} placeholder="Turn left" /></div>}
            {!over && <RushPanel state={state} teacher={teacher} busy={busy} go={(id) => run("rush", { captainId: id })} />}
            {over && <div className="panel space-y-4 p-4"><h2 className="text-xl font-bold">Play another mission</h2><Setup {...setup} /><div className="flex flex-wrap gap-2"><button className="btn-main" disabled={busy || !split(setup.names).length} onClick={start}>Start the mission</button><button className="btn" onClick={async () => { if (await run("close")) { local(`secret:${code}`, null); window.location.href = "/teacher"; } }}>End class and delete its data</button></div></div>}
          </section>
          <Report state={state} teacher={teacher} />
        </div>
      )}
    </main>
  );
}

function RushPanel({ state, teacher, busy, go }: { state: RoomState; teacher: TeacherState; busy: boolean; go: (id: string) => void }) {
  const free = teacher.students.filter((s) => !state.rush.used.includes(s.team));
  const [picked, setPicked] = useState("");
  const id = free.some((s) => s.id === picked) ? picked : free[0]?.id ?? "";
  if (state.phase === "rush") return <div className="panel bg-[#FBE0DA] p-4"><b>Rush Hour is on.</b> Captain: {state.rush.captain?.nickname}. Speaker lock: {state.rush.locked ? "on" : "off"}. If a shout gets through, press “Undo a shout”.</div>;
  return (
    <div className="panel space-y-2 p-4"><h2 className="text-lg font-bold">Rush Hour</h2>
      <p className="text-sm">45 seconds. The captain guides Ben while the other team shouts wrong directions. One captain per team in each mission.</p>
      {free.length ? <div className="flex flex-wrap gap-2"><label className="sr-only" htmlFor="captain">Captain</label><select id="captain" className="field w-auto" value={id} onChange={(e) => setPicked(e.target.value)}>{free.map((s) => <option key={s.id} value={s.id}>{s.nickname} (Team {s.team})</option>)}</select>
        <button className="btn-main" disabled={busy || state.phase !== "playing" || state.task.type !== "direction"} onClick={() => go(id)}>Start Rush Hour</button></div> : <p className="font-semibold">Both teams have played it.</p>}
      {free.length > 0 && state.task.type !== "direction" && <p className="text-sm font-medium">Ready again when Ben is looking for the way.</p>}
    </div>
  );
}

function Report({ state, teacher }: { state: RoomState; teacher: TeacherState }) {
  const silent = teacher.students.filter((s) => !s.turns);
  return (
    <section className="space-y-4">
      <div className="panel p-4"><div className="flex items-center justify-between gap-2"><h2 className="text-lg font-bold">{state.spoken} of {state.total} have spoken</h2><button className="btn text-sm" onClick={() => download(state, teacher)}>Export CSV</button></div>
        <p className="mt-1 text-sm">{silent.length ? <><b>Not yet:</b> {silent.map((s) => s.nickname).join(", ")}</> : "Everybody has spoken."}</p>
        <div className="mt-3 max-h-72 overflow-y-auto"><table className="w-full text-left text-sm"><thead><tr className="border-b-2 border-ink"><th className="py-1">Student</th><th>Team</th><th className="text-right">Turns</th><th className="pr-2 text-right">First try</th></tr></thead>
          <tbody>{teacher.students.map((s) => <tr key={s.id} className="border-b border-ink/20"><td className="py-1 font-medium">{s.nickname}</td><td>{s.team}</td><td className="text-right tabular-nums">{s.turns}</td><td className="pr-2 text-right tabular-nums">{s.firstTry}</td></tr>)}</tbody></table></div>
      </div>
      <div className="panel p-4"><h2 className="text-lg font-bold">Phrases to reteach</h2>
        {teacher.reteach.length ? <ul className="mt-2 space-y-2">{teacher.reteach.map((r) => <li key={r.heard} className="border-l-4 border-tamarind pl-3"><p className="text-sm">Ben heard: “{r.heard}”</p><p className="font-semibold">Clearer: {r.clearer}</p></li>)}</ul> : <p className="mt-1 text-sm">Nothing yet. Phrases Ben did not understand will appear here, with a clearer way to say them.</p>}
      </div>
    </section>
  );
}

function download(state: RoomState, teacher: TeacherState) {
  // A leading apostrophe stops spreadsheets from running a cell as a formula.
  const cell = (v: string | number) => { const t = String(v); return `"${(/^[=+\-@\t\r]/.test(t) ? `'${t}` : t).replace(/"/g, '""')}"`; };
  const rows: (string | number)[][] = [["Lost in Saigon", state.mission.title], [], ["Student", "Team", "Turns", "Understood first time"],
    ...teacher.students.map((s) => [s.nickname, s.team, s.turns, s.firstTry]), [], ["Ben heard", "A clearer way to say it"], ...teacher.reteach.map((r) => [r.heard, r.clearer])];
  const url = URL.createObjectURL(new Blob(["\ufeff" + rows.map((r) => r.map(cell).join(",")).join("\r\n")], { type: "text/csv" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: `lost-in-saigon-${state.code}.csv` });
  a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}
