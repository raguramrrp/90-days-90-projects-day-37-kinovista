@echo off
setlocal
cd /d "%~dp0"

echo [1/3] Running Backend Pytest Suite...
pushd backend
call "..\.venv\Scripts\pytest.exe" -v
if errorlevel 1 (
    popd
    echo [FAIL] Backend tests failed.
    exit /b 1
)
popd

echo [2/3] Building Frontend TypeScript + Vite Bundle...
pushd frontend
call npm run build
if errorlevel 1 (
    popd
    echo [FAIL] Frontend build failed.
    exit /b 1
)

echo [3/3] Running Frontend Vitest Suite...
call npm test
if errorlevel 1 (
    popd
    echo [FAIL] Frontend tests failed.
    exit /b 1
)
popd

echo [PASS] All KinoVista 3D backend and frontend checks passed.
endlocal
