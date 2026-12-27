"use client";
import { useState } from "react";

export function TypeBox({ onSend, busy, placeholder, label = "Type instead" }: { onSend: (text: string) => Promise<boolean>; busy?: boolean; placeholder: string; label?: string }) {
  const [text, setText] = useState("");
  return (
    <form onSubmit={async (e) => { e.preventDefault(); const t = text.trim(); if (t && !busy && (await onSend(t))) setText((now) => (now.trim() === t ? "" : now)); }}>
      <label className="text-sm font-bold">{label}
        <span className="mt-1 flex gap-2">
          <input className="field font-normal" value={text} maxLength={200} onChange={(e) => setText(e.target.value)} placeholder={placeholder} autoComplete="off" enterKeyHint="send" />
          <button className="btn-main shrink-0 whitespace-nowrap" disabled={busy || !text.trim()}>Say it</button>
        </span>
      </label>
    </form>
  );
}
