import hashlib
import hmac
import json
import secrets
from datetime import datetime, timedelta, timezone
from typing import Any, Optional

import httpx
from sqlalchemy import select, func
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload

from app.core.config import get_settings
from app.core.database import atomic_write_tx
from app.core.security import build_qr_payload, generate_ticket_token, verify_qr_payload
from app.models.booking import (
    Booking,
    BookingSeat,
    CancellationRecord,
    CheckInEvent,
    Payment,
    QRValidationRecord,
    SeatLock,
    Show,
    ShowSeatInventory,
    Ticket,
)
from app.models.pricing import AuditLog, Promotion
from app.services.pricing_service import calculate_checkout_totals, refresh_show_dynamic_prices


class BookingServiceError(Exception):
    def __init__(self, message: str, status_code: int = 400):
        super().__init__(message)
        self.message = message
        self.status_code = status_code


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _as_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt


def expire_stale_locks(db: Session, show_id: Optional[int] = None) -> dict[int, list[int]]:
    """
    Expires ACTIVE locks whose expires_at <= now, releasing active_lock_key and restoring
    ShowSeatInventory to AVAILABLE where not already BOOKED/ADMIN_BLOCKED.
    Returns {show_id: [released_seat_id, ...]}.
    """
    now = _utcnow()
    stmt = select(SeatLock).where(SeatLock.status == "ACTIVE", SeatLock.expires_at <= now)
    if show_id is not None:
        stmt = stmt.where(SeatLock.show_id == show_id)

    expired = db.scalars(stmt).all()
    if not expired:
        return {}

    released: dict[int, list[int]] = {}
    for lock in expired:
        lock.status = "EXPIRED"
        lock.active_lock_key = None
        lock.released_at = now

        # Cancel any still-PENDING booking holding this seat if its lock expired
        pending_bs = db.scalar(
            select(BookingSeat).where(
                BookingSeat.show_id == lock.show_id,
                BookingSeat.seat_id == lock.seat_id,
                BookingSeat.active_booking_key.is_not(None),
            )
        )
        if pending_bs:
            booking = db.get(Booking, pending_bs.booking_id)
            if booking and booking.status == "PENDING":
                booking.status = "FAILED"
                for bs in booking.booking_seats:
                    bs.active_booking_key = None

        inv = db.scalar(
            select(ShowSeatInventory).where(
                ShowSeatInventory.show_id == lock.show_id,
                ShowSeatInventory.seat_id == lock.seat_id,
            )
        )
        if inv and inv.status == "LOCKED":
            inv.status = "AVAILABLE"
        released.setdefault(lock.show_id, []).append(lock.seat_id)

    db.flush()
    return released


def lock_seats(
    db: Session,
    show_id: int,
    seat_ids: list[int],
    session_token: str,
    user_id: Optional[int] = None,
    ttl_seconds: Optional[int] = None,
) -> tuple[list[SeatLock], list[int]]:
    """
    Atomically locks requested seats for a show.
    Raises BookingServiceError(409) if any seat is already locked, booked, or admin-blocked.
    Returns (locks, expired_released_seat_ids).
    """
    if not seat_ids:
        raise BookingServiceError("At least one seat must be selected.", 400)
    unique_seat_ids = sorted(set(seat_ids))
    settings = get_settings()
    ttl = ttl_seconds if ttl_seconds is not None else settings.SEAT_LOCK_TTL_SECONDS
    now = _utcnow()
    expires_at = now + timedelta(seconds=ttl)

    expired_map: dict[int, list[int]] = {}
    created_or_kept: list[SeatLock] = []

    try:
        with atomic_write_tx(db):
            expired_map = expire_stale_locks(db, show_id=show_id)
            show = db.get(Show, show_id)
            if not show or show.status not in ("ON_SALE", "SCHEDULED"):
                raise BookingServiceError("Show is not open for booking.", 404)

            inv_stmt = (
                select(ShowSeatInventory)
                .where(
                    ShowSeatInventory.show_id == show_id,
                    ShowSeatInventory.seat_id.in_(unique_seat_ids),
                )
                .order_by(ShowSeatInventory.seat_id)
            )
            if db.bind and db.bind.dialect.name != "sqlite":
                inv_stmt = inv_stmt.with_for_update()

            inventories = db.scalars(inv_stmt).all()
            if len(inventories) != len(unique_seat_ids):
                raise BookingServiceError("One or more seats do not belong to this show.", 404)

            inv_by_seat = {inv.seat_id: inv for inv in inventories}

            for sid in unique_seat_ids:
                inv = inv_by_seat[sid]
                if inv.status == "BOOKED":
                    raise BookingServiceError(f"Seat {inv.seat.seat_code} is already booked.", 409)
                if inv.status == "ADMIN_BLOCKED":
                    raise BookingServiceError(f"Seat {inv.seat.seat_code} is blocked by theatre management.", 409)

                existing_lock = db.scalar(
                    select(SeatLock).where(
                        SeatLock.show_id == show_id,
                        SeatLock.seat_id == sid,
                        SeatLock.status == "ACTIVE",
                    )
                )
                if existing_lock:
                    if existing_lock.session_token == session_token and (user_id is None or existing_lock.user_id in (None, user_id)):
                        existing_lock.expires_at = expires_at
                        if user_id is not None:
                            existing_lock.user_id = user_id
                        inv.status = "LOCKED"
                        created_or_kept.append(existing_lock)
                        continue
                    raise BookingServiceError(f"Seat {inv.seat.seat_code} is temporarily locked by another customer.", 409)

                if inv.status != "AVAILABLE":
                    raise BookingServiceError(f"Seat {inv.seat.seat_code} is not available ({inv.status}).", 409)

                lock = SeatLock(
                    show_id=show_id,
                    seat_id=sid,
                    user_id=user_id,
                    session_token=session_token,
                    active_lock_key=f"{show_id}:{sid}",
                    status="ACTIVE",
                    expires_at=expires_at,
                    renewal_count=0,
                )
                db.add(lock)
                inv.status = "LOCKED"
                created_or_kept.append(lock)

            db.flush()
    except IntegrityError:
        raise BookingServiceError("Concurrent lock conflict: another customer reserved one of these seats.", 409)

    return created_or_kept, expired_map.get(show_id, [])


def renew_locks(
    db: Session,
    show_id: int,
    seat_ids: list[int],
    session_token: str,
) -> list[SeatLock]:
    settings = get_settings()
    now = _utcnow()
    new_exp = now + timedelta(seconds=settings.SEAT_LOCK_TTL_SECONDS)

    with atomic_write_tx(db):
        expire_stale_locks(db, show_id=show_id)
        locks = db.scalars(
            select(SeatLock).where(
                SeatLock.show_id == show_id,
                SeatLock.seat_id.in_(seat_ids),
                SeatLock.session_token == session_token,
                SeatLock.status == "ACTIVE",
            )
        ).all()
        if len(locks) != len(set(seat_ids)):
            raise BookingServiceError("Active lock not found or expired for renewal.", 409)
        for lk in locks:
            if lk.renewal_count >= settings.MAX_LOCK_RENEWALS:
                raise BookingServiceError("Maximum lock renewal limit reached for these seats.", 400)
            lk.renewal_count += 1
            lk.expires_at = new_exp
        db.flush()
    return locks


def release_locks(
    db: Session,
    show_id: int,
    seat_ids: list[int],
    session_token: str,
) -> list[int]:
    now = _utcnow()
    released_ids: list[int] = []
    with atomic_write_tx(db):
        locks = db.scalars(
            select(SeatLock).where(
                SeatLock.show_id == show_id,
                SeatLock.seat_id.in_(seat_ids),
                SeatLock.session_token == session_token,
                SeatLock.status == "ACTIVE",
            )
        ).all()
        for lk in locks:
            lk.status = "RELEASED"
            lk.active_lock_key = None
            lk.released_at = now
            inv = db.scalar(
                select(ShowSeatInventory).where(
                    ShowSeatInventory.show_id == show_id,
                    ShowSeatInventory.seat_id == lk.seat_id,
                )
            )
            if inv and inv.status == "LOCKED":
                inv.status = "AVAILABLE"
            released_ids.append(lk.seat_id)
        db.flush()
    return released_ids


def _create_razorpay_order_if_configured(amount_inr: float, receipt: str) -> dict[str, Any]:
    settings = get_settings()
    if not settings.razorpay_configured:
        return {
            "provider": "SIMULATION",
            "order_id": f"sim_order_{secrets.token_hex(6)}",
            "key_id": "",
            "mode": "PAYMENT_SIMULATION",
        }

    amount_paise = int(round(amount_inr * 100))
    try:
        resp = httpx.post(
            "https://api.razorpay.com/v1/orders",
            auth=(settings.RAZORPAY_KEY_ID, settings.RAZORPAY_KEY_SECRET),
            json={"amount": amount_paise, "currency": "INR", "receipt": receipt, "payment_capture": 1},
            timeout=10.0,
        )
        resp.raise_for_status()
        data = resp.json()
        return {
            "provider": "RAZORPAY_TEST",
            "order_id": data["id"],
            "key_id": settings.RAZORPAY_KEY_ID,
            "mode": "RAZORPAY_TEST",
        }
    except Exception as exc:
        raise BookingServiceError(f"Razorpay Test order creation failed: {exc}", 502)


def create_booking_checkout(
    db: Session,
    show_id: int,
    seat_ids: list[int],
    session_token: str,
    customer_name: str,
    customer_email: str,
    customer_phone: str,
    idempotency_key: str,
    user_id: Optional[int] = None,
    promo_code: Optional[str] = None,
) -> tuple[Booking, Payment, dict[str, Any]]:
    unique_seat_ids = sorted(set(seat_ids))
    if not unique_seat_ids:
        raise BookingServiceError("No seats specified for checkout.", 400)

    # Idempotency check
    existing = db.scalar(
        select(Booking)
        .options(joinedload(Booking.booking_seats), joinedload(Booking.payments), joinedload(Booking.ticket))
        .where(Booking.idempotency_key == idempotency_key)
    )
    if existing:
        pay = existing.payments[-1]
        return existing, pay, {
            "provider": pay.provider,
            "order_id": pay.provider_order_id,
            "key_id": get_settings().RAZORPAY_KEY_ID if pay.provider == "RAZORPAY_TEST" else "",
            "mode": "RAZORPAY_TEST" if pay.provider == "RAZORPAY_TEST" else "PAYMENT_SIMULATION",
        }

    now = _utcnow()
    try:
        with atomic_write_tx(db):
            expire_stale_locks(db, show_id=show_id)
            show = db.get(Show, show_id)
            if not show:
                raise BookingServiceError("Show not found.", 404)

            locks = db.scalars(
                select(SeatLock).where(
                    SeatLock.show_id == show_id,
                    SeatLock.seat_id.in_(unique_seat_ids),
                    SeatLock.session_token == session_token,
                    SeatLock.status == "ACTIVE",
                    SeatLock.expires_at > now,
                )
            ).all()
            if len(locks) != len(unique_seat_ids):
                raise BookingServiceError(
                    "Seat lock missing or expired. Please re-select your seats before checkout.", 409
                )

            inv_stmt = (
                select(ShowSeatInventory)
                .where(
                    ShowSeatInventory.show_id == show_id,
                    ShowSeatInventory.seat_id.in_(unique_seat_ids),
                )
                .order_by(ShowSeatInventory.seat_id)
            )
            if db.bind and db.bind.dialect.name != "sqlite":
                inv_stmt = inv_stmt.with_for_update()
            inventories = db.scalars(inv_stmt).all()
            if len(inventories) != len(unique_seat_ids):
                raise BookingServiceError("Seat inventory mismatch.", 404)

            for inv in inventories:
                if inv.status == "BOOKED":
                    raise BookingServiceError(f"Seat {inv.seat.seat_code} is already booked.", 409)
                if inv.status == "ADMIN_BLOCKED":
                    raise BookingServiceError(f"Seat {inv.seat.seat_code} is admin-blocked.", 409)

            unit_prices = [inv.dynamic_price for inv in inventories]
            totals = calculate_checkout_totals(db, unit_prices=unit_prices, promo_code=promo_code)

            ref = f"KV-{secrets.token_hex(3).upper()}-{secrets.token_hex(2).upper()}"
            booking = Booking(
                booking_reference=ref,
                user_id=user_id,
                show_id=show_id,
                customer_name=customer_name,
                customer_email=customer_email,
                customer_phone=customer_phone,
                status="PENDING",
                seat_count=len(inventories),
                subtotal=totals["subtotal"],
                discount_amount=totals["discount_amount"],
                convenience_fee=totals["convenience_fee"],
                tax_amount=totals["tax_amount"],
                total_amount=totals["total_amount"],
                promo_code=totals["applied_promo"],
                idempotency_key=idempotency_key,
            )
            db.add(booking)
            db.flush()

            ratio = (totals["subtotal"] - totals["discount_amount"]) / max(0.01, totals["subtotal"])
            for inv in inventories:
                db.add(
                    BookingSeat(
                        booking_id=booking.id,
                        show_id=show_id,
                        seat_id=inv.seat_id,
                        active_booking_key=f"{show_id}:{inv.seat_id}",
                        seat_code=inv.seat.seat_code,
                        category=inv.seat.category,
                        unit_price=inv.dynamic_price,
                        final_price=round(inv.dynamic_price * ratio, 2),
                    )
                )

            order_meta = _create_razorpay_order_if_configured(totals["total_amount"], ref)
            payment = Payment(
                booking_id=booking.id,
                provider=order_meta["provider"],
                provider_order_id=order_meta["order_id"],
                amount=totals["total_amount"],
                currency="INR",
                status="CREATED",
                idempotency_key=f"pay_{idempotency_key}",
                raw_payload_json=json.dumps(order_meta),
            )
            db.add(payment)
            db.flush()
    except IntegrityError:
        raise BookingServiceError("Seat already claimed by a concurrent booking.", 409)

    return booking, payment, order_meta


def confirm_payment(
    db: Session,
    booking_id: int,
    session_token: str,
    simulate_success: bool = True,
    razorpay_payment_id: Optional[str] = None,
    razorpay_signature: Optional[str] = None,
    actor_user_id: Optional[int] = None,
) -> tuple[Booking, Ticket, list[int]]:
    settings = get_settings()
    now = _utcnow()
    seat_ids: list[int] = []

    with atomic_write_tx(db):
        expire_stale_locks(db)
        booking = db.scalar(
            select(Booking)
            .options(joinedload(Booking.booking_seats), joinedload(Booking.payments), joinedload(Booking.ticket))
            .where(Booking.id == booking_id)
        )
        if not booking:
            raise BookingServiceError("Booking not found.", 404)

        if booking.status == "CONFIRMED" and booking.ticket:
            return booking, booking.ticket, [bs.seat_id for bs in booking.booking_seats]

        if booking.status != "PENDING":
            raise BookingServiceError(f"Booking cannot be confirmed from status {booking.status}.", 409)

        payment = booking.payments[-1] if booking.payments else None
        if not payment:
            raise BookingServiceError("Payment record missing.", 400)

        seat_ids = [bs.seat_id for bs in booking.booking_seats]

        # Verify locks are still active & owned by this session
        locks = db.scalars(
            select(SeatLock).where(
                SeatLock.show_id == booking.show_id,
                SeatLock.seat_id.in_(seat_ids),
                SeatLock.session_token == session_token,
                SeatLock.status == "ACTIVE",
                SeatLock.expires_at > now,
            )
        ).all()
        if len(locks) != len(seat_ids):
            booking.status = "FAILED"
            payment.status = "FAILED"
            payment.failure_reason = "Seat lock expired before payment confirmation"
            for bs in booking.booking_seats:
                bs.active_booking_key = None
            raise BookingServiceError("Seat lock expired before payment completed.", 409)

        if not simulate_success:
            _rollback_failed_booking_in_tx(db, booking, payment, locks, "Payment declined / cancelled by user")
            raise BookingServiceError("Payment failed. Seat locks released.", 402)

        if payment.provider == "RAZORPAY_TEST":
            if not (razorpay_payment_id and razorpay_signature):
                raise BookingServiceError("Razorpay payment_id and signature required.", 400)
            msg = f"{payment.provider_order_id}|{razorpay_payment_id}".encode("utf-8")
            expected = hmac.new(settings.RAZORPAY_KEY_SECRET.encode("utf-8"), msg, hashlib.sha256).hexdigest()
            if not hmac.compare_digest(expected, razorpay_signature):
                _rollback_failed_booking_in_tx(db, booking, payment, locks, "Invalid Razorpay signature")
                raise BookingServiceError("Payment signature verification failed.", 400)
            payment.provider_payment_id = razorpay_payment_id
            payment.provider_signature = razorpay_signature
        else:
            payment.provider_payment_id = razorpay_payment_id or f"sim_pay_{secrets.token_hex(6)}"
            payment.provider_signature = "simulation_verified"

        payment.status = "CAPTURED"
        booking.status = "CONFIRMED"
        booking.confirmed_at = now

        for lk in locks:
            lk.status = "CONVERTED"
            lk.active_lock_key = None
            lk.released_at = now

        invs = db.scalars(
            select(ShowSeatInventory).where(
                ShowSeatInventory.show_id == booking.show_id,
                ShowSeatInventory.seat_id.in_(seat_ids),
            )
        ).all()
        for inv in invs:
            inv.status = "BOOKED"

        if booking.promo_code:
            promo = db.scalar(select(Promotion).where(Promotion.code == booking.promo_code))
            if promo:
                promo.used_count += 1

        token = generate_ticket_token()
        sig, qr_payload = build_qr_payload(token, booking.show_id, booking.id)
        ticket = Ticket(
            booking_id=booking.id,
            show_id=booking.show_id,
            ticket_token=token,
            qr_signature=sig,
            qr_payload=qr_payload,
            status="VALID",
        )
        db.add(ticket)
        booking.ticket = ticket
        db.add(
            AuditLog(
                actor_user_id=actor_user_id or booking.user_id,
                action="BOOKING_CONFIRMED",
                entity_type="Booking",
                entity_id=str(booking.id),
                details_json=json.dumps({"ref": booking.booking_reference, "seats": seat_ids, "total": booking.total_amount}),
            )
        )
        db.flush()

        show = db.get(Show, booking.show_id)
        if show:
            refresh_show_dynamic_prices(db, show, reason="Post-booking demand check")

    return booking, ticket, seat_ids


def _rollback_failed_booking_in_tx(
    db: Session,
    booking: Booking,
    payment: Payment,
    locks: list[SeatLock],
    reason: str,
) -> None:
    now = _utcnow()
    booking.status = "FAILED"
    payment.status = "FAILED"
    payment.failure_reason = reason
    for bs in booking.booking_seats:
        bs.active_booking_key = None
    for lk in locks:
        lk.status = "RELEASED"
        lk.active_lock_key = None
        lk.released_at = now
    invs = db.scalars(
        select(ShowSeatInventory).where(
            ShowSeatInventory.show_id == booking.show_id,
            ShowSeatInventory.seat_id.in_([bs.seat_id for bs in booking.booking_seats]),
        )
    ).all()
    for inv in invs:
        if inv.status == "LOCKED":
            inv.status = "AVAILABLE"
    db.flush()


def fail_payment(
    db: Session,
    booking_id: int,
    reason: str = "Payment failed or abandoned",
) -> list[int]:
    released_ids: list[int] = []
    with atomic_write_tx(db):
        booking = db.scalar(
            select(Booking)
            .options(joinedload(Booking.booking_seats), joinedload(Booking.payments))
            .where(Booking.id == booking_id)
        )
        if not booking:
            raise BookingServiceError("Booking not found.", 404)
        if booking.status == "CONFIRMED":
            raise BookingServiceError("Confirmed booking cannot be marked failed.", 409)
        if booking.status == "FAILED":
            return []
        payment = booking.payments[-1]
        seat_ids = [bs.seat_id for bs in booking.booking_seats]
        locks = db.scalars(
            select(SeatLock).where(
                SeatLock.show_id == booking.show_id,
                SeatLock.seat_id.in_(seat_ids),
                SeatLock.status == "ACTIVE",
            )
        ).all()
        _rollback_failed_booking_in_tx(db, booking, payment, locks, reason)
        released_ids = seat_ids
    return released_ids


def cancel_booking(
    db: Session,
    booking_id: int,
    actor_user_id: Optional[int],
    reason: str = "Customer requested cancellation",
) -> tuple[Booking, list[int]]:
    now = _utcnow()
    seat_ids: list[int] = []
    with atomic_write_tx(db):
        booking = db.scalar(
            select(Booking)
            .options(joinedload(Booking.booking_seats), joinedload(Booking.payments), joinedload(Booking.ticket))
            .where(Booking.id == booking_id)
        )
        if not booking:
            raise BookingServiceError("Booking not found.", 404)
        if booking.status == "CANCELLED":
            return booking, []
        if booking.status != "CONFIRMED":
            raise BookingServiceError(f"Only confirmed bookings can be cancelled (current: {booking.status}).", 409)
        if booking.ticket and booking.ticket.status == "USED":
            raise BookingServiceError("Cannot cancel a ticket that has already been checked in.", 409)

        booking.status = "CANCELLED"
        booking.cancelled_at = now
        if booking.ticket:
            booking.ticket.status = "CANCELLED"

        for bs in booking.booking_seats:
            bs.active_booking_key = None
            seat_ids.append(bs.seat_id)

        invs = db.scalars(
            select(ShowSeatInventory).where(
                ShowSeatInventory.show_id == booking.show_id,
                ShowSeatInventory.seat_id.in_(seat_ids),
            )
        ).all()
        for inv in invs:
            if inv.status == "BOOKED":
                inv.status = "AVAILABLE"

        for p in booking.payments:
            if p.status == "CAPTURED":
                p.status = "REFUNDED"

        db.add(
            CancellationRecord(
                booking_id=booking.id,
                cancelled_by_id=actor_user_id,
                reason=reason,
                refund_amount=booking.total_amount,
                refund_status="PROCESSED",
            )
        )
        db.add(
            AuditLog(
                actor_user_id=actor_user_id,
                action="BOOKING_CANCELLED",
                entity_type="Booking",
                entity_id=str(booking.id),
                details_json=json.dumps({"ref": booking.booking_reference, "reason": reason}),
            )
        )
        db.flush()
    return booking, seat_ids


def verify_and_checkin_ticket(
    db: Session,
    submitted_code: str,
    operator_id: Optional[int],
    expected_show_id: Optional[int] = None,
    gate_name: str = "Main Entry Gate A",
    commit_checkin: bool = True,
) -> dict[str, Any]:
    raw = submitted_code.strip()
    now = _utcnow()

    with atomic_write_tx(db):
        ticket: Optional[Ticket] = None
        is_qr_payload = raw.startswith("KV1|")

        if is_qr_payload:
            parts = raw.split("|")
            if len(parts) == 3:
                ticket = db.scalar(select(Ticket).where(Ticket.ticket_token == parts[1]))
            if not ticket or not verify_qr_payload(raw, ticket.ticket_token, ticket.show_id, ticket.booking_id):
                db.add(
                    QRValidationRecord(
                        ticket_id=ticket.id if ticket else None,
                        submitted_token=raw[:180],
                        operator_id=operator_id,
                        result="INVALID",
                        notes="Cryptographic QR signature mismatch or unknown token",
                    )
                )
                db.flush()
                return {
                    "result": "INVALID",
                    "valid": False,
                    "message": "Invalid or tampered QR ticket signature.",
                    "ticket": None,
                }
        else:
            # Manual lookup by booking_reference or ticket_token
            ticket = db.scalar(select(Ticket).where(Ticket.ticket_token == raw.upper()))
            if not ticket:
                booking = db.scalar(select(Booking).where(Booking.booking_reference == raw.upper()))
                if booking:
                    ticket = booking.ticket
            if not ticket:
                db.add(
                    QRValidationRecord(
                        ticket_id=None,
                        submitted_token=raw[:180],
                        operator_id=operator_id,
                        result="INVALID",
                        notes="Reference or token not found",
                    )
                )
                db.flush()
                return {
                    "result": "INVALID",
                    "valid": False,
                    "message": "No ticket found matching that token or booking reference.",
                    "ticket": None,
                }

        booking = db.scalar(
            select(Booking)
            .options(joinedload(Booking.booking_seats), joinedload(Booking.show))
            .where(Booking.id == ticket.booking_id)
        )

        if expected_show_id is not None and ticket.show_id != expected_show_id:
            db.add(
                QRValidationRecord(
                    ticket_id=ticket.id,
                    submitted_token=raw[:180],
                    operator_id=operator_id,
                    result="WRONG_SHOW",
                    notes=f"Ticket belongs to show {ticket.show_id}, expected {expected_show_id}",
                )
            )
            db.flush()
            return {
                "result": "WRONG_SHOW",
                "valid": False,
                "message": "Ticket is valid for a different showtime.",
                "booking_reference": booking.booking_reference if booking else None,
                "ticket_token": ticket.ticket_token,
            }

        if ticket.status == "CANCELLED" or (booking and booking.status == "CANCELLED"):
            db.add(
                QRValidationRecord(
                    ticket_id=ticket.id,
                    submitted_token=raw[:180],
                    operator_id=operator_id,
                    result="CANCELLED",
                    notes="Cancelled booking attempted entry",
                )
            )
            db.flush()
            return {
                "result": "CANCELLED",
                "valid": False,
                "message": "This ticket has been cancelled and cannot be used for entry.",
                "booking_reference": booking.booking_reference if booking else None,
                "ticket_token": ticket.ticket_token,
            }

        if ticket.status == "USED":
            db.add(
                QRValidationRecord(
                    ticket_id=ticket.id,
                    submitted_token=raw[:180],
                    operator_id=operator_id,
                    result="ALREADY_USED",
                    notes=f"Duplicate entry rejected; originally checked in at {ticket.checked_in_at}",
                )
            )
            db.flush()
            return {
                "result": "ALREADY_USED",
                "valid": False,
                "message": f"Ticket already checked in at {ticket.checked_in_at.isoformat() if ticket.checked_in_at else 'earlier'}. Duplicate entry denied.",
                "booking_reference": booking.booking_reference if booking else None,
                "ticket_token": ticket.ticket_token,
                "checked_in_at": ticket.checked_in_at,
            }

        if commit_checkin:
            ticket.status = "USED"
            ticket.checked_in_at = now
            ticket.checked_in_by_id = operator_id
            db.add(
                CheckInEvent(
                    ticket_id=ticket.id,
                    booking_id=ticket.booking_id,
                    show_id=ticket.show_id,
                    operator_id=operator_id,
                    gate_name=gate_name,
                    checked_in_at=now,
                )
            )

        db.add(
            QRValidationRecord(
                ticket_id=ticket.id,
                submitted_token=raw[:180],
                operator_id=operator_id,
                result="VALID",
                notes="Checked in" if commit_checkin else "Verified (preview)",
            )
        )
        db.flush()

        seats = [bs.seat_code for bs in booking.booking_seats] if booking else []
        return {
            "result": "VALID",
            "valid": True,
            "message": "Valid ticket — entry granted." if commit_checkin else "Ticket verified.",
            "ticket_token": ticket.ticket_token,
            "booking_reference": booking.booking_reference if booking else None,
            "customer_name": booking.customer_name if booking else None,
            "seats": seats,
            "show_id": ticket.show_id,
            "movie_title": booking.show.movie.title if booking and booking.show and booking.show.movie else None,
            "auditorium_name": booking.show.auditorium.name if booking and booking.show and booking.show.auditorium else None,
            "checked_in_at": ticket.checked_in_at,
        }
