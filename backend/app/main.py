import asyncio
from contextlib import asynccontextmanager
from pathlib import Path
from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from app.api import analytics, auditoriums, auth, bookings, movies, pricing, shows, simulation
from app.core.config import BASE_DIR, get_settings
from app.core.database import Base, SessionLocal, engine
from app.services.booking_service import expire_stale_locks
from app.services.seed_service import seed_initial_data
from app.services.ws_manager import ws_manager

settings = get_settings()


async def _lock_reaper_loop() -> None:
    while True:
        try:
            await asyncio.sleep(15)
            db = SessionLocal()
            try:
                released_map = expire_stale_locks(db)
                if released_map:
                    db.commit()
                    for show_id, seat_ids in released_map.items():
                        await ws_manager.broadcast_show(
                            show_id,
                            {"event": "LOCK_EXPIRED", "show_id": show_id, "seat_ids": seat_ids},
                        )
            finally:
                db.rollback()
                db.close()
        except asyncio.CancelledError:
            break
        except Exception:
            pass


@asynccontextmanager
async def lifespan(_app: FastAPI):
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        seed_initial_data(db)
    finally:
        db.close()
    reaper_task = asyncio.create_task(_lock_reaper_loop())
    try:
        yield
    finally:
        reaper_task.cancel()
        try:
            await reaper_task
        except asyncio.CancelledError:
            pass


app = FastAPI(
    title="KinoVista 3D API",
    version="1.0.0",
    description="Realistic 3D Cinema Auditorium Ticketing, Layout Editor & Simulation Platform",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router)
app.include_router(movies.router)
app.include_router(auditoriums.router)
app.include_router(shows.router)
app.include_router(bookings.router)
app.include_router(pricing.router)
app.include_router(analytics.router)
app.include_router(simulation.router)

uploads_dir = Path(settings.UPLOAD_DIR)
uploads_dir.mkdir(parents=True, exist_ok=True)
app.mount("/uploads", StaticFiles(directory=str(uploads_dir)), name="uploads")

posters_dir = BASE_DIR / "frontend" / "public" / "posters"
posters_dir.mkdir(parents=True, exist_ok=True)
app.mount("/posters", StaticFiles(directory=str(posters_dir)), name="posters")


@app.get("/api/health")
def health():
    return {
        "status": "ok",
        "app": settings.APP_NAME,
        "razorpay_test_mode": settings.razorpay_configured,
        "payment_mode": "RAZORPAY_TEST" if settings.razorpay_configured else "PAYMENT_SIMULATION",
        "seat_lock_ttl_seconds": settings.SEAT_LOCK_TTL_SECONDS,
    }


@app.websocket("/ws/shows/{show_id}")
async def ws_show_updates(websocket: WebSocket, show_id: int):
    await ws_manager.connect_show(show_id, websocket)
    try:
        while True:
            await websocket.receive_text()
    except WebSocketDisconnect:
        await ws_manager.disconnect_show(show_id, websocket)


@app.websocket("/ws/simulation/{session_id}")
async def ws_sim_updates(websocket: WebSocket, session_id: int):
    await ws_manager.connect_sim(session_id, websocket)
    try:
        while True:
            await websocket.receive_text()
    except WebSocketDisconnect:
        await ws_manager.disconnect_sim(session_id, websocket)
