"""The server: sound goes in over a WebSocket, text and sound come out."""
import pytest
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

from src.server import app
from src.sound import say, silence

client = TestClient(app)


def test_health():
    assert client.get("/health").json() == {"status": "ok", "versions": 4}


def test_a_question_gets_its_text_and_its_sound():
    pcm = say("when does the library close on friday") + silence(1200)
    with client.websocket_connect("/ws?version=2") as ws:
        for i in range(0, len(pcm), 1000):          # any length of frame is fine
            ws.send_bytes(pcm[i:i + 1000])
        assert ws.receive_json() == {"at": 2840, "type": "heard",
                                     "text": "when does the library close on friday"}
        said = ws.receive_json()
        assert (said["type"], said["text"]) == ("say", "It closes at six on Friday.")
        assert said["at"] == 3210                   # 2,050 of question and 1,160 of silence
        assert len(ws.receive_bytes()) == 6 * 250 * 32


def test_a_version_that_does_not_exist_is_refused():
    with pytest.raises(WebSocketDisconnect), client.websocket_connect("/ws?version=7") as ws:
        ws.receive_json()
