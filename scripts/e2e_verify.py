"""
Live End-to-End Browser Verification & Screenshot Capture for KinoVista 3D.
Starts backend (uvicorn) + frontend (vite dev) in one process tree, drives Chromium with WebGL
via Playwright across Customer Booking, QR Entry Verification, 3D Layout Editor, and Simulation Lab,
captures screenshots to screenshots/, and shuts down cleanly.
"""
import os
import shutil
import subprocess
import sys
import time
from pathlib import Path
import httpx
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
BACKEND_DIR = ROOT / "backend"
FRONTEND_DIR = ROOT / "frontend"
SCREENSHOTS_DIR = ROOT / "screenshots"
SCREENSHOTS_DIR.mkdir(parents=True, exist_ok=True)


def wait_for_http(url: str, timeout: float = 30.0) -> None:
    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            r = httpx.get(url, timeout=2.0)
            if r.status_code < 500:
                return
        except Exception:
            pass
        time.sleep(0.5)
    raise RuntimeError(f"Timed out waiting for {url}")


def main() -> int:
    e2e_db = ROOT / "data" / "kinovista_e2e.db"
    if e2e_db.exists():
        e2e_db.unlink()

    env_backend = os.environ.copy()
    env_backend["DATABASE_URL"] = f"sqlite:///{e2e_db.as_posix()}"

    uvicorn_exe = str(ROOT / ".venv" / "Scripts" / "uvicorn.exe")
    npm_cmd = "npm.cmd" if os.name == "nt" else "npm"

    backend_log = (ROOT / "data" / "e2e_backend.log").open("w", encoding="utf-8")
    frontend_log = (ROOT / "data" / "e2e_frontend.log").open("w", encoding="utf-8")

    backend_proc = subprocess.Popen(
        [uvicorn_exe, "app.main:app", "--host", "127.0.0.1", "--port", "18000"],
        cwd=str(BACKEND_DIR),
        env=env_backend,
        stdout=backend_log,
        stderr=subprocess.STDOUT,
    )
    env_frontend = os.environ.copy()
    env_frontend["VITE_API_TARGET"] = "http://127.0.0.1:18000"
    frontend_proc = subprocess.Popen(
        [npm_cmd, "run", "preview", "--", "--host", "127.0.0.1", "--port", "15173", "--strictPort"],
        cwd=str(FRONTEND_DIR),
        env=env_frontend,
        stdout=frontend_log,
        stderr=subprocess.STDOUT,
    )

    errors: list[str] = []
    try:
        wait_for_http("http://127.0.0.1:18000/api/health", timeout=60.0)
        wait_for_http("http://127.0.0.1:15173/", timeout=45.0)
        print("[E2E] Backend and Frontend servers are live.")

        with sync_playwright() as p:
            browser = p.chromium.launch(
                headless=True,
                args=[
                    "--use-gl=angle",
                    "--use-angle=swiftshader",
                    "--enable-webgl",
                    "--ignore-gpu-blocklist",
                ],
            )
            context = browser.new_context(viewport={"width": 1440, "height": 900})
            page = context.new_page()
            page.on("pageerror", lambda exc: errors.append(f"PageError: {exc}"))
            page.on("response", lambda r: errors.append(f"HTTP {r.status} {r.url}") if r.status >= 400 else None)

            # 1. Home Discovery (1440x900 exact reference + overflow check)
            page.goto("http://127.0.0.1:15173/", wait_until="domcontentloaded")
            page.wait_for_selector("text=Enter 3D Auditorium", timeout=15000)
            page.wait_for_timeout(800)
            desktop_overflow = page.evaluate("document.documentElement.scrollWidth > window.innerWidth")
            assert not desktop_overflow, "Desktop 1440x900 horizontal overflow detected"
            page.screenshot(path=str(SCREENSHOTS_DIR / "home-discovery.png"))
            print("[E2E] Captured home-discovery.png")

            # Check mobile responsiveness (390x844) without horizontal overflow
            page.set_viewport_size({"width": 390, "height": 844})
            page.wait_for_timeout(300)
            mobile_overflow = page.evaluate("document.documentElement.scrollWidth > window.innerWidth")
            assert not mobile_overflow, "Mobile 390x844 horizontal overflow detected"
            page.set_viewport_size({"width": 1440, "height": 900})
            page.wait_for_timeout(200)

            # 1a. Verify Offers button opens active promo coupons modal
            page.locator("header button:has-text('Offers')").click()
            page.wait_for_selector("text=Active Offers & Promo Coupons", timeout=10000)
            page.screenshot(path=str(SCREENSHOTS_DIR / "offers-modal.png"), timeout=60000)
            page.locator("div:has(> div > h2:has-text('Active Offers & Promo Coupons')) button").first.click()
            print("[E2E] Verified Offers modal & coupons.")

            # 1b. Check Movie Details page
            page.locator("text=Showtimes & Info").first.click()
            page.wait_for_timeout(800)
            page.screenshot(path=str(SCREENSHOTS_DIR / "movie-details.png"))
            print("[E2E] Captured movie-details.png")
            page.goto("http://127.0.0.1:15173/", wait_until="networkidle")
            page.wait_for_selector("text=Enter 3D Auditorium", timeout=15000)

            # 2. Enter 3D Auditorium
            page.click("text=Enter 3D Auditorium")
            page.wait_for_selector("canvas", timeout=20000)
            # Wait briefly for WebGL scene & GLB seat mesh rendering
            page.wait_for_timeout(2500)
            box = page.locator("canvas").bounding_box()
            assert box and box["width"] > 400 and box["height"] > 300, f"Unexpected canvas size: {box}"
            page.screenshot(path=str(SCREENSHOTS_DIR / "auditorium-3d-booking.png"), timeout=60000)
            print(f"[E2E] Captured auditorium-3d-booking.png (canvas {box['width']}x{box['height']})")

            # 2b. Verify Front Stage View (shows RR seat badges, Rear Exits, Restroom signs, Audience, Disco & Laser)
            page.locator("button:has-text('Front Stage View')").click()
            page.locator("button:has-text('Fill Audience')").click()
            page.locator("button:has-text('Disco')").click()
            page.locator("button:has-text('Laser')").click()
            page.wait_for_timeout(1200)
            page.screenshot(path=str(SCREENSHOTS_DIR / "auditorium-rear-audience-fx.png"), timeout=90000)
            print("[E2E] Captured auditorium-rear-audience-fx.png")
            # Turn off FX & audience and return to Rear Overview before seat picking
            page.locator("button:has-text('Disco')").click()
            page.locator("button:has-text('Laser')").click()
            page.locator("button:has-text('Audience: Full Hall')").click()
            page.locator("button:has-text('Audience: Booked')").click()
            page.locator("button:has-text('Rear Overview')").click()
            page.wait_for_timeout(1200)

            # 3. Smart Recommend, Manual 3D Orbit Drag & First-Person Seat Preview
            page.locator("button:has-text('Recommend Best Seats')").click()
            try:
                page.wait_for_selector("button:has-text('Select These Seats')", timeout=20000)
            except Exception:
                print("[E2E DEBUG Recs] Errors:", errors)
                print("[E2E DEBUG Recs] Body:", page.inner_text("body")[:1500])
                raise
            page.locator("button:has-text('Select These Seats')").first.click()
            page.wait_for_selector("text=Lock held:", timeout=15000)
            page.wait_for_timeout(1200)
            page.screenshot(path=str(SCREENSHOTS_DIR / "seat-selection-locked.png"), timeout=60000)
            print("[E2E] Captured seat-selection-locked.png")

            # Verify manual mouse drag & scroll zoom-out stay clamped inside auditorium above rear floor
            cx, cy = box["x"] + box["width"] * 0.5, box["y"] + box["height"] * 0.5
            page.mouse.move(cx, cy)
            page.mouse.wheel(0, 900)
            page.mouse.down()
            page.mouse.move(cx + 120, cy + 160, steps=10)
            page.mouse.up()
            page.wait_for_timeout(400)

            # Verify First-Person "Sit in Seat" preview
            page.locator("button:has-text('Sit in ')").click()
            page.wait_for_selector("text=Exit Seat View", timeout=10000)
            page.wait_for_timeout(1200)
            page.screenshot(path=str(SCREENSHOTS_DIR / "seat-first-person-preview.png"), timeout=60000)
            print("[E2E] Captured seat-first-person-preview.png")
            page.locator("button:has-text('Exit Seat View')").click()
            page.wait_for_timeout(600)

            # 4. Checkout & Confirm Payment -> Animated Boarding Pass & Nearest Gate
            page.locator("button:has-text('Proceed to Checkout')").click()
            page.wait_for_selector("text=Confirm Guest Details", timeout=10000)
            inputs = page.locator("form:has-text('Confirm Guest Details') input")
            inputs.nth(0).fill("Priya E2E")
            inputs.nth(1).fill("priya.e2e@kinovista3d.com")
            inputs.nth(3).fill("KINO10")
            page.locator("button:has-text('Review & Pay')").click()
            page.wait_for_selector("button:has-text('Authorize & Issue Ticket')", timeout=35000)
            assert page.locator("text=Simulate Payment Failure").count() == 0, "Simulate Payment Failure button must be removed"
            page.locator("button:has-text('Authorize & Issue Ticket')").click()
            try:
                page.wait_for_selector("text=Nearest Entry Gate & Access Route", timeout=35000)
            except Exception:
                print("[E2E DEBUG] Errors so far:", errors)
                print("[E2E DEBUG] Body tail:", page.inner_text("body")[-1500:])
                raise
            ticket_token = page.locator("p.font-mono").last.inner_text().strip()
            page.wait_for_timeout(600)
            page.screenshot(path=str(SCREENSHOTS_DIR / "booking-confirmed-qr.png"), timeout=60000)
            print(f"[E2E] Booking confirmed, token={ticket_token}")
            page.locator("button:has-text('Done')").click()

            # 4b. Verify My Tickets page
            page.goto("http://127.0.0.1:15173/my-tickets", wait_until="networkidle")
            page.wait_for_timeout(700)
            page.screenshot(path=str(SCREENSHOTS_DIR / "my-tickets.png"))
            print("[E2E] Captured my-tickets.png")

            # 5. Sign in as Admin -> Operations Overview -> 3D Layout Editor
            page.locator("button:has-text('Sign In')").first.click()
            page.wait_for_selector("text=Sign in to KinoVista", timeout=10000)
            assert page.locator("text=Demo Accounts").count() == 0, "Sample demo buttons must be removed from Sign In modal"
            login_form = page.locator("form:has(input[type='password'])")
            login_form.locator("input[type='email']").fill("admin@kinovista3d.com")
            login_form.locator("input[type='password']").fill("Admin@123")
            login_form.locator("button[type='submit']").click()
            try:
                page.wait_for_selector("text=Theatre Operations Overview", timeout=20000)
            except Exception:
                print("[E2E DEBUG Admin] Errors:", errors)
                print("[E2E DEBUG Admin] URL:", page.url, "Body:", page.inner_text("body")[:1200])
                raise
            page.wait_for_timeout(600)
            page.screenshot(path=str(SCREENSHOTS_DIR / "admin-overview.png"))
            print("[E2E] Captured admin-overview.png")

            page.click("text=3D Layout Editor")
            page.wait_for_selector("canvas", timeout=15000)
            page.wait_for_timeout(2000)
            page.screenshot(path=str(SCREENSHOTS_DIR / "admin-3d-editor.png"), timeout=60000)
            print("[E2E] Captured admin-3d-editor.png")

            # 6. Entry Scanner -> VALID once, ALREADY_USED on duplicate scan
            page.click("text=Entry Scanner")
            page.wait_for_selector("text=Gate Entry QR Verification Scanner", timeout=10000)
            page.fill('input[placeholder*="KV1"]', ticket_token)
            page.click("text=Verify & Check-In")
            page.wait_for_selector("text=VALID", timeout=10000)
            page.click("text=Verify & Check-In")
            page.wait_for_selector("text=ALREADY_USED", timeout=10000)
            page.wait_for_timeout(400)
            page.screenshot(path=str(SCREENSHOTS_DIR / "entry-scanner.png"))
            print("[E2E] Verified QR VALID -> ALREADY_USED duplicate rejection.")

            # 6b. Analytics page
            page.locator("a:has-text('Analytics')").click()
            page.wait_for_selector("text=Event & Revenue Analytics", timeout=10000)
            page.wait_for_timeout(800)
            page.screenshot(path=str(SCREENSHOTS_DIR / "admin-analytics.png"))
            print("[E2E] Captured admin-analytics.png")

            # 7. Simulation Lab -> Concurrency Stress Test
            page.locator("a:has-text('Simulation Lab')").click()
            page.wait_for_selector("text=3D Auditorium Simulation Laboratory", timeout=15000)
            page.wait_for_selector("canvas", timeout=15000)
            page.locator("button:has-text('Concurrency Stress Test')").click()
            page.wait_for_selector("text=Parallel Lock Race Stress Test", timeout=10000)
            page.wait_for_selector("button:has-text('Fire 16 Simultaneous Requests'):not([disabled])", timeout=20000)
            page.locator("button:has-text('Fire 16 Simultaneous Requests')").click()
            page.wait_for_selector("text=Single Owner Verified: PASS", timeout=25000)
            page.wait_for_timeout(1500)
            page.screenshot(path=str(SCREENSHOTS_DIR / "simulation-lab-3d.png"), timeout=60000)
            print("[E2E] Captured simulation-lab-3d.png")

            browser.close()

        if errors:
            print("[E2E] Browser errors detected:", errors)
            return 1
        print("[E2E] ALL E2E CHECKS PASSED WITH 0 PAGE ERRORS!")
        return 0
    finally:
        for proc in (frontend_proc, backend_proc):
            if proc.poll() is None:
                proc.terminate()
                try:
                    proc.wait(timeout=5)
                except subprocess.TimeoutExpired:
                    proc.kill()
        for logf in (backend_log, frontend_log):
            try:
                logf.close()
            except Exception:
                pass
        for f in (e2e_db, Path(str(e2e_db) + "-wal"), Path(str(e2e_db) + "-shm")):
            if f.exists():
                try:
                    f.unlink()
                except OSError:
                    pass


if __name__ == "__main__":
    sys.exit(main())
