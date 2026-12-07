import json
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from app.api.deps import require_roles
from app.core.database import get_db
from app.models.cinema import Auditorium, AuditoriumLayoutVersion, Seat, SeatCoordinate, SeatRow, SeatingSection
from app.models.users import User
from app.schemas import LayoutGenerateIn, SeatCreateIn, SeatUpdateIn
from app.services.layout_service import (
    clone_layout_as_new_version,
    generate_seats_for_layout,
    layout_is_referenced_by_shows,
    publish_layout_version,
)

router = APIRouter(prefix="/api/auditoriums", tags=["auditoriums"])


def serialize_layout(layout: AuditoriumLayoutVersion, db: Session) -> dict:
    sections = db.scalars(
        select(SeatingSection).where(SeatingSection.layout_version_id == layout.id).order_by(SeatingSection.sort_order)
    ).all()
    rows = db.scalars(
        select(SeatRow).where(SeatRow.layout_version_id == layout.id).order_by(SeatRow.row_index)
    ).all()
    seats = db.scalars(
        select(Seat)
        .options(joinedload(Seat.coordinate), joinedload(Seat.section))
        .where(Seat.layout_version_id == layout.id)
        .order_by(Seat.row_label, Seat.seat_number)
    ).all()

    return {
        "id": layout.id,
        "auditorium_id": layout.auditorium_id,
        "version_number": layout.version_number,
        "name": layout.name,
        "status": layout.status,
        "is_locked_by_shows": layout_is_referenced_by_shows(db, layout.id),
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
        "published_at": layout.published_at.isoformat() if layout.published_at else None,
        "seat_count": len(seats),
        "sections": [
            {
                "id": s.id,
                "name": s.name,
                "code": s.code,
                "category": s.category,
                "base_price": s.base_price,
                "color_hex": s.color_hex,
                "sort_order": s.sort_order,
            }
            for s in sections
        ],
        "rows": [
            {
                "id": r.id,
                "section_id": r.section_id,
                "row_label": r.row_label,
                "row_index": r.row_index,
                "z_pos": r.z_pos,
                "elevation_y": r.elevation_y,
                "row_spacing_m": r.row_spacing_m,
            }
            for r in rows
        ],
        "seats": [
            {
                "id": seat.id,
                "section_id": seat.section_id,
                "row_id": seat.row_id,
                "seat_code": seat.seat_code,
                "row_label": seat.row_label,
                "seat_number": seat.seat_number,
                "col_index": seat.col_index,
                "block_name": seat.block_name,
                "category": seat.category,
                "base_price": seat.section.base_price if seat.section else 200.0,
                "is_accessible": seat.is_accessible,
                "is_aisle_edge": seat.is_aisle_edge,
                "default_blocked": seat.default_blocked,
                "x": seat.coordinate.x if seat.coordinate else 0.0,
                "y": seat.coordinate.y if seat.coordinate else 0.0,
                "z": seat.coordinate.z if seat.coordinate else 0.0,
                "yaw_deg": seat.coordinate.yaw_deg if seat.coordinate else 0.0,
                "pitch_deg": seat.coordinate.pitch_deg if seat.coordinate else 0.0,
                "scale": seat.coordinate.scale if seat.coordinate else 1.0,
            }
            for seat in seats
        ],
    }


@router.get("")
def list_auditoriums(db: Session = Depends(get_db)):
    auds = db.scalars(select(Auditorium).options(joinedload(Auditorium.theatre)).order_by(Auditorium.id)).all()
    out = []
    for a in auds:
        versions = db.scalars(
            select(AuditoriumLayoutVersion)
            .where(AuditoriumLayoutVersion.auditorium_id == a.id)
            .order_by(AuditoriumLayoutVersion.version_number.desc())
        ).all()
        out.append({
            "id": a.id,
            "theatre_name": a.theatre.name if a.theatre else "",
            "city": a.theatre.city if a.theatre else "",
            "name": a.name,
            "code": a.code,
            "description": a.description,
            "reconstruction_note": a.reconstruction_note,
            "has_lift_access": a.has_lift_access,
            "published_layout_version_id": a.published_layout_version_id,
            "layout_versions": [
                {
                    "id": v.id,
                    "version_number": v.version_number,
                    "name": v.name,
                    "status": v.status,
                    "is_locked_by_shows": layout_is_referenced_by_shows(db, v.id),
                    "published_at": v.published_at.isoformat() if v.published_at else None,
                }
                for v in versions
            ],
        })
    return out


@router.get("/layouts/{layout_version_id}")
def get_layout_version(layout_version_id: int, db: Session = Depends(get_db)):
    layout = db.get(AuditoriumLayoutVersion, layout_version_id)
    if not layout:
        raise HTTPException(status_code=404, detail="Layout version not found.")
    return serialize_layout(layout, db)


@router.post("/{auditorium_id}/layouts", status_code=201)
def create_layout_version(
    auditorium_id: int,
    body: LayoutGenerateIn,
    admin: User = Depends(require_roles("ADMIN")),
    db: Session = Depends(get_db),
):
    aud = db.get(Auditorium, auditorium_id)
    if not aud:
        raise HTTPException(status_code=404, detail="Auditorium not found.")

    existing_versions = db.scalars(
        select(AuditoriumLayoutVersion).where(AuditoriumLayoutVersion.auditorium_id == auditorium_id)
    ).all()
    next_ver = max([v.version_number for v in existing_versions], default=0) + 1

    layout = AuditoriumLayoutVersion(
        auditorium_id=auditorium_id,
        version_number=next_ver,
        name=body.name or f"{aud.name} Layout v{next_ver}",
        status="DRAFT",
        width_m=body.width_m,
        depth_m=body.depth_m,
        height_m=body.height_m,
        screen_width_m=body.screen_width_m,
        screen_height_m=body.screen_height_m,
        screen_z_m=body.screen_z_m,
        screen_y_m=body.screen_y_m,
        screen_aspect_ratio=body.screen_aspect_ratio,
        floor_rake_deg=body.floor_rake_deg,
        created_by_id=admin.id,
    )
    db.add(layout)
    db.flush()
    generate_seats_for_layout(db, layout, body.config)
    db.commit()
    db.refresh(layout)
    return serialize_layout(layout, db)


@router.post("/layouts/{layout_version_id}/clone", status_code=201)
def clone_layout(
    layout_version_id: int,
    name: Optional[str] = None,
    admin: User = Depends(require_roles("ADMIN")),
    db: Session = Depends(get_db),
):
    src = db.get(AuditoriumLayoutVersion, layout_version_id)
    if not src:
        raise HTTPException(status_code=404, detail="Source layout not found.")
    new_layout = clone_layout_as_new_version(db, src, name=name, created_by_id=admin.id)
    db.commit()
    db.refresh(new_layout)
    return serialize_layout(new_layout, db)


def _ensure_editable_layout(db: Session, layout_version_id: int, admin_id: int) -> tuple[AuditoriumLayoutVersion, bool]:
    """
    If a layout is already referenced by shows/bookings, automatically branches a new DRAFT
    version so historical bookings never get mutated. Returns (editable_layout, branched_bool).
    """
    layout = db.get(AuditoriumLayoutVersion, layout_version_id)
    if not layout:
        raise HTTPException(status_code=404, detail="Layout version not found.")
    if layout_is_referenced_by_shows(db, layout.id):
        new_layout = clone_layout_as_new_version(db, layout, created_by_id=admin_id)
        return new_layout, True
    return layout, False


@router.put("/layouts/{layout_version_id}/regenerate")
def regenerate_layout(
    layout_version_id: int,
    body: LayoutGenerateIn,
    admin: User = Depends(require_roles("ADMIN")),
    db: Session = Depends(get_db),
):
    target, branched = _ensure_editable_layout(db, layout_version_id, admin.id)
    if body.name:
        target.name = body.name
    target.width_m = body.width_m
    target.depth_m = body.depth_m
    target.height_m = body.height_m
    target.screen_width_m = body.screen_width_m
    target.screen_height_m = body.screen_height_m
    target.screen_z_m = body.screen_z_m
    target.screen_y_m = body.screen_y_m
    target.screen_aspect_ratio = body.screen_aspect_ratio
    target.floor_rake_deg = body.floor_rake_deg
    generate_seats_for_layout(db, target, body.config)
    db.commit()
    db.refresh(target)
    res = serialize_layout(target, db)
    res["branched_new_version"] = branched
    return res


@router.patch("/layouts/{layout_version_id}/seats/{seat_id}")
def edit_layout_seat(
    layout_version_id: int,
    seat_id: int,
    body: SeatUpdateIn,
    admin: User = Depends(require_roles("ADMIN")),
    db: Session = Depends(get_db),
):
    target, branched = _ensure_editable_layout(db, layout_version_id, admin.id)
    if branched:
        orig_seat = db.get(Seat, seat_id)
        if not orig_seat:
            raise HTTPException(status_code=404, detail="Seat not found.")
        seat = db.scalar(
            select(Seat).options(joinedload(Seat.coordinate)).where(
                Seat.layout_version_id == target.id,
                Seat.seat_code == orig_seat.seat_code,
            )
        )
    else:
        seat = db.scalar(
            select(Seat).options(joinedload(Seat.coordinate)).where(
                Seat.layout_version_id == target.id,
                Seat.id == seat_id,
            )
        )
    if not seat:
        raise HTTPException(status_code=404, detail="Seat not found in layout.")

    if body.category is not None:
        seat.category = body.category
        sec = db.scalar(
            select(SeatingSection).where(
                SeatingSection.layout_version_id == target.id,
                SeatingSection.category == body.category,
            )
        )
        if sec:
            seat.section_id = sec.id
    if body.is_accessible is not None:
        seat.is_accessible = body.is_accessible
    if body.default_blocked is not None:
        seat.default_blocked = body.default_blocked
    if body.seat_code is not None:
        seat.seat_code = body.seat_code

    if seat.coordinate:
        if body.x is not None:
            seat.coordinate.x = round(body.x, 3)
        if body.y is not None:
            seat.coordinate.y = round(body.y, 3)
        if body.z is not None:
            seat.coordinate.z = round(body.z, 3)
        if body.yaw_deg is not None:
            seat.coordinate.yaw_deg = round(body.yaw_deg, 2)

    db.commit()
    return {"layout_version_id": target.id, "branched_new_version": branched, "seat_id": seat.id, "seat_code": seat.seat_code}


@router.post("/layouts/{layout_version_id}/seats", status_code=201)
def add_seat_to_layout(
    layout_version_id: int,
    body: SeatCreateIn,
    admin: User = Depends(require_roles("ADMIN")),
    db: Session = Depends(get_db),
):
    target, branched = _ensure_editable_layout(db, layout_version_id, admin.id)
    sec = db.scalar(
        select(SeatingSection).where(SeatingSection.layout_version_id == target.id)
    )
    if not sec:
        raise HTTPException(status_code=400, detail="Layout has no sections.")

    # Pick matching section if possible
    target_sec = db.scalar(
        select(SeatingSection).where(
            SeatingSection.layout_version_id == target.id,
            SeatingSection.category == body.category,
        )
    ) or sec

    row = db.scalar(
        select(SeatRow).where(
            SeatRow.layout_version_id == target.id,
            SeatRow.row_label == body.row_label.upper(),
        )
    )
    if not row:
        max_idx = max([r.row_index for r in target.rows], default=-1)
        row = SeatRow(
            layout_version_id=target.id,
            section_id=target_sec.id,
            row_label=body.row_label.upper(),
            row_index=max_idx + 1,
            z_pos=body.z,
            elevation_y=body.y,
        )
        db.add(row)
        db.flush()

    seat_code = f"{body.row_label.upper()}{body.seat_number}"
    dup = db.scalar(
        select(Seat).where(Seat.layout_version_id == target.id, Seat.seat_code == seat_code)
    )
    if dup:
        raise HTTPException(status_code=409, detail=f"Seat {seat_code} already exists in layout.")

    seat = Seat(
        layout_version_id=target.id,
        section_id=target_sec.id,
        row_id=row.id,
        seat_code=seat_code,
        row_label=body.row_label.upper(),
        seat_number=body.seat_number,
        col_index=body.seat_number - 1,
        block_name=body.block_name,
        category=body.category,
        is_accessible=body.is_accessible,
    )
    db.add(seat)
    db.flush()
    db.add(
        SeatCoordinate(
            seat_id=seat.id,
            x=round(body.x, 3),
            y=round(body.y, 3),
            z=round(body.z, 3),
            yaw_deg=round(body.yaw_deg, 2),
        )
    )
    db.commit()
    return {"layout_version_id": target.id, "branched_new_version": branched, "seat_id": seat.id, "seat_code": seat.seat_code}


@router.delete("/layouts/{layout_version_id}/seats/{seat_id}")
def delete_layout_seat(
    layout_version_id: int,
    seat_id: int,
    admin: User = Depends(require_roles("ADMIN")),
    db: Session = Depends(get_db),
):
    target, branched = _ensure_editable_layout(db, layout_version_id, admin.id)
    if branched:
        orig = db.get(Seat, seat_id)
        if not orig:
            raise HTTPException(status_code=404, detail="Seat not found.")
        seat = db.scalar(
            select(Seat).where(Seat.layout_version_id == target.id, Seat.seat_code == orig.seat_code)
        )
    else:
        seat = db.scalar(select(Seat).where(Seat.layout_version_id == target.id, Seat.id == seat_id))
    if not seat:
        raise HTTPException(status_code=404, detail="Seat not found.")
    db.delete(seat)
    db.commit()
    return {"deleted": True, "layout_version_id": target.id, "branched_new_version": branched}


@router.post("/layouts/{layout_version_id}/publish")
def publish_layout(
    layout_version_id: int,
    _admin: User = Depends(require_roles("ADMIN")),
    db: Session = Depends(get_db),
):
    layout = db.get(AuditoriumLayoutVersion, layout_version_id)
    if not layout:
        raise HTTPException(status_code=404, detail="Layout version not found.")
    publish_layout_version(db, layout)
    db.commit()
    db.refresh(layout)
    return {"published": True, "layout_version_id": layout.id, "version_number": layout.version_number}
