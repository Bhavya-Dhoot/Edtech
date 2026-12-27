"""Agora: tokens and the life of one Conversational AI agent. Adapted from Agora's
recipe-agent-custom-llm (custom LLM agent) and recipe-agent-voiceprint (speaker lock)."""
import logging
import os
import time

log = logging.getLogger("uvicorn.error")

AGENT_UID, PHONE_UID, PROJECTOR_UID = 1001, 2001, 3001


def env_int(name: str, default: int) -> int:
    try:
        return int(os.getenv(name) or default)
    except ValueError:
        return default


class Voice:
    """Knows whether voice may be used, and keeps the minutes inside the budget."""

    def __init__(self):
        self.app_id = os.getenv("AGORA_APP_ID", "")
        self.certificate = os.getenv("AGORA_APP_CERTIFICATE", "")
        self.base_url = (os.getenv("CUSTOM_LLM_BASE_URL") or os.getenv("RENDER_EXTERNAL_URL") or "").rstrip("/")
        self.api_key = os.getenv("CUSTOM_LLM_API_KEY", "")
        self.switched_on = os.getenv("VOICE_ENABLED", "true").lower() not in ("false", "0", "no", "off")
        self.max_agents = env_int("MAX_LIVE_AGENTS", 3)
        self.daily_seconds = env_int("DAILY_AGENT_MINUTES", 60) * 60
        self._live: dict = {}          # agent name -> start time
        self._used = 0.0
        self._day = self._today()
        self._client = None

    @staticmethod
    def _today():
        return time.strftime("%Y-%m-%d", time.gmtime())

    @property
    def configured(self) -> bool:
        return bool(self.switched_on and self.app_id and self.certificate and self.api_key
                    and self.base_url.startswith("https://"))

    def used_today(self) -> float:
        now = time.time()
        if self._day != self._today():
            self._day, self._used = self._today(), 0.0
            self._live = {k: now for k in self._live}
        return self._used + sum(now - t for t in self._live.values())

    def why_not(self):
        """None if an agent may start now, or the reason in plain words."""
        if not self.configured:
            return "Voice is not set up on this server."
        if self.used_today() >= self.daily_seconds:
            return "Today's voice minutes are used up."
        if len(self._live) >= self.max_agents:
            return "All voice lines are busy right now."
        return None

    def over_budget(self) -> bool:
        return self.used_today() >= self.daily_seconds

    def reserve(self, name: str):
        self._live[name] = time.time()

    def release(self, name: str):
        started = self._live.pop(name, None)
        if started:
            self._used += time.time() - started

    def token(self, channel: str, uid: int, publish: bool) -> dict:
        from agora_agent.agentkit.token import ROLE_PUBLISHER, ROLE_SUBSCRIBER, generate_rtc_token
        token = generate_rtc_token(self.app_id, self.certificate, channel, uid,
                                   ROLE_PUBLISHER if publish else ROLE_SUBSCRIBER, 2 * 3600)
        return {"appId": self.app_id, "token": token, "channel": channel, "uid": uid}

    def build(self, *, code: str, channel: str, epoch: int, lock: bool, greeting: str | None):
        from agora_agent import Area, AsyncAgora
        from agora_agent.agentkit import Agent
        from agora_agent.agentkit.vendors import CustomLLM, DeepgramSTT, MiniMaxTTS

        if self._client is None:
            area = getattr(Area, os.getenv("AGORA_AREA", "US").upper(), Area.US)
            self._client = AsyncAgora(area=area, app_id=self.app_id, app_certificate=self.certificate)
        options = {"greeting": greeting} if greeting else {}
        llm_options = {"greeting_message": greeting} if greeting else {}
        features = {"enable_rtm": True}
        if lock:
            features["enable_sal"] = True
            options["sal"] = {"sal_mode": "locking"}
        agent = Agent(
            client=self._client,
            instructions="You are Ben, a lost backpacker.",   # the game server ignores this and uses its own
            max_history=6,
            turn_detection={"config": {
                "speech_threshold": 0.5,
                "start_of_speech": {"mode": "vad", "vad_config": {
                    "interrupt_duration_ms": 160, "prefix_padding_ms": 300}},
                "end_of_speech": {"mode": "vad", "vad_config": {
                    "silence_duration_ms": env_int("END_OF_SPEECH_MS", 480)}},
            }},
            advanced_features=features,
            parameters={"audio_scenario": "chorus", "data_channel": "rtm",
                        "enable_error_message": True, "enable_metrics": True},
            **options,
        )
        agent = (
            agent
            .with_stt(DeepgramSTT(model="nova-3", language="en"))
            .with_llm(CustomLLM(
                base_url=f"{self.base_url}/llm/{code}/{epoch}/chat/completions",
                api_key=self.api_key, model="lost-in-saigon", max_history=6, **llm_options))
            .with_tts(MiniMaxTTS(model="speech_2_6_turbo",
                                 voice_id=os.getenv("VOICE_ID") or "English_FriendlyPerson"))
        )
        return agent.create_async_session(
            channel=channel, agent_uid=str(AGENT_UID), remote_uids=[str(PHONE_UID)],
            name=f"ben-{code}-{epoch}-{int(time.time())}", enable_string_uid=False,
            idle_timeout=60, expires_in=3600)

    async def start(self, **kwargs):
        """Returns a session with say(), interrupt() and stop()."""
        session = self.build(**kwargs)
        await session.start()
        return session
