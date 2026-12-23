"""The lab as a server: sound in over a WebSocket, text and sound out.

The caller sends the microphone all the time, also when nobody speaks: that sound is
the clock of the call. Frames of any length are fine, 16,000 samples a second,
16 bits each, one channel.

Out go text frames with JSON ({"type": "heard" | "say" | "stop", "at": ms, ...}).
After each "say" follows one binary frame with its sound.

    uvicorn src.server:app --port 8201
"""

from __future__ import annotations

from fastapi import FastAPI, WebSocket, WebSocketDisconnect

from .call import VERSIONS, Call
from .sound import CHUNK

app = FastAPI(title="voice-assistant")


@app.get("/health")
def health() -> dict:
    return {"status": "ok", "versions": len(VERSIONS)}


@app.websocket("/ws")
async def talk(socket: WebSocket, version: int = 3) -> None:
    if not 0 <= version < len(VERSIONS):
        await socket.close(code=1008, reason="version is 0, 1, 2 or 3")
        return
    await socket.accept()
    call, rest = Call(version), b""
    try:
        while True:
            rest += await socket.receive_bytes()
            while len(rest) >= CHUNK:
                chunk, rest = rest[:CHUNK], rest[CHUNK:]
                for event in call.feed(chunk):
                    sound = event.pop("sound", None)
                    await socket.send_json(event)
                    if sound is not None:
                        await socket.send_bytes(sound)
    except WebSocketDisconnect:
        pass
