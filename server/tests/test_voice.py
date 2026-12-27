"""The exact request we send to Agora, built by the real SDK. No network and no minutes used."""
import asyncio
import json

import pytest

from app.voice import Voice


@pytest.fixture
def voice(monkeypatch):
    for k, v in {"AGORA_APP_ID": "a" * 32, "AGORA_APP_CERTIFICATE": "b" * 32,
                 "CUSTOM_LLM_BASE_URL": "https://ben.example", "CUSTOM_LLM_API_KEY": "secret-key"}.items():
        monkeypatch.setenv(k, v)
    return Voice()


def start_body(voice, **kwargs):
    session = voice.build(code="ABCD", channel="saigon-ABCD", epoch=3, **kwargs)
    sent = {}

    class FakeAgents:
        async def start(self, app_id, **body):
            sent.update(body, app_id=app_id)
            return type("R", (), {"agent_id": "agent-1"})()

    session._bind_session_clients = lambda *a, **k: None
    session._agents = FakeAgents()
    asyncio.run(session.start())
    props = sent["properties"]
    return sent, json.loads(json.dumps(props if isinstance(props, dict) else props.dict(exclude_none=True), default=str))


def test_relay_agent(voice):
    sent, p = start_body(voice, lock=False, greeting="Hello?")
    assert p["llm"]["url"] == "https://ben.example/llm/ABCD/3/chat/completions"
    assert p["llm"]["vendor"] == "custom" and p["llm"]["api_key"] == "secret-key"
    assert p["llm"]["greeting_message"] == "Hello?"
    assert p["remote_rtc_uids"] == ["2001"] and p["agent_rtc_uid"] == "1001"
    assert p["idle_timeout"] == 60
    assert not p.get("sal") and not p["advanced_features"].get("enable_sal")
    assert sent["name"].startswith("ben-ABCD-3")
    assert "deepgram_nova_3" in sent["preset"] and "minimax_speech_2_6_turbo" in sent["preset"]


def test_rush_agent_uses_speaker_lock_and_stays_silent(voice):
    _, p = start_body(voice, lock=True, greeting=None)
    assert p["sal"] == {"sal_mode": "locking"}
    assert p["advanced_features"]["enable_sal"] is True
    assert not p["llm"].get("greeting_message")


def test_budget_and_kill_switch(voice, monkeypatch):
    assert voice.why_not() is None
    for i in range(3):
        voice.reserve(f"a{i}")
    assert "busy" in voice.why_not()
    voice.release("a0")
    voice._used = voice.daily_seconds
    assert "used up" in voice.why_not()
    monkeypatch.setenv("VOICE_ENABLED", "false")
    assert Voice().why_not()


def test_projector_token_cannot_publish(voice):
    assert voice.token("c", 3001, False)["token"] != voice.token("c", 3001, True)["token"]
