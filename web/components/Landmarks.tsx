/** Nine small buildings, drawn from scratch. Origin is the middle of the base; each is about 90 wide and 60 tall. */
const I = "#1F2A37", CREAM = "#FFF3D2", RED = "#C2553A", BRICK = "#B85C3E", YEL = "#F0C25A", GRN = "#2F7A6B", BLU = "#7FB4C9", W = "#FFFAEE";
const base = { stroke: I, strokeWidth: 2, strokeLinejoin: "round" as const };

const windows = (xs: number[], y: number, w = 6, h = 9, fill = "#4C6272") =>
  xs.map((x) => <rect key={`${x}${y}`} x={x - w / 2} y={y} width={w} height={h} fill={fill} strokeWidth="1.2" />);

export const LANDMARK_ART: Record<string, React.ReactNode> = {
  "Independence Palace": (
    <g {...base}><rect x="-46" y="-34" width="92" height="34" fill={W} /><rect x="-50" y="-40" width="100" height="7" fill={CREAM} /><rect x="-16" y="-50" width="32" height="10" fill={W} />
      {[-38, -28, -18, -8, 2, 12, 22, 32].map((x) => <rect key={x} x={x} y="-30" width="4" height="22" fill="#A9BDB4" strokeWidth="1" />)}<rect x="-9" y="-12" width="18" height="12" fill={GRN} /><path d="M0-50v-16" /><path d="M0-66h15v9H0z" fill="#D6382D" strokeWidth="1.4" /><circle cx="7" cy="-61.5" r="2" fill={YEL} stroke="none" /></g>
  ),
  "Notre-Dame Cathedral": (
    <g {...base}><rect x="-13" y="-36" width="26" height="36" fill={BRICK} /><path d="M-13-36L0-48l13 12z" fill={RED} /><rect x="-28" y="-46" width="16" height="46" fill={BRICK} /><rect x="12" y="-46" width="16" height="46" fill={BRICK} />
      <path d="M-28-46l8-24 8 24zM12-46l8-24 8 24z" fill="#8FA3A8" /><path d="M-20-70v-7m-3 3h6M20-70v-7m-3 3h6" /><circle cx="0" cy="-27" r="5.5" fill={BLU} /><path d="M-6 0v-11q6-8 12 0V0z" fill="#5A2F1E" />{windows([-20, 20], -36, 6, 12, "#5A2F1E")}</g>
  ),
  "Central Post Office": (
    <g {...base}><rect x="-44" y="-32" width="88" height="32" fill={YEL} /><path d="M-18-32v-10q18-16 36 0v10z" fill={YEL} /><path d="M-48-32h96" strokeWidth="4" stroke={GRN} />
      <circle cx="0" cy="-38" r="7" fill={W} /><path d="M0-42v4l3 2" fill="none" strokeWidth="1.5" /><path d="M-9 0v-14q9-10 18 0V0z" fill={GRN} />
      {[-36, -24, 24, 36].map((x) => <path key={x} d={`M${x - 4}-6v-12q4-6 8 0v12z`} fill={GRN} strokeWidth="1.2" />)}<g transform="translate(0 -56)"><rect x="-9" y="-6" width="18" height="12" fill={W} strokeWidth="1.4" /><path d="M-9-6l9 7 9-7" fill="none" strokeWidth="1.4" /></g></g>
  ),
  "City Museum": (
    <g {...base}><rect x="-38" y="-30" width="76" height="30" fill="#C9D3CB" /><path d="M-22-30L0-48l22 18z" fill={W} /><rect x="-42" y="-33" width="84" height="5" fill={W} />
      {[-19, -7, 7, 19].map((x) => <rect key={x} x={x - 2.5} y="-28" width="5" height="26" fill={W} strokeWidth="1.3" />)}{windows([-31, 31], -22)}<path d="M-46 0h92" strokeWidth="4" /><circle cx="0" cy="-36" r="3" fill={RED} strokeWidth="1.2" /></g>
  ),
  "City Hall": (
    <g {...base}><rect x="-46" y="-30" width="92" height="30" fill={CREAM} /><path d="M-46-30l5-9h20l5 9zM16-30l5-9h20l5 9z" fill={RED} /><rect x="-13" y="-46" width="26" height="46" fill={CREAM} /><path d="M-13-46l4-9H9l4 9z" fill={RED} /><rect x="-4" y="-68" width="8" height="13" fill={CREAM} /><path d="M-4-68q4-10 8 0z" fill={RED} /><circle cx="0" cy="-37" r="4" fill={W} strokeWidth="1.4" />
      {windows([-38, -28, 28, 38], -20, 6, 11)}<path d="M-6 0v-12q6-7 12 0V0z" fill="#4C6272" /></g>
  ),
  "Ben Thanh Market": (
    <g {...base}><path d="M-46-18l8-14h76l8 14z" fill={RED} /><rect x="-44" y="-18" width="88" height="18" fill={CREAM} /><rect x="-15" y="-52" width="30" height="52" fill={CREAM} /><path d="M-19-52h38l-6-10h-26z" fill={RED} /><circle cx="0" cy="-39" r="8" fill={W} /><path d="M0-44v5h4" fill="none" strokeWidth="1.6" /><path d="M-9 0v-16q9-9 18 0V0z" fill="#4C6272" />
      {[-37, -26, 19, 30].map((x, i) => <path key={x} d={`M${x} -10h8l-1 10h-6z`} fill={[YEL, GRN, "#E98B6D", YEL][i]} strokeWidth="1.2" />)}</g>
  ),
  "Opera House": (
    <g {...base}><rect x="-36" y="-28" width="72" height="28" fill="#F3DCC0" /><path d="M-24-28v-8q24-30 48 0v8z" fill="#F3DCC0" /><path d="M-15-28v-5q15-20 30 0v5z" fill={BLU} /><path d="M-40-28h80" strokeWidth="4" stroke={RED} />
      {[-24, -8, 8, 24].map((x) => <path key={x} d={`M${x - 5} 0v-14q5-7 10 0V0z`} fill="#7A3B2B" strokeWidth="1.3" />)}<path d="M-4-55q-7-2-6-9M4-55q7-2 6-9M0-52v-10" fill="none" /></g>
  ),
  "Walking Street": (
    <g {...base}><path d="M-34 0v-14M34 0v-14" strokeWidth="4" stroke="#7A5230" /><circle cx="-34" cy="-24" r="13" fill={GRN} /><circle cx="34" cy="-24" r="13" fill={GRN} /><ellipse cx="0" cy="-3" rx="17" ry="5" fill={BLU} /><path d="M0-4v-22M-1-26q-13-3-12 14M1-26q13-3 12 14" fill="none" stroke="#4E93AD" strokeWidth="2.4" />
      <path d="M-6-40q2-8 11-9 5 5 0 11z" fill="#D6382D" strokeWidth="1.4" /><path d="M-2-38l-5 11" strokeWidth="1.4" /></g>
  ),
  "Bach Dang Pier": (
    <g {...base}><path d="M-40-14h80l-10 14h-58z" fill={RED} /><rect x="-24" y="-28" width="44" height="14" fill={W} /><rect x="-15" y="-39" width="26" height="11" fill={YEL} />{windows([-15, -4, 7], -25, 6, 6, BLU)}<path d="M-2-39v-15" /><path d="M-2-54l15 5-15 5z" fill={GRN} strokeWidth="1.4" /><path d="M-48 4q6-5 12 0t12 0 12 0 12 0 12 0 12 0 12 0 12 0" fill="none" stroke="#3D7C93" strokeWidth="2.4" /></g>
  ),
};
