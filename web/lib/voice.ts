import type { IAgoraRTCClient, IMicrophoneAudioTrack, IRemoteAudioTrack } from "agora-rtc-sdk-ng";
import type { AgoraToken } from "./types";

/** How long we keep sending silence after the button is released, so Agora hears that the sentence has ended. */
const SILENCE_AFTER_RELEASE_MS = 900;

/**
 * One connection to the Agora audio channel.
 * The phone speaks and does not play Ben (the projector does). The projector only listens. Solo mode does both.
 */
export class VoiceChannel {
  private client: IAgoraRTCClient | null = null;
  private mic: IMicrophoneAudioTrack | null = null;
  private ben: IRemoteAudioTrack | null = null;
  private quiet = false;
  private talking = false;
  private muteTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(private fetchToken: () => Promise<AgoraToken>, private role: { speak: boolean; listen: boolean }) {}

  async join() {
    const { default: Agora } = await import("agora-rtc-sdk-ng");
    Agora.setLogLevel(3);
    // Ask for the microphone first: this must follow the tap that started us.
    if (this.role.speak) this.mic = await Agora.createMicrophoneAudioTrack({ AEC: true, ANS: true, AGC: true });
    try {
      const pass = await this.fetchToken();
      const client = (this.client = Agora.createClient({ mode: "rtc", codec: "vp8" }));
      client.on("token-privilege-will-expire", async () => client.renewToken((await this.fetchToken()).token));
      if (this.role.listen) {
        client.on("user-published", async (user, media) => {
          if (media !== "audio") return;
          this.ben = await client.subscribe(user, "audio");
          this.ben.setVolume(this.quiet ? 0 : 100);
          this.ben.play();
        });
        client.on("user-unpublished", () => { this.ben = null; });
      }
      await client.join(pass.appId, pass.channel, pass.token, pass.uid);
      if (this.mic) {
        this.mic.setVolume(0);
        await client.publish(this.mic);
        await this.mic.setMuted(true);
      }
    } catch (error) {
      await this.leave();
      throw error;
    }
  }

  async startTalking() {
    this.talking = true;
    clearTimeout(this.muteTimer);
    if (!this.mic) return;
    await this.mic.setMuted(false);
    if (this.talking) this.mic.setVolume(100);
  }

  stopTalking() {
    this.talking = false;
    this.mic?.setVolume(0);
    clearTimeout(this.muteTimer);
    this.muteTimer = setTimeout(() => { if (!this.talking) void this.mic?.setMuted(true); }, SILENCE_AFTER_RELEASE_MS);
  }

  /** Lower Ben while a student speaks, so the phone does not hear him. */
  duck(quiet: boolean) {
    this.quiet = quiet;
    this.ben?.setVolume(quiet ? 0 : 100);
  }

  async leave() {
    clearTimeout(this.muteTimer);
    this.mic?.close();
    this.mic = this.ben = null;
    const client = this.client;
    this.client = null;
    client?.removeAllListeners();
    await client?.leave().catch(() => {});
  }
}

/** Plain words for the ways a microphone can fail. */
export function micProblem(error: unknown): string {
  const text = `${(error as { code?: string })?.code ?? ""} ${(error as Error)?.message ?? error}`;
  if (/PERMISSION_DENIED|NotAllowed/i.test(text)) return "The microphone is blocked. Allow it in your browser settings, or type instead.";
  if (/DEVICE_NOT_FOUND|NotFound/i.test(text)) return "No microphone found. You can type instead.";
  if (/NOT_READABLE|NotReadable/i.test(text)) return "Another app is using the microphone. Close it, or type instead.";
  return "The voice connection did not work. You can type instead.";
}
