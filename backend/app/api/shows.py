import json
from datetime import timedelta, timezone
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from app.api.deps import get_current_user_optional, require_roles
from app.core.database import get_db
from app.models.booking import SeatLock, Show, ShowSeatInventory
from app.models.cinema import Auditorium, AuditoriumLayoutVersion, Movie, Seat
from app.models.pricing import PricingRule
from app.models.users import User
from app.schemas import RecommendationIn, SeatLockIn, ShowIn
from app.services.booking_service import (
    BookingServiceError,
    expire_stale_locks,
    lock_seats,
    release_locks,
    renew_locks,
)
from app.services.pricing_service import compute_dynamic_price
from app.services.recommendation_service import recommend_seats, score_seat_geometry
from app.services.ws_manager import ws_manager

router = APIRouter(prefix="/api/shows", tags=["shows"])


def _iso_utc(dt) -> Optional[str]:
    if dt is None:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.isoformat()


def _build_show_seats_payload(db: Session, show: Show, session_token: Optional[str] = None) -> dict:
    expire_stale_locks(db, show_id=show.id)
    db.commit()

    layout = db.get(AuditoriumLayoutVersion, show.layout_version_id)
    inventories = db.scalars(
        select(ShowSeatInventory)
        .options(joinedload(ShowSeatInventory.seat).joinedload(Seat.coordinate), joinedload(ShowSeatInventory.seat).joinedload(Seat.section))
        .where(ShowSeatInventory.show_id == show.id)
    ).all()

    active_locks = db.scalars(
        select(SeatLock).where(SeatLock.show_id == show.id, SeatLock.status == "ACTIVE")
    ).all()
    lock_by_seat = {lk.seat_id: lk for lk in active_locks}

    prices = [inv.dynamic_price for inv in inventories] or [150.0]
    min_p, max_p = min(prices), max(prices)

    seats_out = []
    counts = {"AVAILABLE": 0, "LOCKED": 0, "BOOKED": 0, "ADMIN_BLOCKED": 0}
    for inv in sorted(inventories, key=lambda x: (x.seat.row_label, x.seat.seat_number)):
        seat = inv.seat
        coord = seat.coordinate
        lk = lock_by_seat.get(seat.id)
        counts[inv.status] = counts.get(inv.status, 0) + 1

        geom = score_seat_geometry(
            x=coord.x if coord else 0.0,
            y=coord.y if coord else 0.0,
            z=coord.z if coord else 0.0,
            price=inv.dynamic_price,
            min_price=min_p,
            max_price=max_p,
            screen_width_m=layout.screen_width_m if layout else 15.8,
            screen_y_m=layout.screen_y_m if layout else 4.6,
            screen_z_m=layout.screen_z_m if layout else -12.6,
        )

        seats_out.append({
            "seat_id": seat.id,
            "seat_code": seat.seat_code,
            "row_label": seat.row_label,
            "seat_number": seat.seat_number,
            "block_name": seat.block_name,
            "category": seat.category,
            "section_name": seat.section.name if seat.section else seat.category,
            "section_color": seat.section.color_hex if seat.section else "#DC2626",
            "is_accessible": seat.is_accessible,
            "is_aisle_edge": seat.is_aisle_edge,
            "status": inv.status,
            "locked_by_me": bool(lk and session_token and lk.session_token == session_token),
            "lock_expires_at": _iso_utc(lk.expires_at) if lk else None,
            "base_price": inv.base_price,
            "dynamic_price": inv.dynamic_price,
            "x": coord.x if coord else 0.0,
            "y": coord.y if coord else 0.0,
            "z": coord.z if coord else 0.0,
            "yaw_deg": coord.yaw_deg if coord else 0.0,
            **geom,
        })

    return {
        "show": {
            "id": show.id,
            "movie_id": show.movie_id,
            "movie_title": show.movie.title if show.movie else "",
            "movie_poster": show.movie.poster_url if show.movie else "",
            "auditorium_id": show.auditorium_id,
            "auditorium_name": show.auditorium.name if show.auditorium else "",
            "layout_version_id": show.layout_version_id,
            "start_time": _iso_utc(show.start_time),
            "end_time": _iso_utc(show.end_time),
            "screen_format": show.screen_format,
            "language": show.language,
            "demand_pricing_enabled": show.demand_pricing_enabled,
            "status": show.status,
        },
        "layout": {
            "id": layout.id,
            "version_number": layout.version_number,
            "name": layout.name,
            "width_m": layout.width_m,
            "depth_m": layout.depth_m,
            "height_m": layout.height_m,
            "screen_width_m": layout.screen_width_m,
            "screen_height_m": layout.screen_height_m,
            "screen_z_m": layout.screen_z_m,
            "screen_y_m": layout.screen_y_m,
            "screen_aspect_ratio": layout.screen_aspect_ratio,
            "floor_rake_deg": layout.floor_rake_deg,
            "config": json.loads(layout.config_json or "{}"),
        } if layout else None,
        "counts": counts,
        "seats": seats_out,
    }


@router.get("")
def list_shows(
    movie_id: Optional[int] = None,
    auditorium_id: Optional[int] = None,
    db: Session = Depends(get_db),
):
    expire_stale_locks(db)
    db.commit()
    stmt = (
        select(Show)
        .options(joinedload(Show.movie), joinedload(Show.auditorium))
        .order_by(Show.start_time)
    )
    if movie_id:
        stmt = stmt.where(Show.movie_id == movie_id)
    if auditorium_id:
        stmt = stmt.where(Show.auditorium_id == auditorium_id)
    shows = db.scalars(stmt).all()

    out = []
    for s in shows:
        invs = db.scalars(select(ShowSeatInventory).where(ShowSeatInventory.show_id == s.id)).all()
        avail = sum(1 for i in invs if i.status == "AVAILABLE")
        prices = [i.dynamic_price for i in invs] or [0.0]
        out.append({
            "id": s.id,
            "movie_id": s.movie_id,
            "movie_title": s.movie.title if s.movie else "",
            "movie_poster": s.movie.poster_url if s.movie else "",
            "auditorium_id": s.auditorium_id,
            "auditorium_name": s.auditorium.name if s.auditorium else "",
            "layout_version_id": s.layout_version_id,
            "start_time": _iso_utc(s.start_time),
            "end_time": _iso_utc(s.end_time),
            "screen_format": s.screen_format,
            "language": s.language,
            "base_price_multiplier": s.base_price_multiplier,
            "demand_pricing_enabled": s.demand_pricing_enabled,
            "status": s.status,
            "total_seats": len(invs),
            "available_seats": avail,
            "min_price": min(prices),
            "max_price": max(prices),
        })
    return out


@router.post("", status_code=201)
def create_show(
    body: ShowIn,
    _admin: User = Depends(require_roles("ADMIN")),
    db: Session = Depends(get_db),
):
    movie = db.get(Movie, body.movie_id)
    if not movie:
        raise HTTPException(status_code=404, detail="Movie not found.")
    aud = db.get(Auditorium, body.auditorium_id)
    if not aud:
        raise HTTPException(status_code=404, detail="Auditorium not found.")
    layout_id = body.layout_version_id or aud.published_layout_version_id
    if not layout_id:
        raise HTTPException(status_code=400, detail="Auditorium has no published layout version.")
    layout = db.get(AuditoriumLayoutVersion, layout_id)
    if not layout or layout.auditorium_id != aud.id:
        raise HTTPException(status_code=400, detail="Invalid layout version for auditorium.")

    show = Show(
        movie_id=movie.id,
        auditorium_id=aud.id,
        layout_version_id=layout.id,
        start_time=body.start_time,
        end_time=body.start_time + timedelta(minutes=movie.duration_minutes + 15),
        screen_format=body.screen_format or movie.format,
        language=body.language or movie.language,
        base_price_multiplier=body.base_price_multiplier,
        demand_pricing_enabled=body.demand_pricing_enabled,
        status="ON_SALE",
    )
    db.add(show)
    db.flush()

    seats = db.scalars(
        select(Seat).options(joinedload(Seat.section)).where(Seat.layout_version_id == layout.id)
    ).all()
    rules = db.scalars(select(PricingRule).where(PricingRule.is_active.is_(True))).all()

    for seat in seats:
        base_p = seat.section.base_price if seat.section else 200.0
        dyn_p, _ = compute_dynamic_price(
            base_price=base_p,
            category=seat.category,
            show_start_time=show.start_time,
            occupancy_pct=0.0,
            rules=rules,
            show_multiplier=show.base_price_multiplier,
            demand_pricing_enabled=show.demand_pricing_enabled,
        )
        db.add(
            ShowSeatInventory(
                show_id=show.id,
                seat_id=seat.id,
                status="ADMIN_BLOCKED" if seat.default_blocked else "AVAILABLE",
                base_price=base_p,
                dynamic_price=dyn_p,
            )
        )
    db.commit()
    db.refresh(show)
    return {"id": show.id, "layout_version_id": show.layout_version_id, "seat_count": len(seats)}


@router.get("/{show_id}/seats")
def get_show_seats(
    show_id: int,
    session_token: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
):
    show = db.scalar(
        select(Show)
        .options(joinedload(Show.movie), joinedload(Show.auditorium))
        .where(Show.id == show_id)
    )
    if not show:
        raise HTTPException(status_code=404, detail="Show not found.")
    return _build_show_seats_payload(db, show, session_token=session_token)


@router.post("/{show_id}/locks")
async def acquire_seat_locks(
    show_id: int,
    body: SeatLockIn,
    user: Optional[User] = Depends(get_current_user_optional),
    db: Session = Depends(get_db),
):
    try:
        locks, released_expired = lock_seats(
            db=db,
            show_id=show_id,
            seat_ids=body.seat_ids,
            session_token=body.session_token,
            user_id=user.id if user else None,
            ttl_seconds=body.ttl_seconds,
        )
    except BookingServiceError as err:
        raise HTTPException(status_code=err.status_code, detail=err.message)

    await ws_manager.broadcast_show(
        show_id,
        {
            "event": "SEAT_LOCKED",
            "show_id": show_id,
            "seat_ids": [lk.seat_id for lk in locks],
            "released_expired_seat_ids": released_expired,
            "expires_at": _iso_utc(locks[0].expires_at) if locks else None,
        },
    )
    return {
        "locked": True,
        "show_id": show_id,
        "seat_ids": [lk.seat_id for lk in locks],
        "expires_at": _iso_utc(locks[0].expires_at) if locks else None,
    }


@router.post("/{show_id}/locks/renew")
async def renew_seat_locks_route(
    show_id: int,
    body: SeatLockIn,
    db: Session = Depends(get_db),
):
    try:
        locks = renew_locks(db, show_id=show_id, seat_ids=body.seat_ids, session_token=body.session_token)
    except BookingServiceError as err:
        raise HTTPException(status_code=err.status_code, detail=err.message)

    await ws_manager.broadcast_show(
        show_id,
        {"event": "LOCK_RENEWED", "show_id": show_id, "seat_ids": body.seat_ids, "expires_at": _iso_utc(locks[0].expires_at)},
    )
    return {"renewed": True, "expires_at": _iso_utc(locks[0].expires_at)}


@router.post("/{show_id}/locks/release")
async def release_seat_locks_route(
    show_id: int,
    body: SeatLockIn,
    db: Session = Depends(get_db),
):
    released_ids = release_locks(db, show_id=show_id, seat_ids=body.seat_ids, session_token=body.session_token)
    if released_ids:
        await ws_manager.broadcast_show(
            show_id,
            {"event": "SEAT_RELEASED", "show_id": show_id, "seat_ids": released_ids},
        )
    return {"released": True, "seat_ids": released_ids}


@router.post("/{show_id}/seats/{seat_id}/block")
async def toggle_admin_block_seat(
    show_id: int,
    seat_id: int,
    block: bool = True,
    _staff: User = Depends(require_roles("ADMIN", "BOOKING_OPERATOR")),
    db: Session = Depends(get_db),
):
    inv = db.scalar(
        select(ShowSeatInventory).where(
            ShowSeatInventory.show_id == show_id,
            ShowSeatInventory.seat_id == seat_id,
        )
    )
    if not inv:
        raise HTTPException(status_code=404, detail="Show seat inventory record not found.")
    if inv.status == "BOOKED":
        raise HTTPException(status_code=409, detail="Cannot block an already booked seat.")
    inv.status = "ADMIN_BLOCKED" if block else "AVAILABLE"
    db.commit()
    await ws_manager.broadcast_show(
        show_id,
        {"event": "SEAT_ADMIN_UPDATED", "show_id": show_id, "seat_ids": [seat_id], "status": inv.status},
    )
    return {"seat_id": seat_id, "status": inv.status}


@router.post("/{show_id}/recommendations")
def recommend_show_seats(
    show_id: int,
    body: RecommendationIn,
    db: Session = Depends(get_db),
):
    show = db.scalar(
        select(Show)
        .options(joinedload(Show.movie), joinedload(Show.auditorium))
        .where(Show.id == show_id)
    )
    if not show:
        raise HTTPException(status_code=404, detail="Show not found.")
    payload = _build_show_seats_payload(db, show)
    layout = payload["layout"]
    return recommend_seats(
        seats_data=payload["seats"],
        screen_width_m=layout["screen_width_m"] if layout else 15.8,
        screen_y_m=layout["screen_y_m"] if layout else 4.6,
        screen_z_m=layout["screen_z_m"] if layout else -12.6,
        group_size=body.group_size,
        budget_max=body.budget_max,
        preferred_category=body.preferred_category,
        weights=body.weights,
    )
