import json
import random
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from typing import Any, Optional
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload, sessionmaker

from app.core.database import atomic_write_tx
from app.models.cinema import AuditoriumLayoutVersion, Seat, SeatingSection
from app.models.pricing import PricingRule
from app.models.simulation import SimulationEvent, SimulationSeatState, SimulationSession
from app.services.pricing_service import compute_dynamic_price
from app.services.recommendation_service import score_seat_geometry


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def create_simulation_session(
    db: Session,
    name: str,
    mode: str,
    layout_version_id: int,
    config: dict[str, Any],
    show_id: Optional[int] = None,
    created_by_id: Optional[int] = None,
) -> SimulationSession:
    layout = db.get(AuditoriumLayoutVersion, layout_version_id)
    if not layout:
        raise ValueError("Layout version not found")

    initial_metrics = {
        "total_requests": 0,
        "successful_locks": 0,
        "conflicted_requests": 0,
        "expired_locks": 0,
        "successful_bookings": 0,
        "failed_transactions": 0,
        "occupancy_pct": 0.0,
    }
    session = SimulationSession(
        name=name,
        mode=mode,
        show_id=show_id,
        layout_version_id=layout_version_id,
        config_json=json.dumps(config),
        metrics_json=json.dumps(initial_metrics),
        status="ACTIVE",
        created_by_id=created_by_id,
    )
    db.add(session)
    db.flush()

    seats = db.scalars(select(Seat).where(Seat.layout_version_id == layout_version_id)).all()
    for seat in seats:
        db.add(
            SimulationSeatState(
                session_id=session.id,
                seat_id=seat.id,
                status="AVAILABLE",
                holder_label="",
            )
        )
    db.commit()
    db.refresh(session)
    return session


def reset_simulation_session(db: Session, session_id: int) -> SimulationSession:
    session = db.get(SimulationSession, session_id)
    if not session:
        raise ValueError("Simulation session not found")

    states = db.scalars(
        select(SimulationSeatState).where(SimulationSeatState.session_id == session_id)
    ).all()
    for st in states:
        st.status = "AVAILABLE"
        st.holder_label = ""
        st.expires_at = None

    for ev in list(session.events):
        db.delete(ev)

    session.metrics_json = json.dumps({
        "total_requests": 0,
        "successful_locks": 0,
        "conflicted_requests": 0,
        "expired_locks": 0,
        "successful_bookings": 0,
        "failed_transactions": 0,
        "occupancy_pct": 0.0,
    })
    session.status = "ACTIVE"
    db.commit()
    db.refresh(session)
    return session


def step_live_booking_simulation(
    db: Session,
    session_id: int,
    num_customers: int = 8,
    conflict_probability: float = 0.25,
    conversion_rate: float = 0.7,
) -> dict[str, Any]:
    session = db.get(SimulationSession, session_id)
    if not session:
        raise ValueError("Simulation session not found")

    now = _utcnow()
    metrics = json.loads(session.metrics_json or "{}")
    states = db.scalars(
        select(SimulationSeatState).where(SimulationSeatState.session_id == session_id)
    ).all()
    seats = db.scalars(
        select(Seat).options(joinedload(Seat.coordinate)).where(Seat.layout_version_id == session.layout_version_id)
    ).all()
    seat_by_id = {s.id: s for s in seats}
    state_by_seat = {st.seat_id: st for st in states}

    # 1. Expire old simulation locks
    expired_now = 0
    for st in states:
        if st.status == "LOCKED" and st.expires_at and st.expires_at.replace(tzinfo=timezone.utc) <= now:
            st.status = "AVAILABLE"
            st.holder_label = ""
            st.expires_at = None
            expired_now += 1
            s = seat_by_id.get(st.seat_id)
            db.add(
                SimulationEvent(
                    session_id=session_id,
                    event_type="LOCK_EXPIRED",
                    actor_label="SystemTimer",
                    seat_id=st.seat_id,
                    seat_code=s.seat_code if s else "",
                    outcome="EXPIRED",
                    details_json="{}",
                )
            )
    metrics["expired_locks"] = metrics.get("expired_locks", 0) + expired_now

    # 2. Convert or fail some existing active locks
    for st in states:
        if st.status == "LOCKED" and random.random() < 0.55:
            s = seat_by_id.get(st.seat_id)
            if random.random() < conversion_rate:
                st.status = "BOOKED"
                st.expires_at = None
                metrics["successful_bookings"] = metrics.get("successful_bookings", 0) + 1
                db.add(
                    SimulationEvent(
                        session_id=session_id,
                        event_type="BOOKING_CONFIRMED",
                        actor_label=st.holder_label,
                        seat_id=st.seat_id,
                        seat_code=s.seat_code if s else "",
                        outcome="CONFIRMED",
                        details_json="{}",
                    )
                )
            else:
                st.status = "AVAILABLE"
                st.holder_label = ""
                st.expires_at = None
                metrics["failed_transactions"] = metrics.get("failed_transactions", 0) + 1
                db.add(
                    SimulationEvent(
                        session_id=session_id,
                        event_type="PAYMENT_FAILED",
                        actor_label=st.holder_label or "SimGuest",
                        seat_id=st.seat_id,
                        seat_code=s.seat_code if s else "",
                        outcome="ROLLED_BACK",
                        details_json="{}",
                    )
                )

    # 3. Simulate N new customer attempts
    center_seats = [s for s in seats if s.block_name == "CENTER"]
    all_available = [st.seat_id for st in states if st.status == "AVAILABLE"]
    hot_pool = [s.id for s in center_seats] or [s.id for s in seats]

    for i in range(num_customers):
        actor = f"SimGuest-{random.randint(100, 999)}"
        metrics["total_requests"] = metrics.get("total_requests", 0) + 1
        # Either target hot center seats (which can trigger contention) or an available seat
        if random.random() < conflict_probability and hot_pool:
            target_id = random.choice(hot_pool)
        elif all_available:
            target_id = random.choice(all_available)
        else:
            break

        st = state_by_seat[target_id]
        s = seat_by_id[target_id]
        if st.status == "AVAILABLE":
            st.status = "LOCKED"
            st.holder_label = actor
            st.expires_at = now + timedelta(seconds=20)
            if target_id in all_available:
                all_available.remove(target_id)
            metrics["successful_locks"] = metrics.get("successful_locks", 0) + 1
            db.add(
                SimulationEvent(
                    session_id=session_id,
                    event_type="LOCK_ACQUIRED",
                    actor_label=actor,
                    seat_id=target_id,
                    seat_code=s.seat_code,
                    outcome="LOCKED",
                    details_json=json.dumps({"category": s.category}),
                )
            )
        else:
            metrics["conflicted_requests"] = metrics.get("conflicted_requests", 0) + 1
            db.add(
                SimulationEvent(
                    session_id=session_id,
                    event_type="LOCK_CONFLICT",
                    actor_label=actor,
                    seat_id=target_id,
                    seat_code=s.seat_code,
                    outcome="CONFLICT",
                    details_json=json.dumps({"held_by": st.holder_label, "current_status": st.status}),
                )
            )

    total_seats = len(states) or 1
    occupied = sum(1 for st in states if st.status in ("BOOKED", "LOCKED"))
    metrics["occupancy_pct"] = round(occupied / total_seats * 100.0, 2)
    session.metrics_json = json.dumps(metrics)
    db.commit()

    return {
        "session_id": session_id,
        "metrics": metrics,
        "seat_states": [{"seat_id": st.seat_id, "status": st.status, "holder_label": st.holder_label} for st in states],
    }


def run_concurrent_stress_test(
    db: Session,
    session_id: int,
    target_seat_id: int,
    concurrent_users: int = 12,
) -> dict[str, Any]:
    """
    Executes true parallel DB transactions from N worker threads competing for the same target seat
    in the isolated simulation table, proving atomic single-winner locking.
    """
    session = db.get(SimulationSession, session_id)
    if not session:
        raise ValueError("Simulation session not found")

    seat = db.get(Seat, target_seat_id)
    if not seat or seat.layout_version_id != session.layout_version_id:
        raise ValueError("Target seat does not belong to session layout")

    # Reset target seat to AVAILABLE first so the race is clean
    with atomic_write_tx(db):
        st = db.scalar(
            select(SimulationSeatState).where(
                SimulationSeatState.session_id == session_id,
                SimulationSeatState.seat_id == target_seat_id,
            )
        )
        if not st:
            raise ValueError("Simulation seat state not found")
        st.status = "AVAILABLE"
        st.holder_label = ""
        st.expires_at = None

    WorkerSession = sessionmaker(bind=db.get_bind(), autoflush=False, autocommit=False, expire_on_commit=False)

    def _attempt_claim(worker_idx: int) -> dict[str, Any]:
        actor = f"StressWorker-{worker_idx + 1}"
        local_db = WorkerSession()
        try:
            with atomic_write_tx(local_db):
                row_stmt = select(SimulationSeatState).where(
                    SimulationSeatState.session_id == session_id,
                    SimulationSeatState.seat_id == target_seat_id,
                )
                if local_db.bind and local_db.bind.dialect.name != "sqlite":
                    row_stmt = row_stmt.with_for_update()
                target_row = local_db.scalar(row_stmt)
                if target_row and target_row.status == "AVAILABLE":
                    target_row.status = "BOOKED"
                    target_row.holder_label = actor
                    local_db.add(
                        SimulationEvent(
                            session_id=session_id,
                            event_type="STRESS_CLAIM",
                            actor_label=actor,
                            seat_id=target_seat_id,
                            seat_code=seat.seat_code,
                            outcome="WINNER",
                            details_json="{}",
                        )
                    )
                    return {"actor": actor, "outcome": "WINNER"}
                else:
                    local_db.add(
                        SimulationEvent(
                            session_id=session_id,
                            event_type="STRESS_CLAIM",
                            actor_label=actor,
                            seat_id=target_seat_id,
                            seat_code=seat.seat_code,
                            outcome="CONFLICT",
                            details_json=json.dumps({"owner": target_row.holder_label if target_row else ""}),
                        )
                    )
                    return {"actor": actor, "outcome": "CONFLICT"}
        except Exception as exc:
            return {"actor": actor, "outcome": "FAILED", "error": str(exc)}
        finally:
            local_db.close()

    workers = max(2, min(40, concurrent_users))
    with ThreadPoolExecutor(max_workers=workers) as pool:
        results = list(pool.map(_attempt_claim, range(workers)))

    winners = [r for r in results if r["outcome"] == "WINNER"]
    conflicts = [r for r in results if r["outcome"] == "CONFLICT"]
    failed = [r for r in results if r["outcome"] == "FAILED"]

    # Update session metrics
    db.expire_all()
    session = db.get(SimulationSession, session_id)
    metrics = json.loads(session.metrics_json or "{}")
    metrics["total_requests"] = metrics.get("total_requests", 0) + len(results)
    metrics["successful_bookings"] = metrics.get("successful_bookings", 0) + len(winners)
    metrics["conflicted_requests"] = metrics.get("conflicted_requests", 0) + len(conflicts)
    metrics["failed_transactions"] = metrics.get("failed_transactions", 0) + len(failed)
    session.metrics_json = json.dumps(metrics)
    db.commit()

    return {
        "session_id": session_id,
        "target_seat_id": target_seat_id,
        "target_seat_code": seat.seat_code,
        "total_requests": len(results),
        "winners": len(winners),
        "winner_actor": winners[0]["actor"] if winners else None,
        "conflicts": len(conflicts),
        "failed": len(failed),
        "single_owner_verified": len(winners) == 1,
        "results": results,
    }


def apply_occupancy_simulation(
    db: Session,
    session_id: int,
    target_occupancy_pct: float,
    pattern: str = "CENTER_OUT",
) -> dict[str, Any]:
    session = db.get(SimulationSession, session_id)
    if not session:
        raise ValueError("Simulation session not found")

    states = db.scalars(
        select(SimulationSeatState).where(SimulationSeatState.session_id == session_id)
    ).all()
    seats = db.scalars(
        select(Seat).options(joinedload(Seat.coordinate)).where(Seat.layout_version_id == session.layout_version_id)
    ).all()
    seat_by_id = {s.id: s for s in seats}

    # Reset first
    for st in states:
        st.status = "AVAILABLE"
        st.holder_label = ""
        st.expires_at = None

    target_count = int(round(len(states) * max(0.0, min(100.0, target_occupancy_pct)) / 100.0))

    def _sort_key(st: SimulationSeatState):
        s = seat_by_id[st.seat_id]
        x = abs(s.coordinate.x) if s.coordinate else 0.0
        z = s.coordinate.z if s.coordinate else 0.0
        if pattern == "FRONT_TO_BACK":
            return (z, x)
        if pattern == "BACK_TO_FRONT":
            return (-z, x)
        if pattern == "RANDOM":
            return (random.random(), 0.0)
        # CENTER_OUT (sweet spot around middle-rear rows, center x)
        return (x * 1.4 + abs(z - 1.0) * 0.75, z)

    ordered = sorted(states, key=_sort_key)
    for idx, st in enumerate(ordered):
        if idx < target_count:
            st.status = "BOOKED"
            st.holder_label = f"OccPattern-{pattern}"

    db.add(
        SimulationEvent(
            session_id=session_id,
            event_type="OCCUPANCY_POPULATED",
            actor_label="AdminSimulator",
            outcome="OK",
            details_json=json.dumps({"target_pct": target_occupancy_pct, "pattern": pattern, "occupied": target_count}),
        )
    )
    metrics = json.loads(session.metrics_json or "{}")
    actual_pct = round((target_count / max(1, len(states))) * 100.0, 2)
    metrics["occupancy_pct"] = actual_pct
    metrics["successful_bookings"] = target_count
    session.metrics_json = json.dumps(metrics)
    db.commit()

    return {
        "session_id": session_id,
        "target_occupancy_pct": target_occupancy_pct,
        "actual_occupancy_pct": actual_pct,
        "occupied_seats": target_count,
        "total_seats": len(states),
        "pattern": pattern,
        "seat_states": [{"seat_id": st.seat_id, "status": st.status, "holder_label": st.holder_label} for st in states],
    }


def simulate_dynamic_pricing(
    db: Session,
    layout_version_id: int,
    occupancy_pct: float,
    hours_before_show: float,
    is_weekend: bool,
    demand_pricing_enabled: bool,
    show_multiplier: float = 1.0,
) -> dict[str, Any]:
    sections = db.scalars(
        select(SeatingSection).where(SeatingSection.layout_version_id == layout_version_id)
    ).all()
    rules = db.scalars(select(PricingRule).where(PricingRule.is_active.is_(True))).all()

    now = _utcnow()
    # Pick Friday (weekday=4) if weekend requested, else Tuesday (weekday=1)
    days_ahead = (4 - now.weekday()) % 7 if is_weekend else (1 - now.weekday()) % 7
    sim_start = now + timedelta(days=days_ahead, hours=hours_before_show)

    breakdown = []
    for sec in sorted(sections, key=lambda s: s.sort_order):
        dyn_price, applied = compute_dynamic_price(
            base_price=sec.base_price,
            category=sec.category,
            show_start_time=sim_start,
            occupancy_pct=occupancy_pct,
            rules=rules,
            show_multiplier=show_multiplier,
            demand_pricing_enabled=demand_pricing_enabled,
            now=now,
        )
        delta_pct = round(((dyn_price - sec.base_price) / max(1.0, sec.base_price)) * 100.0, 1)
        breakdown.append({
            "section_name": sec.name,
            "category": sec.category,
            "base_price": sec.base_price,
            "simulated_price": dyn_price,
            "delta_pct": delta_pct,
            "applied_rules": applied,
        })

    return {
        "occupancy_pct": occupancy_pct,
        "hours_before_show": hours_before_show,
        "is_weekend": is_weekend,
        "demand_pricing_enabled": demand_pricing_enabled,
        "show_multiplier": show_multiplier,
        "sections": breakdown,
    }


def compare_seat_viewing_angles(
    db: Session,
    layout_version_id: int,
    seat_ids: list[int],
) -> list[dict[str, Any]]:
    layout = db.get(AuditoriumLayoutVersion, layout_version_id)
    if not layout:
        raise ValueError("Layout version not found")

    seats = db.scalars(
        select(Seat)
        .options(joinedload(Seat.coordinate), joinedload(Seat.section))
        .where(Seat.layout_version_id == layout_version_id, Seat.id.in_(seat_ids))
    ).all()

    comparisons = []
    for s in seats:
        if not s.coordinate:
            continue
        geom = score_seat_geometry(
            x=s.coordinate.x,
            y=s.coordinate.y,
            z=s.coordinate.z,
            price=s.section.base_price if s.section else 200.0,
            min_price=150.0,
            max_price=280.0,
            screen_width_m=layout.screen_width_m,
            screen_y_m=layout.screen_y_m,
            screen_z_m=layout.screen_z_m,
        )
        comparisons.append({
            "seat_id": s.id,
            "seat_code": s.seat_code,
            "row_label": s.row_label,
            "category": s.category,
            "x": s.coordinate.x,
            "y": s.coordinate.y,
            "z": s.coordinate.z,
            "eye_position": [s.coordinate.x, round(s.coordinate.y + 0.95, 3), s.coordinate.z],
            "screen_target": [0.0, layout.screen_y_m, layout.screen_z_m],
            **geom,
        })
    return comparisons
