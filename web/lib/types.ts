export type Heading = "N" | "E" | "S" | "W";
export type Who = { id: string; nickname: string; team: "A" | "B" };
export type Step = { op: "turn"; dir: string } | { op: "go"; blocks: number } | { op: "go_until"; landmark: string };
export type Turn = {
  id: number; transcript: string; status: string; steps: Step[]; path: string[];
  from: { node: string; heading: Heading }; heading: Heading; points: number; team: "A" | "B";
  closed: boolean; speaker: string; localScore: number | null;
};
export type Line = { id: number; text: string; isFallback: boolean; voiced: "agent" | "browser" };
export type MicState = "idle" | "listening" | "thinking" | "speaking";
export type RoomState = {
  code: string; mode: "solo" | "class"; phase: "lobby" | "playing" | "rush" | "paused" | "done";
  mission: { id: string; title: string; level: string; brief: string; stops: string[]; blocked: [string, string][]; start: string };
  stopIndex: number;
  task: { type: "direction" | "local"; text: string; goal: string; landmark: string; starter: string | null; localLeft: number };
  ben: { node: string; heading: Heading };
  current: Who | null; next: Who | null; retries: number; scores: { A: number; B: number };
  spoken: number; total: number;
  agent: { status: "off" | "starting" | "live" | "failed"; reason: string };
  voice: { available: boolean; secondsLeft: number | null };
  mic: { state: MicState; connected: boolean };
  rush: { status: "off" | "starting" | "locking" | "live" | "ended"; captain: Who | null; locked: boolean; used: string[]; secondsLeft: number | null };
  lastMove: Turn | null; lastLine: Line | null; notice: string;
};
export type Student = Who & { turns: number; firstTry: number; points: number };
export type TeacherState = {
  students: Student[]; reteach: { heard: string; clearer: string }[]; canUndo: boolean; micRequests: string[];
};
export type LogEntry = {
  at: number; source: string; speaker: string; transcript: string; intent: string; steps: Step[]; parsedBy: string;
  status: string; path: string[]; heading: string; line: string; lineBy: string;
  ms: { speechToServer: number | null; parse: number; engine: number; benMoves: number; firstWords: number };
};
export type City = {
  nodes: Record<string, { x: number; y: number; landmark?: string }>;
  streets: Record<string, string[]>;
  missions: { id: string; title: string; level: string; stops: string[]; brief: string }[];
};
export type AgoraToken = { appId: string; token: string; channel: string; uid: number };
