"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { clientId, local, wsUrl } from "./api";
import type { LogEntry, RoomState, TeacherState } from "./types";

export type Role = "teacher" | "projector" | "mic" | "debug" | "solo";
export type Connection = "connecting" | "open" | "retrying" | "gone" | "refused";

/** One live connection to a room. It reconnects by itself and asks for a fresh snapshot if an event was missed. */
export function useRoom(code: string | null, role: Role, secret?: string | null) {
  const [state, setState] = useState<RoomState | null>(null);
  const [teacher, setTeacher] = useState<TeacherState | null>(null);
  const [log, setLog] = useState<LogEntry[]>([]);
  const [connection, setConnection] = useState<Connection>("connecting");
  const [micGranted, setMicGranted] = useState<boolean | null>(null);
  const micKey = useRef<string | null>(null);
  const socket = useRef<WebSocket | null>(null);

  useEffect(() => {
    if (!code) return;
    let stopped = false, tries = 0, seq = 0;
    let timer: ReturnType<typeof setTimeout>, ping: ReturnType<typeof setInterval>;
    micKey.current = role === "mic" ? local(`mic:${code}`) : null;

    const connect = () => {
      const ws = new WebSocket(wsUrl(code));
      socket.current = ws;
      ws.onopen = () => {
        ws.send(JSON.stringify({ role, secret, clientId: clientId(), key: micKey.current }));
        ping = setInterval(() => ws.readyState === 1 && ws.send('{"type":"ping"}'), 20000);
      };
      ws.onmessage = (event) => {
        const m = JSON.parse(event.data);
        if (m.type === "debug.turn") return setLog((l) => [...l, m.entry].slice(-100));
        if (m.type === "mic.granted") { micKey.current = m.key; local(`mic:${code}`, m.key); return setMicGranted(true); }
        if (m.type === "mic.denied") { micKey.current = null; local(`mic:${code}`, null); return setMicGranted(false); }
        if (!m.state) return;
        if (m.mic) {
          micKey.current = m.mic.key;
          if (role === "mic") local(`mic:${code}`, m.mic.key);
          setMicGranted(m.mic.granted);
        }
        if (m.type !== "room.snapshot" && seq && m.seq > seq + 1) ws.send('{"type":"snapshot"}');
        if (m.type !== "room.snapshot" && m.seq < seq) return;
        seq = m.seq; tries = 0;
        setState(m.state);
        if (m.teacher) setTeacher(m.teacher);
        if (m.log) setLog(m.log);
        setConnection("open");
      };
      ws.onclose = (event) => {
        clearInterval(ping);
        if (stopped || socket.current !== ws) return;
        if (event.code === 4404) return setConnection("gone");
        if (event.code === 4403) return setConnection("refused");
        setConnection("retrying");
        timer = setTimeout(connect, Math.min(500 * 2 ** tries++, 8000));
      };
    };
    connect();
    return () => { stopped = true; clearTimeout(timer); clearInterval(ping); socket.current?.close(); };
  }, [code, role, secret]);

  const send = useCallback((type: string) => {
    if (socket.current?.readyState === 1) socket.current.send(JSON.stringify({ type }));
  }, []);

  return { state, teacher, log, connection, send, micGranted, micKey };
}
