import csv
import io
from collections import defaultdict
from datetime import datetime
from typing import Any, Optional
from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.pdfgen import canvas
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from app.models.booking import Booking, BookingSeat, Payment, Show, ShowSeatInventory


def get_analytics_summary(
    db: Session,
    date_from: Optional[datetime] = None,
    date_to: Optional[datetime] = None,
    movie_id: Optional[int] = None,
    auditorium_id: Optional[int] = None,
    show_id: Optional[int] = None,
    category: Optional[str] = None,
) -> dict[str, Any]:
    """
    Computes live analytics strictly from real production Booking, Payment, Show, and ShowSeatInventory rows.
    Never returns fabricated metrics when zero bookings exist.
    """
    show_stmt = select(Show).options(joinedload(Show.movie), joinedload(Show.auditorium))
    if movie_id:
        show_stmt = show_stmt.where(Show.movie_id == movie_id)
    if auditorium_id:
        show_stmt = show_stmt.where(Show.auditorium_id == auditorium_id)
    if show_id:
        show_stmt = show_stmt.where(Show.id == show_id)
    if date_from:
        show_stmt = show_stmt.where(Show.start_time >= date_from)
    if date_to:
        show_stmt = show_stmt.where(Show.start_time <= date_to)

    shows = db.scalars(show_stmt).all()
    show_ids = [s.id for s in shows]

    if not show_ids:
        return _empty_analytics()

    bookings = db.scalars(
        select(Booking)
        .options(joinedload(Booking.booking_seats), joinedload(Booking.payments), joinedload(Booking.show))
        .where(Booking.show_id.in_(show_ids))
    ).unique().all()

    confirmed = [b for b in bookings if b.status == "CONFIRMED"]
    cancelled = [b for b in bookings if b.status == "CANCELLED"]
    failed = [b for b in bookings if b.status == "FAILED"]

    # Optional category filter applies to seat-level metrics
    total_tickets_sold = 0
    total_revenue = 0.0
    category_stats: dict[str, dict[str, Any]] = defaultdict(lambda: {"tickets": 0, "revenue": 0.0})
    group_size_counts: dict[int, int] = defaultdict(int)
    hourly_patterns: dict[int, int] = defaultdict(int)
    show_perf: dict[int, dict[str, Any]] = {}

    for s in shows:
        inv_rows = db.scalars(
            select(ShowSeatInventory).options(joinedload(ShowSeatInventory.seat)).where(ShowSeatInventory.show_id == s.id)
        ).all()
        if category:
            inv_rows = [r for r in inv_rows if r.seat.category == category]
        total_seats = len(inv_rows)
        booked_seats = sum(1 for r in inv_rows if r.status == "BOOKED")
        locked_seats = sum(1 for r in inv_rows if r.status == "LOCKED")
        blocked_seats = sum(1 for r in inv_rows if r.status == "ADMIN_BLOCKED")
        available_seats = sum(1 for r in inv_rows if r.status == "AVAILABLE")
        show_perf[s.id] = {
            "show_id": s.id,
            "movie_title": s.movie.title if s.movie else "",
            "auditorium_name": s.auditorium.name if s.auditorium else "",
            "start_time": s.start_time.isoformat(),
            "total_seats": total_seats,
            "available_seats": available_seats,
            "booked_seats": booked_seats,
            "locked_seats": locked_seats,
            "blocked_seats": blocked_seats,
            "occupancy_pct": round((booked_seats / total_seats * 100.0) if total_seats else 0.0, 2),
            "revenue": 0.0,
            "tickets_sold": 0,
        }

    for b in confirmed:
        matching_seats = [bs for bs in b.booking_seats if not category or bs.category == category]
        if not matching_seats:
            continue
        group_size_counts[len(matching_seats)] += 1
        hr = b.created_at.hour if b.created_at else 0
        hourly_patterns[hr] += len(matching_seats)

        for bs in matching_seats:
            total_tickets_sold += 1
            total_revenue += bs.final_price
            category_stats[bs.category]["tickets"] += 1
            category_stats[bs.category]["revenue"] += bs.final_price
            if b.show_id in show_perf:
                show_perf[b.show_id]["revenue"] += bs.final_price
                show_perf[b.show_id]["tickets_sold"] += 1

    payments = db.scalars(
        select(Payment).join(Booking, Payment.booking_id == Booking.id).where(Booking.show_id.in_(show_ids))
    ).all()
    pay_success = sum(1 for p in payments if p.status in ("CAPTURED", "REFUNDED"))
    pay_failed = sum(1 for p in payments if p.status == "FAILED")

    total_capacity = sum(sp["total_seats"] for sp in show_perf.values())
    total_booked_inv = sum(sp["booked_seats"] for sp in show_perf.values())
    overall_occupancy = round((total_booked_inv / total_capacity * 100.0) if total_capacity else 0.0, 2)

    total_finished_bookings = len(confirmed) + len(cancelled)
    cancellation_rate = round((len(cancelled) / total_finished_bookings * 100.0) if total_finished_bookings else 0.0, 2)
    avg_ticket_price = round((total_revenue / total_tickets_sold) if total_tickets_sold else 0.0, 2)

    for sp in show_perf.values():
        sp["revenue"] = round(sp["revenue"], 2)

    return {
        "has_data": len(bookings) > 0,
        "summary": {
            "total_tickets_sold": total_tickets_sold,
            "total_revenue": round(total_revenue, 2),
            "overall_occupancy_pct": overall_occupancy,
            "average_ticket_price": avg_ticket_price,
            "confirmed_bookings": len(confirmed),
            "cancelled_bookings": len(cancelled),
            "failed_bookings": len(failed),
            "cancellation_rate_pct": cancellation_rate,
            "payment_success_count": pay_success,
            "payment_failure_count": pay_failed,
        },
        "section_performance": [
            {"category": k, "tickets": v["tickets"], "revenue": round(v["revenue"], 2)}
            for k, v in sorted(category_stats.items(), key=lambda x: x[1]["revenue"], reverse=True)
        ],
        "shows": sorted(show_perf.values(), key=lambda x: x["revenue"], reverse=True),
        "peak_hours": [{"hour": h, "tickets": hourly_patterns[h]} for h in sorted(hourly_patterns.keys())],
        "group_booking_distribution": [
            {"group_size": gs, "bookings": cnt} for gs, cnt in sorted(group_size_counts.items())
        ],
    }


def _empty_analytics() -> dict[str, Any]:
    return {
        "has_data": False,
        "summary": {
            "total_tickets_sold": 0,
            "total_revenue": 0.0,
            "overall_occupancy_pct": 0.0,
            "average_ticket_price": 0.0,
            "confirmed_bookings": 0,
            "cancelled_bookings": 0,
            "failed_bookings": 0,
            "cancellation_rate_pct": 0.0,
            "payment_success_count": 0,
            "payment_failure_count": 0,
        },
        "section_performance": [],
        "shows": [],
        "peak_hours": [],
        "group_booking_distribution": [],
    }


def export_analytics_csv(analytics: dict[str, Any]) -> str:
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["KinoVista 3D Analytics Export"])
    writer.writerow(["Metric", "Value"])
    for k, v in analytics["summary"].items():
        writer.writerow([k, v])
    writer.writerow([])
    writer.writerow(["Show ID", "Movie", "Auditorium", "Start Time", "Total Seats", "Booked", "Occupancy %", "Revenue"])
    for s in analytics["shows"]:
        writer.writerow([
            s["show_id"],
            s["movie_title"],
            s["auditorium_name"],
            s["start_time"],
            s["total_seats"],
            s["booked_seats"],
            s["occupancy_pct"],
            s["revenue"],
        ])
    return buf.getvalue()


def export_analytics_pdf(analytics: dict[str, Any]) -> bytes:
    buf = io.BytesIO()
    c = canvas.Canvas(buf, pagesize=A4)
    w, h = A4
    c.setFont("Helvetica-Bold", 16)
    c.drawString(20 * mm, h - 25 * mm, "KinoVista 3D — Box Office & Occupancy Analytics")
    c.setFont("Helvetica", 10)
    y = h - 40 * mm
    for k, v in analytics["summary"].items():
        c.drawString(20 * mm, y, f"{k.replace('_', ' ').title()}: {v}")
        y -= 14
    y -= 10
    c.setFont("Helvetica-Bold", 11)
    c.drawString(20 * mm, y, "Show Performance")
    y -= 16
    c.setFont("Helvetica", 9)
    for s in analytics["shows"][:20]:
        c.drawString(
            20 * mm,
            y,
            f"#{s['show_id']} {s['movie_title']} | {s['start_time'][:16]} | Occ {s['occupancy_pct']}% ({s['booked_seats']}/{s['total_seats']}) | INR {s['revenue']:.2f}",
        )
        y -= 13
        if y < 25 * mm:
            c.showPage()
            y = h - 25 * mm
    c.showPage()
    c.save()
    return buf.getvalue()
