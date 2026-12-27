"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useCity } from "@/components/Bits";
import { CityMap } from "@/components/CityMap";
import { unlockSound } from "@/lib/sound";
import type { Heading, Turn } from "@/lib/types";

const VIDEO = process.env.NEXT_PUBLIC_VIDEO_URL;
const REPO = "https://github.com/Bhavya-Dhoot/Edtech";

type Scene = { who: string; said: string; ben: string; status: string; steps: Turn["steps"]; path: string[]; heading: Heading };
const SCENES: Scene[] = [
  { who: "An", said: "Turn right and go straight!", ben: "Ouch. That's a wall. Any other ideas?", status: "blocked", steps: [{ op: "turn", dir: "right" }, { op: "go", blocks: 1 }], path: ["DK4"], heading: "E" },
  { who: "Binh", said: "Turn around and go two blocks!", ben: "Okay, walking! My bag weighs more than me.", status: "moved", steps: [{ op: "turn", dir: "around" }, { op: "go", blocks: 2 }], path: ["DK4", "NH4", "PA4"], heading: "W" },
  { who: "Chi", said: "Go until the market!", ben: "I made it! You're the best guide in Saigon!", status: "arrived", steps: [{ op: "go_until", landmark: "Ben Thanh Market" }], path: ["PA4", "NK4", "BT4"], heading: "W" },
];

export default function Landing() {
  const { city } = useCity();
  const router = useRouter();
  const [n, setN] = useState(-1);
  useEffect(() => {
    const t = setTimeout(() => setN((i) => (i >= SCENES.length - 1 ? -1 : i + 1)), n < 0 ? 1600 : 4600);
    return () => clearTimeout(t);
  }, [n]);
  const scene = n < 0 ? null : SCENES[n];
  const move: Turn | null = scene && { id: n + 1, transcript: scene.said, status: scene.status, steps: scene.steps, path: scene.path, from: { node: scene.path[0], heading: "N" }, heading: scene.heading, points: 0, team: "A", closed: false, speaker: scene.who, localScore: null };
  const ben = scene ? { node: scene.path[scene.path.length - 1], heading: scene.heading } : { node: "DK4", heading: "N" as Heading };

  return (
    <main className="mx-auto grid max-w-7xl gap-8 p-5 lg:min-h-dvh lg:grid-cols-[1fr_1.05fr] lg:items-center lg:p-10">
      <section className="space-y-6">
        <span className="street-sign">Đường Lost in Saigon</span>
        <h1 className="text-4xl font-extrabold leading-[1.08] sm:text-6xl">Ben is lost.<br />Only your English can move him.</h1>
        <p className="max-w-xl text-lg">One phone, one projector, 45 students, and everybody has to speak. Say “left” when you mean “right” and Ben walks the wrong way in front of the whole class.</p>
        <div className="flex flex-wrap gap-3">
          <button className="btn-main px-6 py-3 text-lg" onClick={() => { unlockSound(); router.push("/solo"); }}>Play solo</button>
          <Link className="btn px-6 py-3 text-lg" href="/teacher">Run a class</Link>
        </div>
        <ol className="grid gap-3 sm:grid-cols-3">
          {[["See your name", "The projector shows who is next and what Ben needs."], ["Hold and speak", "Guide him in English, or help him talk to locals."], ["Pass the phone", "Ben walks, bumps or arrives. Next student!"]].map(([t, d], i) => (
            <li key={t} className="panel p-3"><p className="font-bold">{i + 1}. {t}</p><p className="text-sm">{d}</p></li>
          ))}
        </ol>
        <nav className="flex flex-wrap gap-x-5 gap-y-1 text-sm font-semibold underline underline-offset-4">
          {VIDEO && <a className="py-2" href={VIDEO}>Watch the video</a>}
          <a className="py-2" href={REPO}>Code</a><Link className="py-2" href="/credits">Credits and privacy</Link>
        </nav>
      </section>
      <section aria-label="Example of play" className="panel overflow-hidden shadow-print">
        {city ? <CityMap city={city} ben={ben} goal="BT4" start="DK4" move={move} quiet className="block w-full" /> : <div className="aspect-[96/94] w-full animate-pulse bg-sand" />}
        <div className="min-h-[112px] border-t-2 border-ink bg-white p-4 text-lg leading-snug">
          {scene ? <><p><b>{scene.who}:</b> “{scene.said}”</p><p className="mt-1"><b className="text-[#B4531F]">Ben:</b> {scene.ben}</p></> : <p><b className="text-[#B4531F]">Ben:</b> Hello? I&apos;m lost. My phone is dead. Who speaks English?</p>}
        </div>
      </section>
    </main>
  );
}
