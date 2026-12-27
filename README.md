# Lost in Saigon

**One phone, one projector, 45 students, and everybody has to speak.**

Ben, an AI backpacker, is lost in central Saigon. Students pass one phone around and guide him in English. He only moves when they make him understand. Say "left" when you mean "right" and he walks the wrong way in front of the whole class.

Built for the Agora Edtech Sprint (HCM).

- **Play:** _live link added after deploy_
- **Video:** _added after recording_

![The projector screen: Ben has just reached the Central Post Office](docs/projector.png)

_The class names shown are sample data._

## Try it in 60 seconds

1. Open the live link and press **Play solo**. No sign-up.
2. Headphones help. Hold the button (or the spacebar) and say: _"Turn left and go four blocks."_
3. Answer Ben's two questions at the market.
4. No microphone? Type instead. It is the same game.

**With a class:** press **Run a class**, paste nicknames, open the projector page on the big screen, and scan the QR code with one phone.

## How it works

```mermaid
flowchart LR
  Phone["Phone: hold to talk"] -- audio --> Agora["Agora agent<br/>speech to text, text to speech"]
  Agora -- transcript --> Parser["Parser<br/>rules first, Claude if unclear"]
  subgraph Server["One FastAPI server"]
    Parser -- steps --> Engine["engine.py<br/>the only code that moves Ben"]
    Engine -- result --> Line["Ben's line<br/>Claude, or a written line"]
  end
  Line -- streamed text --> Agora
  Agora -- Ben's voice --> Projector
  Engine -- WebSocket --> Projector["Projector, phone, teacher, debug"]
```

**The language model never moves Ben.** It turns unclear speech into steps and writes his jokes. A small, tested engine decides what happens. Open `/debug/<room>` during a game to see speech, steps, engine result and Ben's line, with timings.

| Page | For |
|---|---|
| `/solo` | One player, one browser |
| `/teacher` | Create a class; skip, undo, pause, type for a student; who has spoken; phrases to reteach; CSV |
| `/projector/<room>` | Map, captions, next speaker, team scores |
| `/mic/<room>` | The one phone that is passed around |
| `/debug/<room>` | Live engine log |

**Rush Hour:** for 45 seconds one captain guides Ben while the other team shouts wrong directions. A new Agora agent starts with speaker lock on and latches on to the captain's voice.

**A new city is one file:** [`server/app/map.json`](server/app/map.json) holds the streets, landmarks, missions and challenges.

## Run it yourself

Needs Python 3.13 and Node 22.

```bash
cd web && npm ci && npm run build && cd ..
cp .env.example server/.env        # leave it empty to play by typing
cd server && pip install -r requirements-dev.txt
uvicorn app.main:app --port 8000   # open http://localhost:8000
python -m pytest                   # tests need no keys
```

Voice also needs an Agora App ID and Certificate, plus a public https address in `CUSTOM_LLM_BASE_URL` so that Agora can reach the server.

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/Bhavya-Dhoot/Edtech)

Run **one instance only**. Rooms live in memory.

## Privacy

- We never record or store audio. No voiceprints.
- Nicknames only. No accounts, emails, photos or ages.
- Speech is processed live by Agora, Deepgram, MiniMax and Anthropic.
- Transcripts stay in memory and are deleted with the room, or two hours after the last activity.
- Before use with children: review each provider's terms and local law, and get parental consent.

## Known limits

- Speaker lock is an Agora beta feature. We have not yet measured how often it holds, so we make no claim about it.
- Normal play uses hold-to-talk, because a phone cannot cancel the projector's sound.
- A server restart ends live games.
- The map is stylised and not to scale.
- No pronunciation scoring, and no claim yet about learning results.
- Voice is capped (3 games at once, 4 minutes solo, 60 minutes a day). After that, the game continues by typing.

## Credits

| Tool | Used for |
|---|---|
| [Agora](https://www.agora.io) Conversational AI and RTC | Live voice, speaker lock |
| Agora recipes [custom LLM](https://github.com/AgoraIO-Conversational-AI/recipe-agent-custom-llm) and [voiceprint](https://github.com/AgoraIO-Conversational-AI/recipe-agent-voiceprint) (MIT) | Starting point for the agent settings |
| [Deepgram](https://deepgram.com) nova-3 | Speech to text, through Agora |
| [MiniMax](https://www.minimax.io) speech 2.6 turbo | Ben's voice, through Agora |
| [Claude](https://www.anthropic.com) Haiku 5.5 | Reads unclear sentences, writes Ben's lines |
| [FastAPI](https://fastapi.tiangolo.com), [Uvicorn](https://www.uvicorn.org) | Game server |
| [Next.js](https://nextjs.org), [React](https://react.dev), [Tailwind CSS](https://tailwindcss.com), [Motion](https://motion.dev) | Website and animation |
| [qrcode.react](https://github.com/zpao/qrcode.react) | Join codes |
| [Be Vietnam Pro](https://github.com/bettergui/BeVietnamPro) | Typeface (SIL OFL) |
| [Render](https://render.com) | Hosting |
| [Claude Code](https://claude.com/claude-code) | Helped write the code and documents |

Ben, the map, the landmarks and the sound effects were made for this game.
