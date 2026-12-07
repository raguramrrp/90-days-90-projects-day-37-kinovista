import asyncio
import json
from collections import defaultdict
from typing import Any
from fastapi import WebSocket


class ConnectionManager:
    def __init__(self) -> None:
        self._show_connections: dict[int, set[WebSocket]] = defaultdict(set)
        self._sim_connections: dict[int, set[WebSocket]] = defaultdict(set)
        self._lock = asyncio.Lock()

    async def connect_show(self, show_id: int, websocket: WebSocket) -> None:
        await websocket.accept()
        async with self._lock:
            self._show_connections[show_id].add(websocket)

    async def disconnect_show(self, show_id: int, websocket: WebSocket) -> None:
        async with self._lock:
            self._show_connections[show_id].discard(websocket)

    async def connect_sim(self, session_id: int, websocket: WebSocket) -> None:
        await websocket.accept()
        async with self._lock:
            self._sim_connections[session_id].add(websocket)

    async def disconnect_sim(self, session_id: int, websocket: WebSocket) -> None:
        async with self._lock:
            self._sim_connections[session_id].discard(websocket)

    async def broadcast_show(self, show_id: int, payload: dict[str, Any]) -> None:
        async with self._lock:
            targets = list(self._show_connections.get(show_id, set()))
        if not targets:
            return
        message = json.dumps(payload, default=str)
        dead: list[WebSocket] = []
        for ws in targets:
            try:
                await ws.send_text(message)
            except Exception:
                dead.append(ws)
        if dead:
            async with self._lock:
                for ws in dead:
                    self._show_connections[show_id].discard(ws)

    async def broadcast_sim(self, session_id: int, payload: dict[str, Any]) -> None:
        async with self._lock:
            targets = list(self._sim_connections.get(session_id, set()))
        if not targets:
            return
        message = json.dumps(payload, default=str)
        dead: list[WebSocket] = []
        for ws in targets:
            try:
                await ws.send_text(message)
            except Exception:
                dead.append(ws)
        if dead:
            async with self._lock:
                for ws in dead:
                    self._sim_connections[session_id].discard(ws)


ws_manager = ConnectionManager()
