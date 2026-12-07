# KinoVista 3D — Quickstart Guide (Windows & Cross-Platform)

## Option A: One-Click Windows Setup & Run
1. Double-click or run `setup.bat` from PowerShell/CMD:
   ```bat
   setup.bat
   ```
2. Start both FastAPI backend (`127.0.0.1:8000`) and Vite React frontend (`localhost:5173`):
   ```bat
   run.bat
   ```
3. Run all automated backend (`pytest`) and frontend (`tsc`, `vite build`, `vitest`) tests:
   ```bat
   test.bat
   ```

## Option B: Manual Setup
### 1. Backend
```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r backend\requirements.txt
copy .env.example .env
python scripts\build_assets.py
cd backend
alembic upgrade head
uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

### 2. Frontend (New Terminal)
```powershell
cd frontend
npm install
npm run dev
```

### 3. Optional PostgreSQL via Docker Compose
```powershell
docker compose up -d postgres
# Then set DATABASE_URL=postgresql+psycopg://kinovista:kinovista_dev_password@localhost:5432/kinovista in .env
# Install psycopg[binary] in .venv and run: alembic upgrade head
```

## Demo Accounts
| Role | Email | Password |
| :--- | :--- | :--- |
| Theatre Administrator | `admin@kinovista3d.com` | `Admin@123` |
| Booking Operator | `operator@kinovista3d.com` | `Operator@123` |
| Entry Gate Operator | `gate@kinovista3d.com` | `Gate@123` |
| Customer | `customer@kinovista3d.com` | `Customer@123` |
