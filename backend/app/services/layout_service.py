import json
import math
from datetime import datetime, timezone
from typing import Any, Optional
from sqlalchemy import select, func
from sqlalchemy.orm import Session, joinedload

from app.models.cinema import (
    Auditorium,
    AuditoriumLayoutVersion,
    Seat,
    SeatCoordinate,
    SeatRow,
    SeatingSection,
)
from app.models.booking import Show


DEFAULT_LAYOUT_CONFIG: dict[str, Any] = {
    "row_count": 16,
    "left_block_seats": 4,
    "center_block_seats": 14,
    "right_block_seats": 4,
    "seat_spacing_m": 0.68,
    "row_spacing_m": 1.06,
    "aisle_width_m": 1.35,
    "front_offset_z_m": -6.6,
    "first_row_y_m": 0.25,
    "row_rise_m": 0.19,
    "accessible_seat_codes": ["E1", "E22", "P1", "P22"],
    "ceiling_coffer_cols": 4,
    "ceiling_coffer_rows": 7,
    "wall_curtain_bays": 4,
    "has_lift_facility": True,
    "sections": [
        {"name": "Front Executive", "code": "EXEC", "category": "EXECUTIVE", "base_price": 150.0, "color_hex": "#991B1B", "start_row": 0, "end_row": 3},
        {"name": "Prime Velvet", "code": "PRIME", "category": "PREMIUM", "base_price": 210.0, "color_hex": "#DC2626", "start_row": 4, "end_row": 11},
        {"name": "Royal Balcony", "code": "ROYAL", "category": "ROYAL_RECLINER", "base_price": 280.0, "color_hex": "#D97706", "start_row": 12, "end_row": 15},
    ],
}


def row_label_from_index(idx: int) -> str:
    if idx < 26:
        return chr(65 + idx)
    return f"A{chr(65 + (idx - 26))}"


def generate_seats_for_layout(
    db: Session,
    layout: AuditoriumLayoutVersion,
    config: dict[str, Any],
) -> int:
    """
    Clears existing sections/rows/seats for an unpublished/new layout version and generates
    full 3D coordinates, row elevations, aisle gaps, and subtle curved-row yaw orientation.
    """
    # Clear existing children if regenerating a draft
    for existing_seat in list(layout.seats):
        db.delete(existing_seat)
    for existing_row in list(layout.rows):
        db.delete(existing_row)
    for existing_sec in list(layout.sections):
        db.delete(existing_sec)
    db.flush()

    row_count = int(config.get("row_count", 16))
    left_n = int(config.get("left_block_seats", 4))
    center_n = int(config.get("center_block_seats", 14))
    right_n = int(config.get("right_block_seats", 4))
    seat_spacing = float(config.get("seat_spacing_m", 0.68))
    row_spacing = float(config.get("row_spacing_m", 1.06))
    aisle_w = float(config.get("aisle_width_m", 1.35))
    front_z = float(config.get("front_offset_z_m", -6.6))
    first_y = float(config.get("first_row_y_m", 0.25))
    row_rise = float(config.get("row_rise_m", 0.19))
    accessible_codes = set(config.get("accessible_seat_codes", []))
    section_defs = config.get("sections", DEFAULT_LAYOUT_CONFIG["sections"])

    # Create sections
    created_sections: list[tuple[int, int, SeatingSection]] = []
    for idx, sdef in enumerate(section_defs):
        sec = SeatingSection(
            layout_version_id=layout.id,
            name=sdef["name"],
            code=sdef["code"],
            category=sdef["category"],
            base_price=float(sdef["base_price"]),
            color_hex=sdef.get("color_hex", "#DC2626"),
            sort_order=idx,
        )
        db.add(sec)
        db.flush()
        created_sections.append((int(sdef["start_row"]), int(sdef["end_row"]), sec))

    def section_for_row(r_idx: int) -> SeatingSection:
        for sr, er, sec in created_sections:
            if sr <= r_idx <= er:
                return sec
        return created_sections[-1][2]

    # Calculate X positions across Left, Center, Right blocks centered around x=0
    total_seats_in_row = left_n + center_n + right_n
    total_span = (
        max(0, left_n - 1) * seat_spacing
        + (aisle_w if left_n > 0 else 0.0)
        + max(0, center_n - 1) * seat_spacing
        + (aisle_w if right_n > 0 else 0.0)
        + max(0, right_n - 1) * seat_spacing
    )
    # Include half-seat gap between blocks nicely
    block_gap = aisle_w + seat_spacing
    span_with_gaps = (
        (max(0, left_n - 1) * seat_spacing if left_n > 0 else 0.0)
        + (block_gap if left_n > 0 and center_n > 0 else 0.0)
        + (max(0, center_n - 1) * seat_spacing if center_n > 0 else 0.0)
        + (block_gap if right_n > 0 and center_n > 0 else 0.0)
        + (max(0, right_n - 1) * seat_spacing if right_n > 0 else 0.0)
    )
    start_x = -span_with_gaps / 2.0

    x_slots: list[tuple[float, str, bool]] = []
    cur_x = start_x
    if left_n > 0:
        for i in range(left_n):
            is_edge = (i == left_n - 1)
            x_slots.append((cur_x, "LEFT", is_edge))
            if i < left_n - 1:
                cur_x += seat_spacing
        if center_n > 0:
            cur_x += block_gap

    if center_n > 0:
        for i in range(center_n):
            is_edge = (i == 0 or i == center_n - 1)
            x_slots.append((cur_x, "CENTER", is_edge))
            if i < center_n - 1:
                cur_x += seat_spacing
        if right_n > 0:
            cur_x += block_gap

    if right_n > 0:
        for i in range(right_n):
            is_edge = (i == 0)
            x_slots.append((cur_x, "RIGHT", is_edge))
            if i < right_n - 1:
                cur_x += seat_spacing

    seat_count = 0
    for r_idx in range(row_count):
        r_label = row_label_from_index(r_idx)
        sec = section_for_row(r_idx)
        z_pos = front_z + r_idx * row_spacing
        y_pos = first_y + r_idx * row_rise

        seat_row = SeatRow(
            layout_version_id=layout.id,
            section_id=sec.id,
            row_label=r_label,
            row_index=r_idx,
            z_pos=round(z_pos, 3),
            elevation_y=round(y_pos, 3),
            row_spacing_m=row_spacing,
        )
        db.add(seat_row)
        db.flush()

        for col_idx, (x_val, block_name, is_aisle) in enumerate(x_slots):
            seat_num = col_idx + 1
            seat_code = f"{r_label}{seat_num}"
            is_acc = seat_code in accessible_codes
            cat = "ACCESSIBLE" if is_acc else sec.category

            # Subtle ergonomic toe-in angle toward screen center
            dx = -x_val
            dz = layout.screen_z_m - z_pos
            yaw_deg = round(math.degrees(math.atan2(dx, -dz)) * 0.45, 2)
            # Slight back curvature along wing seats
            z_curve = round(z_pos + (x_val ** 2) * 0.0045, 3)

            seat = Seat(
                layout_version_id=layout.id,
                section_id=sec.id,
                row_id=seat_row.id,
                seat_code=seat_code,
                row_label=r_label,
                seat_number=seat_num,
                col_index=col_idx,
                block_name=block_name,
                category=cat,
                is_accessible=is_acc,
                is_aisle_edge=is_aisle,
                default_blocked=False,
            )
            db.add(seat)
            db.flush()

            coord = SeatCoordinate(
                seat_id=seat.id,
                x=round(x_val, 3),
                y=round(y_pos, 3),
                z=z_curve,
                yaw_deg=yaw_deg,
                pitch_deg=0.0,
                scale=1.0,
            )
            db.add(coord)
            seat_count += 1

    layout.config_json = json.dumps(config)
    db.flush()
    return seat_count


def layout_is_referenced_by_shows(db: Session, layout_version_id: int) -> bool:
    cnt = db.scalar(
        select(func.count(Show.id)).where(Show.layout_version_id == layout_version_id)
    )
    return bool(cnt and cnt > 0)


def clone_layout_as_new_version(
    db: Session,
    source_layout: AuditoriumLayoutVersion,
    name: Optional[str] = None,
    created_by_id: Optional[int] = None,
) -> AuditoriumLayoutVersion:
    max_ver = db.scalar(
        select(func.max(AuditoriumLayoutVersion.version_number)).where(
            AuditoriumLayoutVersion.auditorium_id == source_layout.auditorium_id
        )
    ) or 0

    new_layout = AuditoriumLayoutVersion(
        auditorium_id=source_layout.auditorium_id,
        version_number=max_ver + 1,
        name=name or f"{source_layout.name.split(' (v')[0]} (v{max_ver + 1})",
        status="DRAFT",
        width_m=source_layout.width_m,
        depth_m=source_layout.depth_m,
        height_m=source_layout.height_m,
        screen_width_m=source_layout.screen_width_m,
        screen_height_m=source_layout.screen_height_m,
        screen_z_m=source_layout.screen_z_m,
        screen_y_m=source_layout.screen_y_m,
        screen_aspect_ratio=source_layout.screen_aspect_ratio,
        floor_rake_deg=source_layout.floor_rake_deg,
        config_json=source_layout.config_json,
        created_by_id=created_by_id,
    )
    db.add(new_layout)
    db.flush()

    sec_map: dict[int, SeatingSection] = {}
    for sec in source_layout.sections:
        new_sec = SeatingSection(
            layout_version_id=new_layout.id,
            name=sec.name,
            code=sec.code,
            category=sec.category,
            base_price=sec.base_price,
            color_hex=sec.color_hex,
            sort_order=sec.sort_order,
        )
        db.add(new_sec)
        db.flush()
        sec_map[sec.id] = new_sec

    row_map: dict[int, SeatRow] = {}
    for row in source_layout.rows:
        new_row = SeatRow(
            layout_version_id=new_layout.id,
            section_id=sec_map[row.section_id].id,
            row_label=row.row_label,
            row_index=row.row_index,
            z_pos=row.z_pos,
            elevation_y=row.elevation_y,
            row_spacing_m=row.row_spacing_m,
        )
        db.add(new_row)
        db.flush()
        row_map[row.id] = new_row

    seats = db.scalars(
        select(Seat).options(joinedload(Seat.coordinate)).where(Seat.layout_version_id == source_layout.id)
    ).all()
    for seat in seats:
        new_seat = Seat(
            layout_version_id=new_layout.id,
            section_id=sec_map[seat.section_id].id,
            row_id=row_map[seat.row_id].id,
            seat_code=seat.seat_code,
            row_label=seat.row_label,
            seat_number=seat.seat_number,
            col_index=seat.col_index,
            block_name=seat.block_name,
            category=seat.category,
            is_accessible=seat.is_accessible,
            is_aisle_edge=seat.is_aisle_edge,
            default_blocked=seat.default_blocked,
            metadata_json=seat.metadata_json,
        )
        db.add(new_seat)
        db.flush()
        if seat.coordinate:
            db.add(
                SeatCoordinate(
                    seat_id=new_seat.id,
                    x=seat.coordinate.x,
                    y=seat.coordinate.y,
                    z=seat.coordinate.z,
                    yaw_deg=seat.coordinate.yaw_deg,
                    pitch_deg=seat.coordinate.pitch_deg,
                    scale=seat.coordinate.scale,
                )
            )
    db.flush()
    return new_layout


def publish_layout_version(db: Session, layout: AuditoriumLayoutVersion) -> AuditoriumLayoutVersion:
    auditorium = db.get(Auditorium, layout.auditorium_id)
    if not auditorium:
        raise ValueError("Auditorium not found")

    other_published = db.scalars(
        select(AuditoriumLayoutVersion).where(
            AuditoriumLayoutVersion.auditorium_id == auditorium.id,
            AuditoriumLayoutVersion.status == "PUBLISHED",
            AuditoriumLayoutVersion.id != layout.id,
        )
    ).all()
    for prev in other_published:
        prev.status = "ARCHIVED"

    layout.status = "PUBLISHED"
    layout.published_at = datetime.now(timezone.utc)
    auditorium.published_layout_version_id = layout.id
    db.flush()
    return layout
