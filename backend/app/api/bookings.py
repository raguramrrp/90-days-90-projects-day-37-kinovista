from datetime import timezone
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Response
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from app.api.deps import get_current_user, get_current_user_optional, require_roles
from app.core.database import get_db
from app.models.booking import Booking, BookingSeat, CheckInEvent, QRValidationRecord, Show, Ticket
from app.models.cinema import Auditorium, Seat
from app.models.users import User
from app.schemas import CheckoutIn, ConfirmPaymentIn, QRVerifyIn
from app.services.booking_service import (
    BookingServiceError,
    cancel_booking,
    confirm_payment,
    create_booking_checkout,
    fail_payment,
    verify_and_checkin_ticket,
)
from app.services.ticket_service import (
    compute_nearest_entry_gate,
    generate_qr_data_url,
    generate_qr_png_bytes,
    generate_ticket_pdf_bytes,
)
from app.services.ws_manager import ws_manager

router = APIRouter(prefix="/api/bookings", tags=["bookings"])

_BOOKING_EAGER = (
    joinedload(Booking.booking_seats).joinedload(BookingSeat.seat).joinedload(Seat.coordinate),
    joinedload(Booking.payments),
    joinedload(Booking.ticket),
    joinedload(Booking.show).joinedload(Show.movie),
    joinedload(Booking.show).joinedload(Show.auditorium).joinedload(Auditorium.theatre),
)


def _iso_utc(dt) -> Optional[str]:
    if dt is None:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.isoformat()


def _serialize_booking(b: Booking, include_qr_data: bool = False) -> dict:
    pay = b.payments[-1] if b.payments else None
    t = b.ticket
    ticket_dict = None
    if t:
        ticket_dict = {
            "id": t.id,
            "ticket_token": t.ticket_token,
            "qr_payload": t.qr_payload,
            "status": t.status,
            "checked_in_at": _iso_utc(t.checked_in_at),
        }
        if include_qr_data:
            ticket_dict["qr_data_url"] = generate_qr_data_url(t.qr_payload)

    aud = b.show.auditorium if b.show else None
    theatre = aud.theatre if aud else None
    gate_info = compute_nearest_entry_gate(b)

    return {
        "id": b.id,
        "booking_reference": b.booking_reference,
        "user_id": b.user_id,
        "show_id": b.show_id,
        "movie_title": b.show.movie.title if b.show and b.show.movie else "",
        "movie_poster": b.show.movie.poster_url if b.show and b.show.movie else "",
        "theatre_name": theatre.name if theatre else "KinoVista Multiplex",
        "theatre_address": theatre.address if theatre else "High Ground Concourse, Tirunelveli",
        "auditorium_name": aud.name if aud else "",
        "show_start_time": _iso_utc(b.show.start_time) if b.show else None,
        "screen_format": b.show.screen_format if b.show else "",
        "nearest_entry_gate": gate_info,
        "customer_name": b.customer_name,
        "customer_email": b.customer_email,
        "customer_phone": b.customer_phone,
        "status": b.status,
        "seat_count": b.seat_count,
        "seats": [
            {
                "seat_id": bs.seat_id,
                "seat_code": bs.seat_code,
                "category": bs.category,
                "unit_price": bs.unit_price,
                "final_price": bs.final_price,
            }
            for bs in b.booking_seats
        ],
        "subtotal": b.subtotal,
        "discount_amount": b.discount_amount,
        "convenience_fee": b.convenience_fee,
        "tax_amount": b.tax_amount,
        "total_amount": b.total_amount,
        "promo_code": b.promo_code,
        "payment": {
            "id": pay.id,
            "provider": pay.provider,
            "provider_order_id": pay.provider_order_id,
            "provider_payment_id": pay.provider_payment_id,
            "status": pay.status,
        } if pay else None,
        "ticket": ticket_dict,
        "created_at": _iso_utc(b.created_at),
        "confirmed_at": _iso_utc(b.confirmed_at),
        "cancelled_at": _iso_utc(b.cancelled_at),
    }


@router.post("/checkout", status_code=201)
def checkout(
    body: CheckoutIn,
    user: Optional[User] = Depends(get_current_user_optional),
    db: Session = Depends(get_db),
):
    try:
        booking, payment, order_meta = create_booking_checkout(
            db=db,
            show_id=body.show_id,
            seat_ids=body.seat_ids,
            session_token=body.session_token,
            customer_name=body.customer_name,
            customer_email=body.customer_email,
            customer_phone=body.customer_phone,
            idempotency_key=body.idempotency_key,
            user_id=user.id if user else None,
            promo_code=body.promo_code,
        )
    except BookingServiceError as err:
        raise HTTPException(status_code=err.status_code, detail=err.message)

    booking = db.scalar(
        select(Booking).options(*_BOOKING_EAGER).where(Booking.id == booking.id)
    )
    return {
        "booking": _serialize_booking(booking),
        "payment_order": order_meta,
    }


@router.post("/{booking_id}/confirm")
async def confirm_booking_payment(
    booking_id: int,
    body: ConfirmPaymentIn,
    user: Optional[User] = Depends(get_current_user_optional),
    db: Session = Depends(get_db),
):
    try:
        booking, _ticket, seat_ids = confirm_payment(
            db=db,
            booking_id=booking_id,
            session_token=body.session_token,
            simulate_success=body.simulate_success,
            razorpay_payment_id=body.razorpay_payment_id,
            razorpay_signature=body.razorpay_signature,
            actor_user_id=user.id if user else None,
        )
    except BookingServiceError as err:
        if err.status_code == 402:
            b = db.get(Booking, booking_id)
            if b:
                await ws_manager.broadcast_show(
                    b.show_id,
                    {"event": "SEAT_RELEASED", "show_id": b.show_id, "seat_ids": [bs.seat_id for bs in b.booking_seats]},
                )
        raise HTTPException(status_code=err.status_code, detail=err.message)

    await ws_manager.broadcast_show(
        booking.show_id,
        {"event": "SEAT_BOOKED", "show_id": booking.show_id, "seat_ids": seat_ids},
    )

    booking = db.scalar(
        select(Booking).options(*_BOOKING_EAGER).where(Booking.id == booking.id)
    )
    return _serialize_booking(booking, include_qr_data=True)


@router.post("/{booking_id}/fail")
async def fail_booking_payment(
    booking_id: int,
    reason: str = "Payment abandoned by customer",
    db: Session = Depends(get_db),
):
    b = db.get(Booking, booking_id)
    if not b:
        raise HTTPException(status_code=404, detail="Booking not found.")
    show_id = b.show_id
    try:
        released_ids = fail_payment(db, booking_id=booking_id, reason=reason)
    except BookingServiceError as err:
        raise HTTPException(status_code=err.status_code, detail=err.message)
    if released_ids:
        await ws_manager.broadcast_show(
            show_id,
            {"event": "SEAT_RELEASED", "show_id": show_id, "seat_ids": released_ids},
        )
    return {"failed": True, "released_seat_ids": released_ids}


@router.get("/my")
def my_bookings(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    bookings = db.scalars(
        select(Booking)
        .options(*_BOOKING_EAGER)
        .where(Booking.user_id == user.id)
        .order_by(Booking.created_at.desc())
    ).unique().all()
    return [_serialize_booking(b, include_qr_data=True) for b in bookings]


@router.get("/all")
def all_bookings(
    _staff: User = Depends(require_roles("ADMIN", "BOOKING_OPERATOR")),
    db: Session = Depends(get_db),
):
    bookings = db.scalars(
        select(Booking)
        .options(*_BOOKING_EAGER)
        .order_by(Booking.created_at.desc())
        .limit(250)
    ).unique().all()
    return [_serialize_booking(b, include_qr_data=False) for b in bookings]


@router.get("/lookup/{booking_reference}")
def lookup_booking_by_ref(booking_reference: str, db: Session = Depends(get_db)):
    b = db.scalar(
        select(Booking)
        .options(*_BOOKING_EAGER)
        .where(Booking.booking_reference == booking_reference.strip().upper())
    )
    if not b:
        raise HTTPException(status_code=404, detail="Booking reference not found.")
    return _serialize_booking(b, include_qr_data=True)


@router.post("/{booking_id}/cancel")
async def cancel_booking_route(
    booking_id: int,
    reason: str = "Customer requested cancellation",
    user: Optional[User] = Depends(get_current_user_optional),
    db: Session = Depends(get_db),
):
    b_check = db.get(Booking, booking_id)
    if not b_check:
        raise HTTPException(status_code=404, detail="Booking not found.")
    if user:
        role = user.role.name if user.role else "CUSTOMER"
        if role not in ("ADMIN", "BOOKING_OPERATOR") and b_check.user_id not in (None, user.id):
            raise HTTPException(status_code=403, detail="Not permitted to cancel another user's booking.")
    try:
        booking, released_ids = cancel_booking(db, booking_id=booking_id, actor_user_id=user.id if user else None, reason=reason)
    except BookingServiceError as err:
        raise HTTPException(status_code=err.status_code, detail=err.message)

    if released_ids:
        await ws_manager.broadcast_show(
            booking.show_id,
            {"event": "SEAT_RELEASED", "show_id": booking.show_id, "seat_ids": released_ids},
        )
    return {"cancelled": True, "booking_reference": booking.booking_reference, "released_seat_ids": released_ids}


@router.get("/{booking_id}/ticket.png")
def download_ticket_qr_png(booking_id: int, db: Session = Depends(get_db)):
    ticket = db.scalar(select(Ticket).where(Ticket.booking_id == booking_id))
    if not ticket:
        raise HTTPException(status_code=404, detail="Ticket not found.")
    return Response(content=generate_qr_png_bytes(ticket.qr_payload), media_type="image/png")


@router.get("/{booking_id}/ticket.pdf")
def download_ticket_pdf(booking_id: int, db: Session = Depends(get_db)):
    booking = db.scalar(
        select(Booking)
        .options(*_BOOKING_EAGER)
        .where(Booking.id == booking_id)
    )
    if not booking or not booking.ticket:
        raise HTTPException(status_code=404, detail="Ticket not found.")
    pdf_bytes = generate_ticket_pdf_bytes(booking, booking.ticket)
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{booking.booking_reference}.pdf"'},
    )


@router.post("/entry/verify")
def verify_entry_qr(
    body: QRVerifyIn,
    operator: User = Depends(require_roles("ADMIN", "ENTRY_OPERATOR", "BOOKING_OPERATOR")),
    db: Session = Depends(get_db),
):
    return verify_and_checkin_ticket(
        db=db,
        submitted_code=body.code,
        operator_id=operator.id,
        expected_show_id=body.show_id,
        gate_name=body.gate_name,
        commit_checkin=body.commit_checkin,
    )


@router.get("/entry/logs")
def list_entry_logs(
    _operator: User = Depends(require_roles("ADMIN", "ENTRY_OPERATOR", "BOOKING_OPERATOR")),
    db: Session = Depends(get_db),
):
    logs = db.scalars(
        select(QRValidationRecord).order_by(QRValidationRecord.validated_at.desc()).limit(50)
    ).all()
    checkins = db.scalars(
        select(CheckInEvent).order_by(CheckInEvent.checked_in_at.desc()).limit(50)
    ).all()
    return {
        "validations": [
            {
                "id": r.id,
                "ticket_id": r.ticket_id,
                "submitted_token": r.submitted_token,
                "result": r.result,
                "notes": r.notes,
                "validated_at": r.validated_at.isoformat(),
            }
            for r in logs
        ],
        "checkins": [
            {
                "id": c.id,
                "ticket_id": c.ticket_id,
                "booking_id": c.booking_id,
                "show_id": c.show_id,
                "gate_name": c.gate_name,
                "checked_in_at": c.checked_in_at.isoformat(),
            }
            for c in checkins
        ],
    }
