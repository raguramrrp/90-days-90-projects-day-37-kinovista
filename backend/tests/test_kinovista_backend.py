from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from sqlalchemy import select

from app.models.booking import SeatLock, Show, ShowSeatInventory
from app.services.booking_service import BookingServiceError, expire_stale_locks, lock_seats
from app.services.layout_service import DEFAULT_LAYOUT_CONFIG


def _login(client, email: str, password: str) -> str:
    res = client.post("/api/auth/login", json={"email": email, "password": password})
    assert res.status_code == 200, res.text
    return res.json()["access_token"]


def test_auth_and_rbac_permissions(client):
    # Register new customer
    reg = client.post(
        "/api/auth/register",
        json={"email": "newfan@example.com", "full_name": "New Fan", "password": "Password123"},
    )
    assert reg.status_code == 201
    cust_token = reg.json()["access_token"]
    assert reg.json()["user"]["role"] == "CUSTOMER"

    # Customer cannot access admin pricing rules creation or analytics
    r_denied = client.post(
        "/api/pricing/rules",
        headers={"Authorization": f"Bearer {cust_token}"},
        json={"name": "Hack", "rule_type": "SPECIAL_EVENT", "multiplier": 0.5},
    )
    assert r_denied.status_code == 403

    r_analytics = client.get("/api/analytics/summary", headers={"Authorization": f"Bearer {cust_token}"})
    assert r_analytics.status_code == 403

    # Entry operator can verify QR endpoint (even if code invalid -> returns 200 with INVALID result)
    gate_token = _login(client, "gate@kinovista3d.com", "Gate@123")
    r_gate = client.post(
        "/api/bookings/entry/verify",
        headers={"Authorization": f"Bearer {gate_token}"},
        json={"code": "NONEXISTENT"},
    )
    assert r_gate.status_code == 200
    assert r_gate.json()["result"] == "INVALID"

    # Entry operator cannot publish layouts
    r_gate_pub = client.post(
        "/api/auditoriums/layouts/1/publish",
        headers={"Authorization": f"Bearer {gate_token}"},
    )
    assert r_gate_pub.status_code == 403


def test_layout_creation_versioning_and_show_binding(client):
    admin_token = _login(client, "admin@kinovista3d.com", "Admin@123")
    headers = {"Authorization": f"Bearer {admin_token}"}

    # Existing published layout 1 is referenced by seeded shows
    auds = client.get("/api/auditoriums").json()
    assert len(auds) >= 1
    aud_id = auds[0]["id"]
    orig_layout_id = auds[0]["published_layout_version_id"]

    # Create a new layout version with custom dimensions
    cfg = dict(DEFAULT_LAYOUT_CONFIG)
    cfg["row_count"] = 6
    cfg["left_block_seats"] = 2
    cfg["center_block_seats"] = 6
    cfg["right_block_seats"] = 2
    cfg["sections"] = [
        {"name": "Front", "code": "FR", "category": "EXECUTIVE", "base_price": 140.0, "color_hex": "#991B1B", "start_row": 0, "end_row": 2},
        {"name": "Balcony", "code": "BL", "category": "ROYAL_RECLINER", "base_price": 260.0, "color_hex": "#D97706", "start_row": 3, "end_row": 5},
    ]
    res_create = client.post(
        f"/api/auditoriums/{aud_id}/layouts",
        headers=headers,
        json={"name": "Compact Studio Layout", "config": cfg},
    )
    assert res_create.status_code == 201
    new_layout = res_create.json()
    assert new_layout["seat_count"] == 60  # 6 rows * 10 seats
    new_layout_id = new_layout["id"]

    # Edit an individual seat coordinate in the draft
    target_seat = new_layout["seats"][0]
    res_edit = client.patch(
        f"/api/auditoriums/layouts/{new_layout_id}/seats/{target_seat['id']}",
        headers=headers,
        json={"x": target_seat["x"] + 0.25, "is_accessible": True},
    )
    assert res_edit.status_code == 200
    assert res_edit.json()["branched_new_version"] is False

    # Publish the new layout
    res_pub = client.post(f"/api/auditoriums/layouts/{new_layout_id}/publish", headers=headers)
    assert res_pub.status_code == 200

    # Create a new show -> must bind to the newly published layout (60 seats)
    movies = client.get("/api/movies").json()
    start_dt = (datetime.now(timezone.utc) + timedelta(days=2)).isoformat()
    res_show = client.post(
        "/api/shows",
        headers=headers,
        json={"movie_id": movies[0]["id"], "auditorium_id": aud_id, "start_time": start_dt},
    )
    assert res_show.status_code == 201
    assert res_show.json()["layout_version_id"] == new_layout_id
    assert res_show.json()["seat_count"] == 60

    # Editing the now-referenced layout must auto-branch a new version instead of mutating historical layout
    res_branch = client.patch(
        f"/api/auditoriums/layouts/{new_layout_id}/seats/{target_seat['id']}",
        headers=headers,
        json={"yaw_deg": 5.0},
    )
    assert res_branch.status_code == 200
    assert res_branch.json()["branched_new_version"] is True
    assert res_branch.json()["layout_version_id"] != new_layout_id

    # Original show still has original layout
    shows = client.get("/api/shows").json()
    assert any(s["layout_version_id"] == orig_layout_id for s in shows)


def test_seat_locking_expiration_and_concurrent_booking_protection(client, test_db_engine):
    _engine, TestingSession = test_db_engine
    shows = client.get("/api/shows").json()
    show_id = shows[0]["id"]
    seat_payload = client.get(f"/api/shows/{show_id}/seats").json()
    seat_a = seat_payload["seats"][50]["seat_id"]
    seat_b = seat_payload["seats"][51]["seat_id"]

    # 1. Test lock expiration releases seat
    r_lock = client.post(
        f"/api/shows/{show_id}/locks",
        json={"seat_ids": [seat_a], "session_token": "sess_exp_1", "ttl_seconds": 60},
    )
    assert r_lock.status_code == 200

    # Force expires_at into the past in DB
    db = TestingSession()
    lk = db.scalar(select(SeatLock).where(SeatLock.show_id == show_id, SeatLock.seat_id == seat_a, SeatLock.status == "ACTIVE"))
    assert lk is not None
    lk.expires_at = datetime.now(timezone.utc) - timedelta(seconds=5)
    db.commit()
    released = expire_stale_locks(db, show_id=show_id)
    db.commit()
    assert seat_a in released.get(show_id, [])
    inv_a = db.scalar(select(ShowSeatInventory).where(ShowSeatInventory.show_id == show_id, ShowSeatInventory.seat_id == seat_a))
    assert inv_a.status == "AVAILABLE"
    db.close()

    # 2. Test simultaneous concurrent lock competition across 10 threads for seat_b -> strictly 1 winner!
    def _race(idx: int) -> str:
        db_local = TestingSession()
        try:
            lock_seats(db_local, show_id=show_id, seat_ids=[seat_b], session_token=f"race_sess_{idx}")
            return "WINNER"
        except BookingServiceError as err:
            if err.status_code == 409:
                return "CONFLICT"
            return f"ERR:{err.status_code}"
        finally:
            db_local.close()

    with ThreadPoolExecutor(max_workers=10) as pool:
        outcomes = list(pool.map(_race, range(10)))

    assert outcomes.count("WINNER") == 1, f"Expected 1 winner, got {outcomes}"
    assert outcomes.count("CONFLICT") == 9, f"Expected 9 conflicts, got {outcomes}"


def test_full_booking_payment_qr_checkin_cancellation_and_recommendations(client):
    cust_token = _login(client, "customer@kinovista3d.com", "Customer@123")
    gate_token = _login(client, "gate@kinovista3d.com", "Gate@123")
    admin_token = _login(client, "admin@kinovista3d.com", "Admin@123")

    shows = client.get("/api/shows").json()
    show_id = shows[0]["id"]

    # 1. Recommendation engine returns real geometry-based picks
    rec_res = client.post(
        f"/api/shows/{show_id}/recommendations",
        json={"group_size": 2, "budget_max": 300.0},
    )
    assert rec_res.status_code == 200
    rec = rec_res.json()
    assert rec["best_overall"] is not None
    assert rec["best_group"] is not None
    assert len(rec["best_group"]["seat_ids"]) == 2
    chosen_seats = rec["best_group"]["seat_ids"]

    # 2. Lock seats
    sess_token = "cust_session_alpha"
    r_lock = client.post(
        f"/api/shows/{show_id}/locks",
        headers={"Authorization": f"Bearer {cust_token}"},
        json={"seat_ids": chosen_seats, "session_token": sess_token},
    )
    assert r_lock.status_code == 200

    # 3. Payment failure rollback test
    r_chk_fail = client.post(
        "/api/bookings/checkout",
        headers={"Authorization": f"Bearer {cust_token}"},
        json={
            "show_id": show_id,
            "seat_ids": chosen_seats,
            "session_token": sess_token,
            "customer_name": "Priya",
            "customer_email": "customer@kinovista3d.com",
            "customer_phone": "9840010004",
            "idempotency_key": "idem_fail_001",
        },
    )
    assert r_chk_fail.status_code == 201
    fail_booking_id = r_chk_fail.json()["booking"]["id"]

    r_fail = client.post(f"/api/bookings/{fail_booking_id}/fail")
    assert r_fail.status_code == 200
    assert set(r_fail.json()["released_seat_ids"]) == set(chosen_seats)

    # Re-lock and complete booking with promo code + idempotency check
    assert client.post(
        f"/api/shows/{show_id}/locks",
        headers={"Authorization": f"Bearer {cust_token}"},
        json={"seat_ids": chosen_seats, "session_token": sess_token},
    ).status_code == 200

    r_chk = client.post(
        "/api/bookings/checkout",
        headers={"Authorization": f"Bearer {cust_token}"},
        json={
            "show_id": show_id,
            "seat_ids": chosen_seats,
            "session_token": sess_token,
            "customer_name": "Priya",
            "customer_email": "customer@kinovista3d.com",
            "customer_phone": "9840010004",
            "promo_code": "KINO10",
            "idempotency_key": "idem_ok_001",
        },
    )
    assert r_chk.status_code == 201
    booking_id = r_chk.json()["booking"]["id"]
    assert r_chk.json()["booking"]["discount_amount"] > 0

    # Duplicate checkout with same idempotency_key returns same booking
    r_chk_dup = client.post(
        "/api/bookings/checkout",
        headers={"Authorization": f"Bearer {cust_token}"},
        json={
            "show_id": show_id,
            "seat_ids": chosen_seats,
            "session_token": sess_token,
            "customer_name": "Priya",
            "customer_email": "customer@kinovista3d.com",
            "customer_phone": "9840010004",
            "promo_code": "KINO10",
            "idempotency_key": "idem_ok_001",
        },
    )
    assert r_chk_dup.json()["booking"]["id"] == booking_id

    # Confirm payment
    r_conf = client.post(
        f"/api/bookings/{booking_id}/confirm",
        headers={"Authorization": f"Bearer {cust_token}"},
        json={"session_token": sess_token, "simulate_success": True},
    )
    assert r_conf.status_code == 200
    confirmed = r_conf.json()
    assert confirmed["status"] == "CONFIRMED"
    assert confirmed["nearest_entry_gate"]["gate_name"]
    assert confirmed["theatre_name"]
    qr_payload = confirmed["ticket"]["qr_payload"]

    # QR PNG & PDF download work
    assert client.get(f"/api/bookings/{booking_id}/ticket.png").status_code == 200
    pdf_res = client.get(f"/api/bookings/{booking_id}/ticket.pdf")
    assert pdf_res.status_code == 200
    assert pdf_res.content.startswith(b"%PDF-")

    # Tampered QR rejected
    r_tamper = client.post(
        "/api/bookings/entry/verify",
        headers={"Authorization": f"Bearer {gate_token}"},
        json={"code": qr_payload[:-4] + "0000", "show_id": show_id},
    )
    assert r_tamper.json()["result"] == "INVALID"

    # Valid QR check-in succeeds once
    r_ok = client.post(
        "/api/bookings/entry/verify",
        headers={"Authorization": f"Bearer {gate_token}"},
        json={"code": qr_payload, "show_id": show_id},
    )
    assert r_ok.json()["result"] == "VALID"
    assert r_ok.json()["valid"] is True

    # Duplicate QR check-in rejected
    r_dup = client.post(
        "/api/bookings/entry/verify",
        headers={"Authorization": f"Bearer {gate_token}"},
        json={"code": qr_payload, "show_id": show_id},
    )
    assert r_dup.json()["result"] == "ALREADY_USED"
    assert r_dup.json()["valid"] is False

    # Analytics reflects real booking
    an = client.get("/api/analytics/summary", headers={"Authorization": f"Bearer {admin_token}"}).json()
    assert an["summary"]["total_tickets_sold"] == 2
    assert an["summary"]["total_revenue"] > 0


def test_dynamic_pricing_and_simulation_isolation(client):
    admin_token = _login(client, "admin@kinovista3d.com", "Admin@123")
    headers = {"Authorization": f"Bearer {admin_token}"}

    # Verify analytics starts empty (no fake bookings!)
    an_before = client.get("/api/analytics/summary", headers=headers).json()
    assert an_before["summary"]["total_tickets_sold"] == 0
    assert an_before["has_data"] is False

    auds = client.get("/api/auditoriums").json()
    layout_id = auds[0]["published_layout_version_id"]

    # Run simulation session (live step + stress test + occupancy)
    sim = client.post(
        "/api/simulation/sessions",
        headers=headers,
        json={"name": "Isolation Test", "mode": "LIVE_BOOKING", "layout_version_id": layout_id},
    ).json()
    sid = sim["id"]

    step_res = client.post(f"/api/simulation/sessions/{sid}/step", headers=headers, json={"num_customers": 10}).json()
    assert step_res["metrics"]["total_requests"] == 10

    seats = client.get(f"/api/auditoriums/layouts/{layout_id}").json()["seats"]
    stress_res = client.post(
        f"/api/simulation/sessions/{sid}/stress-test",
        headers=headers,
        json={"target_seat_id": seats[100]["id"], "concurrent_users": 8},
    ).json()
    assert stress_res["single_owner_verified"] is True
    assert stress_res["winners"] == 1
    assert stress_res["conflicts"] == 7

    # Production analytics MUST STILL be 0 after heavy simulation!
    an_after = client.get("/api/analytics/summary", headers=headers).json()
    assert an_after["summary"]["total_tickets_sold"] == 0
    assert an_after["summary"]["total_revenue"] == 0.0

    # Dynamic pricing toggle & preview
    shows = client.get("/api/shows").json()
    show_id = shows[0]["id"]
    p_sim = client.post(
        "/api/simulation/pricing-preview",
        headers=headers,
        json={
            "layout_version_id": layout_id,
            "occupancy_pct": 80.0,
            "hours_before_show": 2.0,
            "is_weekend": True,
            "demand_pricing_enabled": True,
        },
    ).json()
    assert p_sim["sections"][0]["simulated_price"] > p_sim["sections"][0]["base_price"]
    r_tog = client.post(f"/api/pricing/shows/{show_id}/demand-toggle?enabled=false", headers=headers)
    assert r_tog.status_code == 200
    assert r_tog.json()["demand_pricing_enabled"] is False
