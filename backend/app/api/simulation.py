import json
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import require_roles
from app.core.database import get_db
from app.models.simulation import SimulationEvent, SimulationSeatState, SimulationSession
from app.models.users import User
from app.schemas import SimSessionCreateIn
from app.services.simulation_service import (
    apply_occupancy_simulation,
    compare_seat_viewing_angles,
    create_simulation_session,
    reset_simulation_session,
    run_concurrent_stress_test,
    simulate_dynamic_pricing,
    step_live_booking_simulation,
)
from app.services.ws_manager import ws_manager

router = APIRouter(prefix="/api/simulation", tags=["simulation"])


class StepSimIn(BaseModel):
    num_customers: int = 8
    conflict_probability: float = 0.28
    conversion_rate: float = 0.72


class StressTestIn(BaseModel):
    target_seat_id: int
    concurrent_users: int = 12


class OccupancySimIn(BaseModel):
    target_occupancy_pct: float = 65.0
    pattern: str = "CENTER_OUT"


class PricingSimIn(BaseModel):
    layout_version_id: int
    occupancy_pct: float = 50.0
    hours_before_show: float = 4.0
    is_weekend: bool = True
    demand_pricing_enabled: bool = True
    show_multiplier: float = 1.0


class ViewingCompareIn(BaseModel):
    layout_version_id: int
    seat_ids: list[int]


@router.get("/sessions")
def list_sessions(
    _admin: User = Depends(require_roles("ADMIN", "BOOKING_OPERATOR")),
    db: Session = Depends(get_db),
):
    sessions = db.scalars(select(SimulationSession).order_by(SimulationSession.created_at.desc()).limit(20)).all()
    return [
        {
            "id": s.id,
            "name": s.name,
            "mode": s.mode,
            "layout_version_id": s.layout_version_id,
            "show_id": s.show_id,
            "status": s.status,
            "metrics": json.loads(s.metrics_json or "{}"),
            "created_at": s.created_at.isoformat(),
        }
        for s in sessions
    ]


@router.post("/sessions", status_code=201)
def create_session(
    body: SimSessionCreateIn,
    admin: User = Depends(require_roles("ADMIN", "BOOKING_OPERATOR")),
    db: Session = Depends(get_db),
):
    try:
        s = create_simulation_session(
            db=db,
            name=body.name,
            mode=body.mode,
            layout_version_id=body.layout_version_id,
            config=body.config,
            show_id=body.show_id,
            created_by_id=admin.id,
        )
    except ValueError as err:
        raise HTTPException(status_code=404, detail=str(err))
    return {
        "id": s.id,
        "name": s.name,
        "mode": s.mode,
        "layout_version_id": s.layout_version_id,
        "metrics": json.loads(s.metrics_json or "{}"),
    }


@router.get("/sessions/{session_id}")
def get_session(
    session_id: int,
    _admin: User = Depends(require_roles("ADMIN", "BOOKING_OPERATOR")),
    db: Session = Depends(get_db),
):
    s = db.get(SimulationSession, session_id)
    if not s:
        raise HTTPException(status_code=404, detail="Simulation session not found.")
    states = db.scalars(select(SimulationSeatState).where(SimulationSeatState.session_id == session_id)).all()
    events = db.scalars(
        select(SimulationEvent).where(SimulationEvent.session_id == session_id).order_by(SimulationEvent.id.desc()).limit(40)
    ).all()
    return {
        "id": s.id,
        "name": s.name,
        "mode": s.mode,
        "layout_version_id": s.layout_version_id,
        "metrics": json.loads(s.metrics_json or "{}"),
        "seat_states": [{"seat_id": st.seat_id, "status": st.status, "holder_label": st.holder_label} for st in states],
        "events": [
            {
                "id": e.id,
                "event_type": e.event_type,
                "actor_label": e.actor_label,
                "seat_code": e.seat_code,
                "outcome": e.outcome,
                "details": json.loads(e.details_json or "{}"),
                "created_at": e.created_at.isoformat(),
            }
            for e in events
        ],
    }


@router.post("/sessions/{session_id}/step")
async def step_session(
    session_id: int,
    body: StepSimIn,
    _admin: User = Depends(require_roles("ADMIN", "BOOKING_OPERATOR")),
    db: Session = Depends(get_db),
):
    try:
        res = step_live_booking_simulation(
            db,
            session_id=session_id,
            num_customers=body.num_customers,
            conflict_probability=body.conflict_probability,
            conversion_rate=body.conversion_rate,
        )
    except ValueError as err:
        raise HTTPException(status_code=404, detail=str(err))
    await ws_manager.broadcast_sim(session_id, {"event": "SIM_UPDATED", **res})
    return res


@router.post("/sessions/{session_id}/stress-test")
async def stress_test_session(
    session_id: int,
    body: StressTestIn,
    _admin: User = Depends(require_roles("ADMIN", "BOOKING_OPERATOR")),
    db: Session = Depends(get_db),
):
    try:
        res = run_concurrent_stress_test(
            db,
            session_id=session_id,
            target_seat_id=body.target_seat_id,
            concurrent_users=body.concurrent_users,
        )
    except ValueError as err:
        raise HTTPException(status_code=400, detail=str(err))
    await ws_manager.broadcast_sim(session_id, {"event": "STRESS_COMPLETED", **res})
    return res


@router.post("/sessions/{session_id}/occupancy")
async def occupancy_session(
    session_id: int,
    body: OccupancySimIn,
    _admin: User = Depends(require_roles("ADMIN", "BOOKING_OPERATOR")),
    db: Session = Depends(get_db),
):
    try:
        res = apply_occupancy_simulation(
            db, session_id=session_id, target_occupancy_pct=body.target_occupancy_pct, pattern=body.pattern
        )
    except ValueError as err:
        raise HTTPException(status_code=404, detail=str(err))
    await ws_manager.broadcast_sim(session_id, {"event": "SIM_UPDATED", **res})
    return res


@router.post("/sessions/{session_id}/reset")
async def reset_session_route(
    session_id: int,
    _admin: User = Depends(require_roles("ADMIN", "BOOKING_OPERATOR")),
    db: Session = Depends(get_db),
):
    try:
        s = reset_simulation_session(db, session_id)
    except ValueError as err:
        raise HTTPException(status_code=404, detail=str(err))
    await ws_manager.broadcast_sim(session_id, {"event": "SIM_RESET", "session_id": session_id})
    return {"reset": True, "session_id": s.id, "metrics": json.loads(s.metrics_json or "{}")}


@router.post("/pricing-preview")
def pricing_preview(
    body: PricingSimIn,
    _admin: User = Depends(require_roles("ADMIN", "BOOKING_OPERATOR")),
    db: Session = Depends(get_db),
):
    return simulate_dynamic_pricing(
        db=db,
        layout_version_id=body.layout_version_id,
        occupancy_pct=body.occupancy_pct,
        hours_before_show=body.hours_before_show,
        is_weekend=body.is_weekend,
        demand_pricing_enabled=body.demand_pricing_enabled,
        show_multiplier=body.show_multiplier,
    )


@router.post("/viewing-angles")
def viewing_angles_compare(
    body: ViewingCompareIn,
    db: Session = Depends(get_db),
):
    try:
        return {"seats": compare_seat_viewing_angles(db, body.layout_version_id, body.seat_ids)}
    except ValueError as err:
        raise HTTPException(status_code=404, detail=str(err))
