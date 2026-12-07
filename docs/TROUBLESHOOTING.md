# Troubleshooting Guide

- **Blank 3D canvas or WebGL error**: Hardware acceleration may be disabled in the browser or headless environment. Click **2D Fallback** in the top-right bar of the booking page to use the synchronized accessible seat map.
- **`pydantic` email validation rejects `.local` addresses**: Use standard domain emails (e.g. `admin@kinovista3d.com`), not `.local`.
- **Port 8000 or 5173 already in use**: Stop conflicting dev servers or change `PORT` in `.env` and proxy target in `frontend/vite.config.ts`.
- **Switching from SQLite to PostgreSQL**: Start Postgres (`docker compose up -d postgres`), install `psycopg[binary]`, set `DATABASE_URL` in `.env`, and run `alembic upgrade head` inside `backend/`.
