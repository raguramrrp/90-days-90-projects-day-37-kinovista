"""
High-Resolution 16:9 (1920x1080) Showcase Screenshot, PDF Ticket, and Video Capture Script.
Captures:
- 1920x1080 screenshots of every main Customer, 3D Auditorium, Ticket PDF, Admin, and Simulation feature into showcase_screenshots/
- 1920x1080 high-resolution screen recording (.webm) of the full 3D Auditorium Inspection walkthrough into showcase_recordings/
All output directories are gitignored so captures never get pushed to GitHub.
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
SHOTS_DIR = ROOT / "showcase_screenshots"
VIDEO_DIR = ROOT / "showcase_recordings"
SHOTS_DIR.mkdir(parents=True, exist_ok=True)
VIDEO_DIR.mkdir(parents=True, exist_ok=True)


def wait_for_http(url: str, timeout: float = 45.0) -> None:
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
    db_path = ROOT / "data" / "kinovista_showcase.db"
    if db_path.exists():
        db_path.unlink()

    env_backend = os.environ.copy()
    env_backend["DATABASE_URL"] = f"sqlite:///{db_path.as_posix()}"

    uvicorn_exe = str(ROOT / ".venv" / "Scripts" / "uvicorn.exe")
    npm_cmd = "npm.cmd" if os.name == "nt" else "npm"

    backend_log = (ROOT / "data" / "showcase_backend.log").open("w", encoding="utf-8")
    frontend_log = (ROOT / "data" / "showcase_frontend.log").open("w", encoding="utf-8")

    backend_proc = subprocess.Popen(
        [uvicorn_exe, "app.main:app", "--host", "127.0.0.1", "--port", "18001"],
        cwd=str(BACKEND_DIR),
        env=env_backend,
        stdout=backend_log,
        stderr=subprocess.STDOUT,
    )
    env_frontend = os.environ.copy()
    env_frontend["VITE_API_TARGET"] = "http://127.0.0.1:18001"
    frontend_proc = subprocess.Popen(
        [npm_cmd, "run", "preview", "--", "--host", "127.0.0.1", "--port", "15174", "--strictPort"],
        cwd=str(FRONTEND_DIR),
        env=env_frontend,
        stdout=frontend_log,
        stderr=subprocess.STDOUT,
    )

    try:
        wait_for_http("http://127.0.0.1:18001/api/health", timeout=60.0)
        wait_for_http("http://127.0.0.1:15174/", timeout=45.0)
        print("[SHOWCASE] Servers live at 1920x1080 (16:9).")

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

            # Part A: High-Resolution 1920x1080 Screenshots of All Features
            ctx = browser.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
            page = ctx.new_page()

            # 1. Home Discovery
            page.goto("http://127.0.0.1:15174/", wait_until="networkidle")
            page.wait_for_selector("text=Enter 3D Auditorium", timeout=15000)
            page.wait_for_timeout(800)
            page.screenshot(path=str(SHOTS_DIR / "01-home-discovery.png"), timeout=60000)

            # 2. Offers & Coupons Modal
            page.locator("header button:has-text('Offers')").click()
            page.wait_for_selector("text=Active Offers & Promo Coupons", timeout=10000)
            page.wait_for_timeout(300)
            page.screenshot(path=str(SHOTS_DIR / "02-offers-coupons.png"), timeout=60000)
            page.locator("div:has(> div > h2:has-text('Active Offers & Promo Coupons')) button").first.click()

            # 3. Movie Details & Showtime Selection
            page.locator("text=Showtimes & Info").first.click()
            page.wait_for_selector("text=Select Date & Showtime", timeout=10000)
            page.wait_for_timeout(500)
            page.screenshot(path=str(SHOTS_DIR / "03-movie-details.png"), timeout=60000)

            # 4. 3D Auditorium Booking Overview
            page.goto("http://127.0.0.1:15174/book/1", wait_until="domcontentloaded")
            page.wait_for_selector("canvas", timeout=20000)
            page.wait_for_timeout(2500)
            page.screenshot(path=str(SHOTS_DIR / "04-3d-auditorium-overview.png"), timeout=60000)

            # 5. Smart Seat Recommendation + Seat Lock
            page.locator("button:has-text('Recommend Best Seats')").click()
            page.wait_for_selector("button:has-text('Select These Seats')", timeout=25000)
            page.locator("button:has-text('Select These Seats')").first.click()
            page.wait_for_selector("text=Lock held:", timeout=15000)
            page.wait_for_timeout(1200)
            page.screenshot(path=str(SHOTS_DIR / "05-seat-recommendation-locked.png"), timeout=60000)

            # 6. First-Person Seat Preview
            page.locator("button:has-text('Sit in ')").click()
            page.wait_for_selector("text=Exit Seat View", timeout=10000)
            page.wait_for_timeout(1200)
            page.screenshot(path=str(SHOTS_DIR / "06-first-person-seat-preview.png"), timeout=60000)
            page.locator("button:has-text('Exit Seat View')").click()

            # 7. Front Stage View + Audience + Disco & Laser
            page.locator("button:has-text('Front Stage View')").click()
            page.locator("button:has-text('Fill Audience')").click()
            page.locator("button:has-text('Disco')").click()
            page.locator("button:has-text('Laser')").click()
            page.wait_for_timeout(1500)
            page.screenshot(path=str(SHOTS_DIR / "07-rear-exits-restrooms-audience-fx.png"), timeout=90000)
            page.locator("button:has-text('Disco')").click()
            page.locator("button:has-text('Laser')").click()
            page.locator("button:has-text('Audience: Full Hall')").click()
            page.locator("button:has-text('Audience: Booked')").click()
            page.locator("button:has-text('Rear Overview')").click()
            page.wait_for_timeout(1000)

            # 8. Checkout -> Confirmed Real-World E-Ticket + Save PDF Ticket
            page.locator("button:has-text('Proceed to Checkout')").click()
            page.wait_for_selector("text=Confirm Guest Details", timeout=10000)
            inputs = page.locator("form:has-text('Confirm Guest Details') input")
            inputs.nth(0).fill("Priya Darshini")
            inputs.nth(1).fill("customer@kinovista3d.com")
            inputs.nth(3).fill("KINO10")
            page.locator("button:has-text('Review & Pay')").click()
            page.wait_for_selector("button:has-text('Authorize & Issue Ticket')", timeout=35000)
            page.locator("button:has-text('Authorize & Issue Ticket')").click()
            page.wait_for_selector("text=Nearest Entry Gate & Access Route", timeout=35000)
            ticket_token = page.locator("p.font-mono").last.inner_text().strip()
            pdf_href = page.locator("a:has-text('Download PDF Pass')").get_attribute("href")
            page.wait_for_timeout(600)
            page.screenshot(path=str(SHOTS_DIR / "08-confirmed-eticket.png"), timeout=60000)

            # Save actual PDF Ticket file and capture rendered PDF view
            if pdf_href:
                pdf_resp = httpx.get(f"http://127.0.0.1:18001{pdf_href}", timeout=15.0)
                pdf_file = SHOTS_DIR / "09-admission-ticket.pdf"
                pdf_file.write_bytes(pdf_resp.content)
                print(f"[SHOWCASE] Saved actual PDF ticket: {pdf_file.name} ({len(pdf_resp.content)} bytes)")
                # Render PDF inline cleanly via Playwright route override (strips Content-Disposition: attachment)
                try:
                    pdf_page = ctx.new_page()
                    pdf_page.route(
                        "**/*.pdf*",
                        lambda route: route.fulfill(
                            status=200,
                            content_type="application/pdf",
                            body=pdf_resp.content,
                        ),
                    )
                    pdf_page.goto(f"http://127.0.0.1:18001{pdf_href}", wait_until="load")
                    pdf_page.wait_for_timeout(1200)
                    pdf_page.screenshot(path=str(SHOTS_DIR / "09-ticket-pdf-view.png"), timeout=60000)
                    pdf_page.close()
                except Exception as pdf_exc:
                    print(f"[SHOWCASE] Inline PDF viewer skipped ({pdf_exc}); actual PDF saved at {pdf_file}")

            page.locator("button:has-text('Done')").click()

            # 10. Sign In as Admin -> Capture All Admin Pages
            page.locator("button:has-text('Sign In')").first.click()
            page.wait_for_selector("text=Sign in to KinoVista", timeout=10000)
            login_form = page.locator("form:has(input[type='password'])")
            login_form.locator("input[type='email']").fill("admin@kinovista3d.com")
            login_form.locator("input[type='password']").fill("Admin@123")
            login_form.locator("button[type='submit']").click()
            page.wait_for_selector("text=Theatre Operations Overview", timeout=20000)
            page.wait_for_timeout(700)
            page.screenshot(path=str(SHOTS_DIR / "10-admin-overview.png"), timeout=60000)

            # Admin Movies & Shows & Pricing
            page.locator("a:has-text('Movies')").click()
            page.wait_for_timeout(500)
            page.screenshot(path=str(SHOTS_DIR / "11-admin-movies.png"), timeout=60000)

            page.locator("a:has-text('3D Layout Editor')").click()
            page.wait_for_selector("canvas", timeout=15000)
            page.wait_for_timeout(1800)
            page.screenshot(path=str(SHOTS_DIR / "12-admin-3d-editor.png"), timeout=60000)

            page.locator("a:has-text('Entry Scanner')").click()
            page.wait_for_selector("text=Gate Entry QR Verification Scanner", timeout=10000)
            page.fill('input[placeholder*="KV1"]', ticket_token)
            page.click("text=Verify & Check-In")
            page.wait_for_selector("text=VALID", timeout=10000)
            page.wait_for_timeout(400)
            page.screenshot(path=str(SHOTS_DIR / "13-admin-entry-scanner.png"), timeout=60000)

            page.locator("a:has-text('Analytics')").click()
            page.wait_for_selector("text=Event & Revenue Analytics", timeout=10000)
            page.wait_for_timeout(800)
            page.screenshot(path=str(SHOTS_DIR / "14-admin-analytics.png"), timeout=60000)

            page.locator("a:has-text('Simulation Lab')").click()
            page.wait_for_selector("text=3D Auditorium Simulation Laboratory", timeout=15000)
            page.wait_for_selector("canvas", timeout=15000)
            page.locator("button:has-text('Concurrency Stress Test')").click()
            page.wait_for_selector("button:has-text('Fire 16 Simultaneous Requests'):not([disabled])", timeout=20000)
            page.locator("button:has-text('Fire 16 Simultaneous Requests')").click()
            page.wait_for_selector("text=Single Owner Verified: PASS", timeout=25000)
            page.wait_for_timeout(1200)
            page.screenshot(path=str(SHOTS_DIR / "15-admin-simulation-lab.png"), timeout=60000)

            # Customer My Tickets (logged in as customer@kinovista3d.com)
            page.locator("button:has-text('Sign Out')").click()
            page.goto("http://127.0.0.1:15174/", wait_until="networkidle")
            page.locator("button:has-text('Sign In')").first.click()
            login_form = page.locator("form:has(input[type='password'])")
            login_form.locator("input[type='email']").fill("customer@kinovista3d.com")
            login_form.locator("input[type='password']").fill("Customer@123")
            login_form.locator("button[type='submit']").click()
            page.wait_for_timeout(500)
            page.goto("http://127.0.0.1:15174/my-tickets", wait_until="networkidle")
            page.wait_for_timeout(700)
            page.screenshot(path=str(SHOTS_DIR / "16-customer-my-tickets.png"), timeout=60000)
            ctx.close()
            print("[SHOWCASE] All 16 1920x1080 showcase screenshots captured.")

            # Part B: High-Resolution 1920x1080 Screen Recording of Theatre Inspection & All 3D Features
            rec_ctx = browser.new_context(
                viewport={"width": 1920, "height": 1080},
                record_video_dir=str(VIDEO_DIR),
                record_video_size={"width": 1920, "height": 1080},
            )
            rpage = rec_ctx.new_page()
            rpage.goto("http://127.0.0.1:15174/book/1", wait_until="domcontentloaded")
            rpage.wait_for_selector("canvas", timeout=25000)
            rpage.wait_for_timeout(2000)

            box = rpage.locator("canvas").bounding_box()
            assert box
            cx, cy = box["x"] + box["width"] * 0.5, box["y"] + box["height"] * 0.5

            # 1. Smooth 360 horizontal & vertical orbit + zoom inspection from Rear Overview
            rpage.mouse.move(cx, cy)
            rpage.mouse.down()
            rpage.mouse.move(cx - 240, cy - 30, steps=20)
            rpage.mouse.move(cx + 220, cy + 20, steps=25)
            rpage.mouse.up()
            rpage.wait_for_timeout(600)

            # Zoom in toward center seats showing RR headrests & yellow step LEDs
            rpage.mouse.wheel(0, -450)
            rpage.wait_for_timeout(900)

            # 2. Switch to Side Balcony
            rpage.locator("button:has-text('Side Balcony')").click()
            rpage.wait_for_timeout(1600)

            # 3. Switch to Front Stage View -> inspect rear exits, Men/Women restrooms, speakers
            rpage.locator("button:has-text('Front Stage View')").click()
            rpage.wait_for_timeout(1600)

            # 4. Toggle Fill Audience (5 random human archetypes)
            rpage.locator("button:has-text('Fill Audience')").click()
            rpage.wait_for_timeout(1600)

            # 5. Toggle Lights Off -> Disco Light -> Laser Light
            rpage.locator("button:has-text('Lights: On')").click()
            rpage.wait_for_timeout(1200)
            rpage.locator("button:has-text('Disco')").click()
            rpage.wait_for_timeout(1800)
            rpage.locator("button:has-text('Laser')").click()
            rpage.wait_for_timeout(1800)

            # Turn Lights back On, turn off Disco/Laser
            rpage.locator("button:has-text('Lights: Off')").click()
            rpage.locator("button:has-text('Disco')").click()
            rpage.locator("button:has-text('Laser')").click()
            rpage.wait_for_timeout(800)

            # 6. Recommend Seats -> Lock -> Sit in Seat (First-Person Sightline with Audience Ahead)
            rpage.locator("button:has-text('Rear Overview')").click()
            rpage.wait_for_timeout(1000)
            rpage.locator("button:has-text('Recommend Best Seats')").click()
            rpage.wait_for_selector("button:has-text('Select These Seats')", timeout=25000)
            rpage.locator("button:has-text('Select These Seats')").first.click()
            rpage.wait_for_selector("text=Lock held:", timeout=15000)
            rpage.wait_for_timeout(1000)
            rpage.locator("button:has-text('Sit in ')").click()
            rpage.wait_for_selector("text=Exit Seat View", timeout=10000)
            rpage.wait_for_timeout(1400)

            # Gentle head look left-to-right from seated perspective
            rpage.mouse.move(cx, cy)
            rpage.mouse.down()
            rpage.mouse.move(cx - 140, cy, steps=15)
            rpage.mouse.move(cx + 140, cy, steps=18)
            rpage.mouse.up()
            rpage.wait_for_timeout(1000)

            video_path = rpage.video.path() if rpage.video else None
            rec_ctx.close()
            if video_path and Path(video_path).exists():
                final_video = VIDEO_DIR / "kinovista-3d-theatre-inspection-1080p.webm"
                shutil.move(video_path, final_video)
                print(f"[SHOWCASE] Saved 1080p screen recording: {final_video} ({final_video.stat().st_size} bytes)")

            browser.close()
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
        for f in (db_path, Path(str(db_path) + "-wal"), Path(str(db_path) + "-shm")):
            if f.exists():
                try:
                    f.unlink()
                except OSError:
                    pass


if __name__ == "__main__":
    sys.exit(main())
