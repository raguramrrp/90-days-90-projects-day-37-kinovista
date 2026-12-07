# KinoVista 3D — Realistic 3D Cinema Auditorium & Smart Ticketing Platform

[![Day 37](https://img.shields.io/badge/90%20Days%20Challenge-Day%2037-dc2626)](#)
[![FastAPI](https://img.shields.io/badge/Backend-FastAPI%20%2B%20SQLAlchemy%202.0-009688)](#technology-stack)
[![Three.js](https://img.shields.io/badge/3D-Three.js%20%2B%20React%20Three%20Fiber-111827)](#technology-stack)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

> **Day 37 of the 90 Days – 90 Projects Challenge**
> An end-to-end, full-stack cinema ticketing, theatre administration, and 3D simulation platform centered around an interactive, physically based 3D auditorium reconstruction.

---

## 1. Problem Statement & Motivation
Conventional movie-ticketing websites reduce auditorium selection to flat 2D grids that hide sightlines, viewing angles, screen distance, elevation rake, and room acoustics. Conversely, theatre operations teams rarely have an integrated 3D layout editor, versioned seat inventory, and isolated concurrency/pricing simulation lab connected to the same database.

**KinoVista 3D** solves both sides in one cohesive platform:
- **Customers** explore a realistic 3D cinema auditorium, sit inside any seat in first-person view, receive geometry-driven seat & group recommendations, lock seats atomically via WebSockets, and check out to receive cryptographically signed QR tickets.
- **Theatre Administrators & Operators** design/version 3D layouts, toggle dynamic pricing rules, verify QR passes at the entry gate, inspect real database-driven analytics, and stress-test concurrent seat locking inside an isolated 3D Simulation Laboratory.

*(Note on Auditorium Reconstruction: The default **Screen 1 — Grand Velvet Auditorium** interior is an independent, configurable 3D architectural reconstruction inspired by public interior references—featuring a red-cove coffered acoustic ceiling, gold-trimmed crimson curtain wall bays, scalloped screen pelmet, red/black push-back seating, and lift accessibility. It uses no third-party theatre trademarks or branding, and exact dimensions/row counts are explicitly marked as editable in the 3D Layout Editor.)*

---

## 2. Objectives & Intended Users
- **Moviegoers (Customer Portal)**: Discover movies/showtimes, inspect 3D seat sightlines, lock seats with live countdowns, apply promo codes, and manage downloadable PDF/QR passes.
- **Theatre Administrators**: Manage movies, shows, auditoriums, versioned 3D layouts, dynamic pricing engines, RBAC users, and live box-office analytics.
- **Box Office & Gate Entry Operators**: Manage operational seat blocking and validate/check-in guest QR passes with duplicate-scan protection.
- **AI/DS & Systems Engineers**: Benchmark geometric seat-scoring algorithms, demand-pricing elasticities, and multi-threaded transactional concurrency invariants.

---

## 3. Key Features
- **High-Realism Interactive 3D Auditorium (`Three.js` + `React Three Fiber` + `Drei`)**:
  - Multi-part procedural `.glb` cinema seat and surround speaker models (`scripts/build_assets.py`) rendered via 5 synchronized `InstancedMesh` layers for smooth performance across 352+ individually clickable seats.
  - Coffered crimson-lit acoustic ceiling, gold-trimmed red velvet & backlit wall bays, scalloped proscenium valance, angled surround & Atmos speakers, emergency exit doors, and raked stepped risers.
  - Camera presets (`Rear Overview`, `Front Stage View`, `Side Balcony`, `Sit in Seat` first-person sightline preview, bounded `OrbitControls` preventing wall/floor clipping), Movie vs Inspection lighting modes, aspect ratio masking (`2.39:1`, `1.85:1`, `16:9`), custom test slide upload, and a synchronized **2D Accessibility Seat Map Fallback**.
- **Real-Time Seat Locking & Concurrency Protection**:
  - Server-authoritative 5-minute seat reservations (`SeatLock`) with live WebSocket broadcasts (`/ws/shows/{show_id}`), lock renewal, background + lazy lock expiration, and payment failure/abandonment rollback.
  - Transactional atomicity (`BEGIN IMMEDIATE` on SQLite WAL / `SELECT ... FOR UPDATE` on PostgreSQL + unique active constraint keys `active_lock_key` and `active_booking_key`) preventing double-booking under parallel contention.
- **Geometry-Based Seat & Group Recommendations**:
  - Computes distance to screen, horizontal off-axis angle, vertical elevation angle, and screen field-of-view from real 3D `(x, y, z)` coordinates to recommend **Best Overall**, **Best Centre**, **Best Budget**, and **Best Group Adjacent** seats with explainable score breakdowns.
- **Dynamic Pricing Engine & Promotions**:
  - Configurable rules (`WEEKEND`, `DEMAND_SURGE`, `TIME_TO_SHOW`, `SPECIAL_EVENT`), per-show demand toggle, promo codes (`KINO10`, `VELVET50`), and `PricingHistory` audit log.
- **Checkout, Razorpay Test Mode & Signed QR Ticketing**:
  - Supports Razorpay Test Mode via environment variables or explicit **Payment Simulation Mode** when keys are unset.
  - Issues HMAC-SHA256 signed opaque QR payloads (`KV1|<token>|<sig>`) with downloadable PNG & ReportLab PDF tickets—no customer PII embedded in the QR payload.
- **Gate Entry QR Scanner**:
  - Browser webcam QR scanning (`jsQR`) with camera selection + manual booking reference fallback, enforcing atomic single-use check-in (`VALID`, `ALREADY_USED`, `CANCELLED`, `INVALID`, `WRONG_SHOW`).
- **Interactive 3D Auditorium Editor & Versioning**:
  - Visual 3D seat nudge/rotate/delete/add + Structured layout generator. Editing a layout already referenced by shows automatically branches a new `DRAFT` version to protect historical bookings.
- **Isolated 3D Simulation Laboratory**:
  - Walkthrough & lighting tester, live multi-customer contention simulator, multi-threaded **Concurrency Stress Test** (`Single Owner Verified`), occupancy pattern generator, dynamic pricing simulator, and side-by-side viewing-angle comparator. Strictly isolated from production `bookings` and `analytics`.

---

## 4. Screenshots

| Movie Discovery & Catalog | 3D Auditorium Seat Booking |
| :---: | :---: |
| ![Home Discovery](screenshots/home-discovery.png) | ![3D Auditorium](screenshots/auditorium-3d-booking.png) |

| Smart Recommendations & Live Lock | Booking Confirmation & Signed QR Pass |
| :---: | :---: |
| ![Seat Selection Locked](screenshots/seat-selection-locked.png) | ![Booking Confirmed QR](screenshots/booking-confirmed-qr.png) |

| Interactive 3D Layout Editor | 3D Simulation Lab (Concurrency Stress Test) |
| :---: | :---: |
| ![Admin 3D Editor](screenshots/admin-3d-editor.png) | ![Simulation Lab 3D](screenshots/simulation-lab-3d.png) |

---

## 5. Architecture Overview
See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the full system diagram, database entity list (26 tables), and concurrency protocol.

- **Backend**: FastAPI REST + WebSockets, SQLAlchemy 2.0 ORM, Alembic migrations, Pydantic v2 settings & validation, PyJWT + bcrypt RBAC (`CUSTOMER`, `ADMIN`, `BOOKING_OPERATOR`, `ENTRY_OPERATOR`), ReportLab PDF + `qrcode` PNG generation.
- **Frontend**: React 18, TypeScript, Vite, Tailwind CSS, `@react-three/fiber`, `@react-three/drei`, `three`, TanStack Query, Zustand, Recharts, `jsqr`.
- **Database**: Zero-config SQLite WAL mode by default on Windows (`data/kinovista.db`), with Alembic + `docker-compose.yml` ready for PostgreSQL (`DATABASE_URL=postgresql+psycopg://...`).

---

## 6. Project Directory Structure
```text
90-days-90-projects-day-37-kinovista/
├── .env.example
├── .gitignore
├── DEMO_SCRIPT.md
├── LICENSE
├── QUICKSTART.md
├── README.md
├── docker-compose.yml
├── setup.bat
├── run.bat
├── test.bat
├── backend/
│   ├── alembic/                  # Alembic migrations
│   ├── app/
│   │   ├── api/                  # FastAPI routers (auth, movies, auditoriums, shows, bookings, pricing, analytics, simulation)
│   │   ├── core/                 # Config, DB transactions, JWT & HMAC security
│   │   ├── models/               # 26 normalized SQLAlchemy models
│   │   ├── schemas/              # Pydantic request/response schemas
│   │   └── services/             # Locking, pricing, recommendations, QR/PDF, simulation, WS manager, seeding
│   ├── tests/                    # Pytest integration & concurrency test suite
│   ├── alembic.ini
│   ├── pyproject.toml
│   └── requirements.txt
├── frontend/
│   ├── public/
│   │   ├── models/               # Procedural cinema_seat.glb & speaker_cabinet.glb
│   │   └── posters/              # Copyright-free original SVG posters
│   └── src/
│       ├── api/                  # Typed fetch & WebSocket helpers
│       ├── components/three/     # AuditoriumScene, AuditoriumArchitecture, InstancedSeats, SeatMap2D
│       ├── components/ui/        # CustomerNavbar
│       ├── pages/customer/       # HomePage, BookingPage, MyTicketsPage
│       ├── pages/admin/          # AdminLayout, Overview, Editor, Scanner, Analytics, Movies/Shows/Pricing/Settings
│       └── pages/sim/            # SimulationLabPage
├── docs/                         # PROJECT_OVERVIEW, ARCHITECTURE, USER_GUIDE, DEVELOPMENT_NOTES, TESTING, TROUBLESHOOTING
├── data/                         # Local runtime DB directory & asset attribution README
├── screenshots/                  # Verified Playwright WebGL & UI screenshots
└── scripts/
    ├── build_assets.py           # Procedural glTF 2.0 (.glb) generator
    └── e2e_verify.py             # Live Playwright end-to-end & screenshot verification
```

---

## 7. Prerequisites & Windows Setup
- **Python 3.11+** (tested on Python 3.14.7)
- **Node.js 18+** & npm (tested on Node v24.19.0 / npm 11.17.0)
- Optional: Docker Desktop (for running PostgreSQL via `docker-compose.yml`)

### Step-by-Step Windows Installation
1. Clone or open the project folder `90-days-90-projects-day-37-kinovista`.
2. Run the automated setup script (creates `.venv`, installs Python + Node packages, builds `.glb` models, runs Alembic migrations, creates `.env` if absent without overwriting existing `.env`):
   ```bat
   setup.bat
   ```
3. Start the backend (`http://127.0.0.1:8000`) and frontend (`http://localhost:5173`):
   ```bat
   run.bat
   ```
4. Manual instructions and PostgreSQL configuration are documented in [QUICKSTART.md](QUICKSTART.md).

---

## 8. Environment Variables (`.env.example`)
Copy `.env.example` to `.env` (automatically handled by `setup.bat`):
- `DATABASE_URL`: Defaults to `sqlite:///../data/kinovista.db`. Switch to `postgresql+psycopg://user:pass@localhost:5432/kinovista` for PostgreSQL.
- `SECRET_KEY` / `QR_SIGNING_SECRET`: JWT and HMAC-SHA256 ticket signing keys.
- `SEAT_LOCK_TTL_SECONDS`: Temporary seat reservation window (default `300` seconds).
- `RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET`: Optional Razorpay Test Mode keys. When omitted, the checkout explicitly enters **Payment Simulation Mode**.

---

## 9. Example Usage & Demo Accounts
1. Open `http://localhost:5173`, select **MONSOON MERIDIAN**, and click **Enter 3D Auditorium**.
2. Click **Recommend Best Seats** (Group Size `2`) → **Select These Seats** → **Proceed to Checkout** → apply promo `KINO10` → **Authorize & Issue Ticket**.
3. Sign in via the top-right **Sign In** button using the seeded sandbox accounts:
   - Admin: `admin@kinovista3d.com` / `Admin@123`
   - Booking Operator: `operator@kinovista3d.com` / `Operator@123`
   - Gate Entry Operator: `gate@kinovista3d.com` / `Gate@123`
   - Customer: `customer@kinovista3d.com` / `Customer@123`

See [DEMO_SCRIPT.md](DEMO_SCRIPT.md) for a 90-second walkthrough sequence.

---

## 10. Testing Instructions & Actual Verified Results
Run the unified test runner:
```bat
test.bat
```
Verified test results on this environment:
- **Backend (`pytest -v`)**: **5 / 5 passed** (`test_auth_and_rbac_permissions`, `test_layout_creation_versioning_and_show_binding`, `test_seat_locking_expiration_and_concurrent_booking_protection` with 10 simultaneous threads yielding strictly 1 winner and 9 conflicts, `test_full_booking_payment_qr_checkin_cancellation_and_recommendations`, `test_dynamic_pricing_and_simulation_isolation`).
- **Frontend Build (`tsc -b && vite build`)**: **Passed** (`0` TypeScript errors, production bundle generated in `frontend/dist/`).
- **Frontend Unit/Component (`vitest run`)**: **3 / 3 passed** (`SeatMap2D` accessible state & clicks, `HomePage` API discovery, `BookingPage` seat locking & live price summary).
- **End-to-End Browser Verification (`scripts/e2e_verify.py` via Playwright Chromium + WebGL)**: **Passed with 0 page errors** (verified 3D canvas rendering, smart recommendations, server-side seat lock countdown, checkout + QR pass issuance, admin 3D editor, QR check-in `VALID` -> `ALREADY_USED` duplicate rejection, and Simulation Lab 16-thread concurrency stress test `Single Owner Verified: PASS`).

---

## 11. Known Limitations, Security & Future Enhancements
- **Known Limitations**: Local setup defaults to SQLite WAL mode when PostgreSQL is not running; Razorpay runs in explicit Payment Simulation Mode unless test API keys are provided; browser webcam QR scanning falls back to manual token/reference lookup on devices without a camera.
- **Security & Privacy**: Passwords hashed with `bcrypt`, RBAC enforced server-side on every admin/operator endpoint, QR tokens carry signed opaque identifiers without customer PII, and no card details are ever stored.
- **Future Enhancements**: Multi-auditorium complex switching, automated scheduled show templates, and WebXR headset walkthrough mode.

---

## 12. Learning Outcomes & Resume Keywords
**Skills & Keywords**: `FastAPI`, `SQLAlchemy 2.0`, `Alembic`, `PostgreSQL`, `WebSockets`, `Three.js`, `React Three Fiber`, `InstancedMesh`, `glTF / GLB`, `TypeScript`, `TanStack Query`, `Zustand`, `Transactional Concurrency Control`, `Dynamic Pricing`, `HMAC-SHA256 QR Verification`, `Playwright E2E`, `Pytest`, `Vitest`.

---

## 13. License & Attribution
Released under the [MIT License](LICENSE). All 3D `.glb` models, SVG posters, and architectural meshes were authored cleanly for this project; see [data/README.md](data/README.md) for attribution details.
