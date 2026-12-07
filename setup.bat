@echo off
setlocal enabledelayedexpansion
echo ============================================================
echo   KinoVista 3D - Windows Setup Script
echo ============================================================

cd /d "%~dp0"

where python >nul 2>nul
if errorlevel 1 (
    echo [ERROR] Python is not installed or not on PATH. Install Python 3.11+.
    exit /b 1
)

where node >nul 2>nul
if errorlevel 1 (
    echo [ERROR] Node.js is not installed or not on PATH. Install Node.js 18+.
    exit /b 1
)

if not exist ".env" (
    copy ".env.example" ".env" >nul
    echo [OK] Created .env from .env.example (existing .env is never overwritten).
) else (
    echo [OK] Keeping existing .env file.
)

if not exist "data" mkdir "data"
if not exist "data\uploads" mkdir "data\uploads"
if not exist "data\exports" mkdir "data\exports"
if not exist "data\tickets" mkdir "data\tickets"

if not exist ".venv" (
    echo [STEP] Creating Python virtual environment...
    python -m venv .venv
    if errorlevel 1 (
        echo [ERROR] Failed to create .venv
        exit /b 1
    )
)

echo [STEP] Installing backend dependencies...
call ".venv\Scripts\python.exe" -m pip install --upgrade pip >nul
call ".venv\Scripts\python.exe" -m pip install -r "backend\requirements.txt"
if errorlevel 1 (
    echo [ERROR] Backend dependency installation failed.
    exit /b 1
)

echo [STEP] Building procedural GLB 3D assets...
call ".venv\Scripts\python.exe" "scripts\build_assets.py"
if errorlevel 1 (
    echo [ERROR] GLB asset generation failed.
    exit /b 1
)

echo [STEP] Running database migrations...
pushd backend
call "..\.venv\Scripts\alembic.exe" upgrade head
if errorlevel 1 (
    popd
    echo [ERROR] Alembic migration failed.
    exit /b 1
)
popd

echo [STEP] Installing frontend dependencies...
pushd frontend
call npm install
if errorlevel 1 (
    popd
    echo [ERROR] Frontend npm install failed.
    exit /b 1
)
popd

echo.
echo [SUCCESS] KinoVista 3D setup completed. Run run.bat to start the platform.
endlocal
