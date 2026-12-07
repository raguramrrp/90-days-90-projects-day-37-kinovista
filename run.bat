@echo off
setlocal
cd /d "%~dp0"

if not exist ".venv\Scripts\python.exe" (
    echo [ERROR] Virtual environment not found. Please run setup.bat first.
    pause
    exit /b 1
)

echo ============================================================
echo   Starting KinoVista 3D Platform
echo   Backend API:  http://127.0.0.1:8000/api/health
echo   Frontend UI:  http://localhost:5173
echo ============================================================

start "KinoVista 3D Backend" cmd /k "cd /d "%~dp0backend" && "%~dp0.venv\Scripts\uvicorn.exe" app.main:app --host 127.0.0.1 --port 8000"
timeout /t 3 /nobreak >nul
start "KinoVista 3D Frontend" cmd /k "cd /d "%~dp0frontend" && npm run dev"

echo Both servers launched in separate terminals.
echo Close those terminal windows to stop the servers.
endlocal
