# KinoVista 3D — 90-Second Portfolio Demo Script

1. **0:00–0:15 — Movie Discovery & Showtime Selection**
   - Open `http://localhost:5173`. Show the dark cinematic landing screen with original placeholder posters (`MONSOON MERIDIAN`, `CRIMSON VELVET`, `ORBITAL HORIZON`) and live seat counts.
   - Click a showtime to enter the interactive 3D auditorium.
2. **0:15–0:35 — 3D Auditorium Exploration & First-Person Sightline Preview**
   - Orbit the coffered red-cove ceiling, gold-trimmed velvet wall bays, scalloped screen pelmet, and 352 instanced GLB push-back seats.
   - Click **Smart Seat & Group Finder** (`Group Size = 2`), click **Recommend Best Seats**, and select the recommended center pair.
   - Click **Sit in Seat** to enter first-person eye-level view looking at the 2.39:1 screen, then toggle **Movie Lighting (Dimmed)**.
3. **0:35–0:55 — Real-Time Seat Locking, Checkout & QR Ticket**
   - Show the live 5-minute countdown lock timer (`MM:SS`) and itemized pricing (Subtotal + Convenience Fee + GST).
   - Click **Proceed to Checkout**, apply promo `KINO10`, authorize payment in Payment Simulation Mode, and display the signed QR pass + PDF download.
4. **0:55–1:15 — Gate Entry QR Scanner & Duplicate Rejection**
   - Sign in as Admin (`admin@kinovista3d.com` / `Admin@123`) → **Entry Scanner**.
   - Paste or scan the issued QR payload -> `VALID` check-in. Submit the exact same payload again -> `ALREADY_USED` rejection.
5. **1:15–1:30 — 3D Layout Editor & Simulation Lab**
   - Open **3D Layout Editor**, click a seat to move/rotate or branch a new layout version.
   - Open **Simulation Lab → Concurrency Stress Test**, fire 16 simultaneous requests on one seat -> `Single Owner Verified: PASS (1 Winner, 15 Conflicts)`.
