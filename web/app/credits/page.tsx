import { Logo } from "@/components/Bits";

const TOOLS: [string, string, string][] = [
  ["Agora Conversational AI and Real-Time Communication", "live voice and speaker lock", "https://www.agora.io"],
  ["Agora recipes: custom LLM and speaker lock", "starting point for the voice agent code (MIT)", "https://github.com/AgoraIO-Conversational-AI"],
  ["Deepgram nova-3", "speech to text, through Agora", "https://deepgram.com"],
  ["MiniMax speech 2.6 turbo", "Ben's voice, through Agora", "https://www.minimax.io"],
  ["Claude by Anthropic", "reads unclear sentences and writes Ben's jokes", "https://www.anthropic.com"],
  ["FastAPI and Uvicorn", "game server", "https://fastapi.tiangolo.com"],
  ["Next.js, React and Tailwind CSS", "website", "https://nextjs.org"],
  ["Motion (framer-motion)", "Ben's movement", "https://motion.dev"],
  ["qrcode.react", "join codes", "https://github.com/zpao/qrcode.react"],
  ["Be Vietnam Pro", "typeface (SIL Open Font License)", "https://github.com/bettergui/BeVietnamPro"],
  ["Claude Code", "helped write the code", "https://claude.com/claude-code"],
];

export default function Credits() {
  return (
    <main className="mx-auto max-w-3xl space-y-6 p-5"><Logo />
      <h1 className="text-3xl font-extrabold">Credits and privacy</h1>
      <section className="panel space-y-2 p-5"><h2 className="text-xl font-bold">Privacy</h2>
        <ul className="list-disc space-y-1 pl-5">
          <li>We never record or store audio.</li>
          <li>Speech is processed live by Agora, Deepgram, MiniMax and Anthropic so that Ben can understand and answer.</li>
          <li>We ask for nicknames only. There are no accounts, emails, photos or ages.</li>
          <li>Transcripts stay in the server&apos;s memory and are deleted with the room, or two hours after the last activity.</li>
          <li>This is a prototype. Schools should review each provider&apos;s terms and get parental consent before using it with children.</li>
        </ul></section>
      <section className="panel space-y-3 p-5"><h2 className="text-xl font-bold">Built with</h2>
        <ul className="space-y-2">{TOOLS.map(([name, what, url]) => <li key={name}><a className="font-semibold underline underline-offset-4" href={url}>{name}</a>: {what}</li>)}</ul>
        <p>Ben, the map, the landmarks and the sound effects were made for this game. The map is stylised and not to scale.</p></section>
    </main>
  );
}
