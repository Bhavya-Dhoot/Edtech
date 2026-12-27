"use client";
import type { Heading } from "@/lib/types";

export type Pose = "idle" | "walk" | "confused" | "bump" | "celebrate";

const INK = "#1F2A37", SKIN = "#F2C9A1", SHIRT = "#F2B33D", BAG = "#2F7A6B", SHORTS = "#5B7083", HAT = "#E9D7A6";

/** Ben, drawn from scratch. Origin is the ground between his feet; he is about 90 units tall. */
export function Ben({ pose = "idle", heading = "S" }: { pose?: Pose; heading?: Heading }) {
  const back = heading === "N", side = heading === "E" || heading === "W";
  const armUp = pose === "celebrate", scratch = pose === "confused";
  return (
    <g transform={heading === "W" ? "scale(-1 1)" : undefined} stroke={INK} strokeWidth={2.4} strokeLinejoin="round" strokeLinecap="round">
      <ellipse cx="0" cy="0" rx="22" ry="6" fill={INK} opacity=".18" stroke="none" />
      <g className={pose === "walk" ? "ben-bob" : pose === "celebrate" ? "ben-jump" : "ben-breathe"}>
        {/* legs */}
        <g className={pose === "walk" ? "ben-leg-a" : ""} style={{ transformOrigin: "-6px -26px" }}>
          <path d="M-6-28V-6" stroke={SKIN} strokeWidth="7" /><path d="M-12-3h10l1 4h-12z" fill={INK} />
        </g>
        <g className={pose === "walk" ? "ben-leg-b" : ""} style={{ transformOrigin: "6px -26px" }}>
          <path d="M6-28V-6" stroke={SKIN} strokeWidth="7" /><path d="M2-3h10l1 4H1z" fill={INK} />
        </g>
        {/* the huge backpack, behind him unless we see his back */}
        {!back && <Bag side={side} />}
        <path d="M-12-34h24l1 13H2l-2-5-2 5h-11z" fill={SHORTS} />
        <path d="M-13-56q13-6 26 0l1 24h-28z" fill={SHIRT} />
        {!back && !side && <path d="M-7-58l-2 25M7-58l2 25" stroke={BAG} strokeWidth="4" />}
        {/* arms */}
        {armUp ? (
          <><path d="M-12-52l-13-20M12-52l13-20" stroke={INK} strokeWidth="9" /><path d="M-12-52l-13-20M12-52l13-20" stroke={SKIN} strokeWidth="5" /></>
        ) : (
          <>
            <path d="M-12-52l-7 18" stroke={INK} strokeWidth="9" /><path d="M-12-52l-7 18" stroke={SKIN} strokeWidth="5" />
            {scratch
              ? <><path d="M12-52l12-8-8-14" fill="none" stroke={INK} strokeWidth="9" /><path d="M12-52l12-8-8-14" fill="none" stroke={SKIN} strokeWidth="5" /></>
              : <><path d="M12-52l7 16" stroke={INK} strokeWidth="9" /><path d="M12-52l7 16" stroke={SKIN} strokeWidth="5" /></>}
            {!back && pose !== "bump" && <g transform="translate(-20 -34) rotate(-12)"><path d="M-9-6l6-3 6 3 6-3V7l-6 3-6-3-6 3z" fill="#FFFAEE" strokeWidth="1.8" /><path d="M-6 3l4-6 4 5 4-6" fill="none" stroke="#D6382D" strokeWidth="1.6" /></g>}
          </>
        )}
        {back && <Bag side={false} front />}
        {/* head */}
        <g transform={scratch ? "rotate(9 0 -60)" : pose === "bump" ? "rotate(-12 0 -60)" : undefined}>
          <circle cx="0" cy="-70" r="13.5" fill={SKIN} />
          <path d="M-14-72q-1-7 3-10h22q4 3 3 10l-4-4h-20z" fill="#8A4B22" />
          {back && <path d="M-13-70q0 13 13 13t13-13z" fill="#8A4B22" />}
          {!back && <Face pose={pose} side={side} />}
          <path d="M-20-78q20 6 40 0-6-2-8-4-2-11-12-11t-12 11q-2 2-8 4z" fill={HAT} />
          <path d="M-12-83q12 4 24 0" fill="none" stroke="#D6382D" strokeWidth="3" />
        </g>
        {scratch && <text x="22" y="-92" fontSize="24" fontWeight="800" fill="#C8642B" stroke="none">?</text>}
        {pose === "bump" && <g fill="#F2B33D" strokeWidth="1.6"><path d="M20-96l3 6 6 1-5 4 1 6-5-3-6 3 2-6-5-4 6-1z" /><path d="M-22-98l2 4 5 1-4 3 1 5-4-3-5 3 1-5-4-3 6-1z" /></g>}
      </g>
    </g>
  );
}

function Bag({ side, front }: { side: boolean; front?: boolean }) {
  if (side) return (
    <g><rect x="-36" y="-72" width="25" height="46" rx="8" fill={BAG} /><rect x="-38" y="-83" width="28" height="11" rx="5.5" fill="#C8642B" /><rect x="-40" y="-50" width="8" height="18" rx="3" fill="#25665A" /><path d="M-36-54h25" /></g>
  );
  return (
    <g>
      <rect x="-21" y={front ? -66 : -76} width="42" height={front ? 42 : 48} rx="9" fill={BAG} />
      <rect x="-23" y={front ? -76 : -87} width="46" height="12" rx="6" fill="#C8642B" />
      {front && <><rect x="-12" y="-44" width="24" height="14" rx="4" fill="#25665A" /><path d="M-21-52h42" /><path d="M14-60v10" stroke="#F2B33D" strokeWidth="4" /></>}
    </g>
  );
}

function Face({ pose, side }: { pose: Pose; side: boolean }) {
  const x = side ? 5 : 0;
  const mouth = pose === "celebrate" ? <path d={`M${x - 5}-65q5 8 10 0z`} fill="#7C2D1E" strokeWidth="1.6" />
    : pose === "bump" ? <circle cx={x} cy="-63" r="2.6" fill="#7C2D1E" strokeWidth="1.4" />
    : pose === "confused" ? <path d={`M${x - 4}-63q3-3 5 0t4 0`} fill="none" strokeWidth="1.8" />
    : <path d={`M${x - 4}-65q4 5 8 0`} fill="none" strokeWidth="1.8" />;
  return (
    <>
      {pose === "bump"
        ? <path d={`M${x - 8}-73l4 4m0-4l-4 4M${x + 4}-73l4 4m0-4l-4 4`} strokeWidth="1.8" />
        : <g fill={INK} stroke="none">{!side && <circle cx={x - 5} cy="-71" r="1.9" />}<circle cx={x + (side ? 2 : 5)} cy="-71" r="1.9" /></g>}
      <path d={side ? "M12-69q5 1 2 4" : "M-1-69q3 2 0 3"} fill={SKIN} strokeWidth="1.6" />
      {mouth}
      <circle cx={x - 8} cy="-66" r="2.4" fill="#E98B6D" opacity=".55" stroke="none" />{!side && <circle cx={x + 8} cy="-66" r="2.4" fill="#E98B6D" opacity=".55" stroke="none" />}
    </>
  );
}
