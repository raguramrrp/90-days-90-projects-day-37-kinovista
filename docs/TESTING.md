# Testing & QA Documentation

## Automated Test Suites
1. **Backend Integration & Concurrency Suite** (`backend/tests/test_kinovista_backend.py`):
   - `test_auth_and_rbac_permissions`: Registration, login, RBAC enforcement across `CUSTOMER`, `ENTRY_OPERATOR`, and `ADMIN`.
   - `test_layout_creation_versioning_and_show_binding`: Custom layout generation, seat editing, publishing, show binding, and auto-branching when editing a referenced layout.
   - `test_seat_locking_expiration_and_concurrent_booking_protection`: Server-side lock expiration release + 10-thread parallel lock race proving strictly 1 winner and 9 conflicts.
   - `test_full_booking_payment_qr_checkin_cancellation_and_recommendations`: Geometry recommendations, payment failure rollback, promo code checkout, idempotency key deduplication, QR PNG/PDF export, tampered QR rejection, valid check-in, duplicate check-in rejection, and live analytics update.
   - `test_dynamic_pricing_and_simulation_isolation`: Verifies zero fabricated analytics, isolated simulation execution + parallel stress test, and dynamic pricing demand toggle.
2. **Frontend Unit & Component Suite** (`frontend/src/App.test.tsx`):
   - 2D accessible fallback seat map selection & status rendering.
   - Movie catalog & showtime API hydration.
   - Seat locking + live booking summary price calculation.

## Execution Command
```bat
test.bat
```
