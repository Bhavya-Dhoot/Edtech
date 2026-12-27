"use client";
import { motion, useReducedMotion } from "framer-motion";
import { useEffect, useMemo, useRef, useState } from "react";
import { sounds } from "@/lib/sound";
import type { City, Heading, Turn } from "@/lib/types";
import { Ben, type Pose } from "./Ben";
import { LANDMARK_ART } from "./Landmarks";

const DX = 200, DY = 132, LEFT = 92, TOP = 116;
const W = LEFT * 2 + DX * 4, H = TOP + DY * 6 + 104;
const SPILL = 1200; // ground and river run past the edges, so a panel of any shape is filled
const ANGLE: Record<Heading, number> = { N: 0, E: 90, S: 180, W: 270 };
const BLOCK_MS = 450;

type Props = {
  city: City; ben: { node: string; heading: Heading }; goal: string | null; stops?: string[]; stopIndex?: number;
  blocked?: [string, string][]; start: string; move: Turn | null; celebrating?: boolean; quiet?: boolean; className?: string;
};

export function CityMap({ city, ben, goal, stops = [], stopIndex = 0, blocked = [], start, move, celebrating, quiet, className }: Props) {
  const at = useMemo(() => {
    const out: Record<string, { x: number; y: number }> = {};
    for (const [id, n] of Object.entries(city.nodes)) out[id] = { x: LEFT + n.x * DX, y: TOP + n.y * DY };
    return out;
  }, [city]);
  const calm = useReducedMotion();
  const [node, setNode] = useState(ben.node);
  const [heading, setHeading] = useState<Heading>(ben.heading);
  const [pose, setPose] = useState<Pose>("idle");
  const [shake, setShake] = useState(false);
  const [trail, setTrail] = useState<string[]>([ben.node]);
  const seen = useRef<number | null>(move?.id ?? null);
  const latest = useRef(ben);
  latest.current = ben;

  // Play each new move once. Everything else (joining late, undo, a new mission) jumps straight to the true state.
  useEffect(() => {
    if (!move || move.id === seen.current) {
      if (!move) seen.current = null;
      setNode(ben.node); setHeading(ben.heading);
      if (!move) { setTrail([ben.node]); setPose("idle"); }
      return;
    }
    seen.current = move.id;
    const timers: ReturnType<typeof setTimeout>[] = [];
    const later = (ms: number, f: () => void) => timers.push(setTimeout(f, calm ? 0 : ms));
    const hear = (name: keyof typeof sounds) => { if (!quiet) sounds[name](); };
    const path = move.path;
    setNode(path[0]);
    let time = 0;
    const firstTurn = move.steps[0]?.op === "turn";
    if (firstTurn && path.length > 1) time += 200;
    for (let i = 1; i < path.length; i++) {
      later(time, () => {
        const a = city.nodes[path[i - 1]], b = city.nodes[path[i]];
        setHeading(b.x > a.x ? "E" : b.x < a.x ? "W" : b.y > a.y ? "S" : "N");
        setPose("walk"); setNode(path[i]); setTrail((t) => [...t, path[i]].slice(-80)); hear("step");
      });
      time += BLOCK_MS;
    }
    later(time, () => {
      setHeading(move.heading);
      const bumped = ["blocked", "partial"].includes(move.status);
      const lost = ["unclear", "not_ahead", "needs_directions", "off_topic", "not_captain"].includes(move.status);
      setPose(move.status === "arrived" || move.status === "local" ? "celebrate" : bumped ? "bump" : lost ? "confused" : "idle");
      if (move.status === "arrived") hear("arrive");
      if (bumped) { hear(move.closed ? "horn" : "bump"); setShake(true); }
    });
    later(time + 220, () => setShake(false));
    later(time + 2400, () => { setPose("idle"); setNode(latest.current.node); setHeading(latest.current.heading); });
    return () => timers.forEach(clearTimeout);
  // The move id is the only thing that should start an animation.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [move?.id, move ? "" : `${ben.node}${ben.heading}${start}`]);

  const p = at[node], shut = new Set(blocked.flatMap(([a, b]) => [`${a}-${b}`, `${b}-${a}`]));
  const place = city.nodes[node]?.landmark;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className={className} overflow="visible" role="img"
      aria-label={`Map of central Saigon. Ben is ${place ? `at ${place}` : "at a street corner"}, facing ${{ N: "up", E: "right", S: "down", W: "left" }[heading]} on the map.${goal ? ` He needs ${city.nodes[goal].landmark}.` : ""}`}>
      <defs>
        <pattern id="hatch" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(38)"><path d="M0 0V7" stroke="#D9C99F" strokeWidth="1.3" /></pattern>
        <pattern id="barrier" width="16" height="16" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="16" height="16" fill="#FFFAEE" /><rect width="8" height="16" fill="#D6382D" /></pattern>
      </defs>
      <rect x={-SPILL} y={-SPILL} width={W + SPILL * 2} height={H + SPILL * 2} fill="#F6EFDD" />
      {blocks()}
      {/* the river */}
      <path d={`M${-SPILL} ${H - 62} q 60 -14 120 0 ${"t 120 0 ".repeat(Math.ceil((W + SPILL * 2) / 120))} V${H + SPILL} H${-SPILL}Z`} fill="#A9CFD3" stroke="#1F2A37" strokeWidth="2.5" />
      <text x={W / 2} y={H - 18} textAnchor="middle" fontSize="20" fontStyle="italic" fontWeight="600" fill="#2D6273" letterSpacing="4">Saigon River</text>
      {/* streets: ink edge, then the road */}
      {[["#1F2A37", 25], ["#FFFAEE", 19]].map(([color, width]) => (
        <g key={color} stroke={color as string} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" fill="none">
          {Object.entries(city.streets).map(([name, ids]) => <polyline key={name} points={ids.map((n) => `${at[n].x},${at[n].y}`).join(" ")} />)}
        </g>
      ))}
      {/* where Ben has been */}
      <polyline points={trail.map((n) => `${at[n].x},${at[n].y}`).join(" ")} fill="none" stroke="#C8642B" strokeWidth="6" strokeDasharray="2 13" strokeLinecap="round" />
      {Object.entries(city.streets).map(([name, ids]) => <StreetName key={name} name={name} a={at[ids[0]]} b={at[ids[ids.length - 1]]} nodes={ids.map((i) => at[i])} />)}
      {blocked.map(([a, b]) => shut.has(`${a}-${b}`) && <Closed key={a + b} x={(at[a].x + at[b].x) / 2} y={(at[a].y + at[b].y) / 2} />)}
      {/* landmarks */}
      {Object.entries(city.nodes).filter(([, n]) => n.landmark).map(([id, n]) => {
        const isGoal = id === goal, done = stops.indexOf(id) > -1 && stops.indexOf(id) < stopIndex;
        // The building sits in the block beside its corner, so Ben never stands on its name.
        const side = n.x < 2 ? DX / 2 : -DX / 2;
        return (
          <g key={id} transform={`translate(${at[id].x + side} ${at[id].y - 23})`}>
            <path d={`M${-side * 0.4} 4L${-side} 23`} stroke={isGoal ? "#C22F25" : "#1F5FA8"} strokeWidth="4" strokeLinecap="round" />
            <circle cx={-side} cy="23" r="7" fill={isGoal ? "#C22F25" : "#1F5FA8"} stroke="#FFFAEE" strokeWidth="2" />
            <g transform="translate(0 -13) scale(.92)" opacity={stops.length && !stops.includes(id) ? 0.9 : 1}>{LANDMARK_ART[n.landmark!]}</g>
            <Label text={n.landmark!} goal={isGoal} done={done} />
          </g>
        );
      })}
      {goal && (
        <g transform={`translate(${at[goal].x} ${at[goal].y})`} fill="none" stroke="#D6382D" strokeWidth="4">
          <circle r="15" /><circle r="15" className="ping" />
        </g>
      )}
      {/* Ben and the arrow that shows which way he is looking */}
      <motion.g initial={false} animate={{ x: p.x, y: p.y }} transition={{ duration: calm ? 0 : BLOCK_MS / 1000, ease: "easeInOut" }}>
        <motion.g animate={shake && !calm ? { x: [0, -9, 9, -6, 6, 0] } : { x: 0 }} transition={{ duration: 0.2 }}>
          <g transform={`translate(0 32) scale(.72)`}>
            <Ben pose={celebrating ? "celebrate" : pose} heading={heading} />
          </g>
        </motion.g>
        <g transform={`rotate(${ANGLE[heading]})`}>
          <path d="M0-84L19-60H8V-46H-8V-60H-19Z" fill="#D6382D" stroke="#FFFAEE" strokeWidth="3.5" strokeLinejoin="round" className="arrow" />
        </g>
      </motion.g>
      <text x={W - 14} y={H - 14} textAnchor="end" fontSize="13" fill="#2D6273">Not to scale</text>
    </svg>
  );

  function blocks() {
    const out = [];
    for (let x = 0; x < 4; x++) for (let y = 0; y < 6; y++)
      out.push(<rect key={`${x}${y}`} x={LEFT + x * DX + 18} y={TOP + y * DY + 18} width={DX - 36} height={DY - 36} rx="9" fill="url(#hatch)" stroke="#D9C99F" strokeWidth="1.5" />);
    return <g>{out}</g>;
  }
}

function Label({ text, goal, done }: { text: string; goal: boolean; done: boolean }) {
  const width = text.length * 7.7 + (done ? 28 : 14);
  return (
    <g transform="translate(0 -3)">
      <rect x={-width / 2} y="-13" width={width} height="23" rx="4" fill={goal ? "#C22F25" : "#1F5FA8"} stroke="#1F2A37" strokeWidth="2" />
      <text y="4" textAnchor="middle" fontSize="14" fontWeight="700" fill="#fff">{done ? "✓ " : ""}{text}</text>
    </g>
  );
}

function StreetName({ name, a, b, nodes }: { name: string; a: { x: number; y: number }; b: { x: number; y: number }; nodes: { x: number; y: number }[] }) {
  const flat = a.y === b.y;
  if (nodes.length < 3) return null;
  // Sit on the longest stretch of road, so names do not cover the corners.
  let best = 0, size = 0;
  for (let i = 1; i < nodes.length; i++) {
    const d = Math.abs(nodes[i].x - nodes[i - 1].x) + Math.abs(nodes[i].y - nodes[i - 1].y);
    if (d > size + 1) { size = d; best = i; }
  }
  const x = (nodes[best].x + nodes[best - 1].x) / 2, y = (nodes[best].y + nodes[best - 1].y) / 2;
  return <text transform={`translate(${x} ${y}) ${flat ? "" : "rotate(-90)"}`} textAnchor="middle" y="4.5" fontSize="14" fontWeight="600" fill="#6B6552" stroke="#FFFAEE" strokeWidth="4" paintOrder="stroke">{name}</text>;
}

function Closed({ x, y }: { x: number; y: number }) {
  return (
    <g transform={`translate(${x} ${y})`} stroke="#1F2A37" strokeWidth="2.2">
      <path d="M-26 0V17M26 0V17" strokeWidth="4" />
      <rect x="-36" y="-13" width="72" height="17" rx="3" fill="url(#barrier)" />
      <rect x="-32" y="-35" width="64" height="20" rx="3" fill="#C22F25" /><text y="-20" textAnchor="middle" fontSize="13" fontWeight="800" fill="#fff" stroke="none">CLOSED</text>
    </g>
  );
}
