# Architecture — KinoVista 3D

```mermaid
flowchart LR
    C["React 18 + R3F / Three.js Frontend"] -->|REST / JSON| API["FastAPI Backend"]
    C <-->|WebSockets /ws/shows, /ws/simulation| WS["WS ConnectionManager"]
    API --> AUTH["JWT + RBAC (4 Roles)"]
    API --> BOOK["Atomic Seat Lock & Booking Service"]
    API --> REC["3D Geometry Recommendation Engine"]
    API --> PRICE["Dynamic Pricing Engine"]
    API --> QR["HMAC-SHA256 QR & ReportLab PDF"]
    API --> SIM["Isolated Simulation Lab Service"]
    BOOK --> DB[("SQLAlchemy 2.0 / Alembic<br/>SQLite WAL or PostgreSQL")]
    SIM --> DB
    WS --> API
```

## Database & Concurrency Guarantees
- **26 normalized tables** managed by SQLAlchemy 2.0 + Alembic (`backend/alembic/versions/`).
- **Atomic Seat Locking**: `atomic_write_tx` issues `BEGIN IMMEDIATE` on SQLite WAL (or `SELECT ... FOR UPDATE` on PostgreSQL) combined with unique nullable constraint columns `seat_locks.active_lock_key` and `booking_seats.active_booking_key` (`"<show_id>:<seat_id>"` while active, `NULL` when released/cancelled/expired).
- **Layout Versioning**: `shows.layout_version_id` pins each show to an immutable published `AuditoriumLayoutVersion`. Editing a layout referenced by shows automatically branches a new `DRAFT` version.
- **Simulation Isolation**: Simulation sessions operate exclusively on `simulation_sessions`, `simulation_seat_states`, and `simulation_events`.
