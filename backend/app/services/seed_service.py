import json
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import BASE_DIR
from app.core.security import hash_password
from app.models.booking import Show, ShowSeatInventory
from app.models.cinema import (
    Auditorium,
    AuditoriumLayoutVersion,
    Movie,
    MovieAsset,
    Seat,
    Theatre,
)
from app.models.pricing import PricingRule, Promotion
from app.models.users import Role, User
from app.services.layout_service import (
    DEFAULT_LAYOUT_CONFIG,
    generate_seats_for_layout,
    publish_layout_version,
)
from app.services.pricing_service import compute_dynamic_price


def _ensure_poster_svg(filename: str, title: str, subtitle: str, accent: str, bg2: str) -> str:
    posters_dir = BASE_DIR / "frontend" / "public" / "posters"
    posters_dir.mkdir(parents=True, exist_ok=True)
    target = posters_dir / filename
    if not target.exists():
        svg = f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 900">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#0b0b0f"/>
      <stop offset="55%" stop-color="{bg2}"/>
      <stop offset="100%" stop-color="#050507"/>
    </linearGradient>
    <radialGradient id="glow" cx="50%" cy="38%" r="45%">
      <stop offset="0%" stop-color="{accent}" stop-opacity="0.45"/>
      <stop offset="100%" stop-color="#000000" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="600" height="900" fill="url(#g)"/>
  <rect width="600" height="900" fill="url(#glow)"/>
  <circle cx="300" cy="340" r="150" fill="none" stroke="{accent}" stroke-width="2" stroke-opacity="0.65"/>
  <circle cx="300" cy="340" r="105" fill="none" stroke="#ffffff" stroke-width="1" stroke-opacity="0.22"/>
  <polygon points="270,295 270,385 350,340" fill="{accent}" fill-opacity="0.82"/>
  <rect x="48" y="640" width="504" height="2" fill="{accent}" fill-opacity="0.7"/>
  <text x="300" y="715" text-anchor="middle" fill="#f8fafc" font-family="Georgia, serif" font-size="38" font-weight="700" letter-spacing="2">{title}</text>
  <text x="300" y="762" text-anchor="middle" fill="#cbd5e1" font-family="Arial, sans-serif" font-size="16" letter-spacing="4">{subtitle}</text>
  <text x="300" y="835" text-anchor="middle" fill="{accent}" font-family="Arial, sans-serif" font-size="13" letter-spacing="3">KINOVISTA ORIGINAL DEMO CATALOG</text>
</svg>"""
        target.write_text(svg, encoding="utf-8")
    return f"/posters/{filename}"


def seed_initial_data(db: Session) -> None:
    # 1. Roles
    role_defs = [
        ("CUSTOMER", "Standard cinema customer able to browse, lock seats, book, and manage own tickets."),
        ("ADMIN", "Theatre administrator with full access to movies, shows, 3D layout editor, pricing, analytics, and simulation lab."),
        ("BOOKING_OPERATOR", "Box-office operator permitted to inspect shows, manage bookings, and assist customers."),
        ("ENTRY_OPERATOR", "Gate operator authorized to scan QR codes and verify/check-in tickets."),
    ]
    roles: dict[str, Role] = {}
    for rname, rdesc in role_defs:
        role = db.scalar(select(Role).where(Role.name == rname))
        if not role:
            role = Role(name=rname, description=rdesc)
            db.add(role)
            db.flush()
        roles[rname] = role

    # 2. Default demo users
    demo_users = [
        ("admin@kinovista3d.com", "Aravind Krishnan (Admin)", "+91-98400-10001", "Admin@123", "ADMIN"),
        ("operator@kinovista3d.com", "Meena Sundaram (Box Office)", "+91-98400-10002", "Operator@123", "BOOKING_OPERATOR"),
        ("gate@kinovista3d.com", "Karthik Raja (Gate Entry)", "+91-98400-10003", "Gate@123", "ENTRY_OPERATOR"),
        ("customer@kinovista3d.com", "Priya Darshini (Guest)", "+91-98400-10004", "Customer@123", "CUSTOMER"),
    ]
    admin_user = None
    for email, name, phone, pwd, rname in demo_users:
        user = db.scalar(select(User).where(User.email == email))
        if not user:
            user = User(
                email=email,
                full_name=name,
                phone=phone,
                password_hash=hash_password(pwd),
                role_id=roles[rname].id,
                is_active=True,
            )
            db.add(user)
            db.flush()
        if rname == "ADMIN":
            admin_user = user

    # 3. Theatre & Auditorium 1 (Configurable Reconstruction — RR Cinemas)
    theatre = db.scalar(select(Theatre).where(Theatre.name.in_(["RR Cinemas", "KinoVista Multiplex"])))
    if theatre and theatre.name != "RR Cinemas":
        theatre.name = "RR Cinemas"
        db.flush()
    if not theatre:
        theatre = Theatre(
            name="RR Cinemas",
            city="Tirunelveli",
            address="High Ground Concourse, Tirunelveli, Tamil Nadu",
            amenities_json=json.dumps([
                "4K RGB Laser Projection",
                "Dolby Atmos Surround & Ceiling Array",
                "Push-Back RR Velvet Seating",
                "Lift Access & Rear Concourse Exits",
                "Acoustic Coffered Ceiling & Restrooms",
            ]),
        )
        db.add(theatre)
        db.flush()

    aud = db.scalar(select(Auditorium).where(Auditorium.code == "KV-SCR1"))
    if not aud:
        aud = Auditorium(
            theatre_id=theatre.id,
            name="Screen 1 — Grand Velvet Auditorium",
            code="KV-SCR1",
            description=(
                "High-realism 3D auditorium featuring red-lit coffered acoustic ceiling, "
                "gold-trimmed velvet wall bays, raked push-back seating, and lift-accessible concourse."
            ),
            reconstruction_note=(
                "Configurable 3D reconstruction informed by public architectural references of Screen 1 auditoriums; "
                "exact physical dimensions, row count (16), and seat count (352) are editable in the 3D Layout Editor."
            ),
            has_lift_access=True,
        )
        db.add(aud)
        db.flush()

        layout = AuditoriumLayoutVersion(
            auditorium_id=aud.id,
            version_number=1,
            name="Grand Velvet Standard Reconstruction (v1)",
            status="DRAFT",
            width_m=22.0,
            depth_m=28.0,
            height_m=10.5,
            screen_width_m=15.8,
            screen_height_m=6.6,
            screen_z_m=-12.6,
            screen_y_m=4.6,
            screen_aspect_ratio="2.39:1",
            floor_rake_deg=10.2,
            config_json=json.dumps(DEFAULT_LAYOUT_CONFIG),
            created_by_id=admin_user.id if admin_user else None,
        )
        db.add(layout)
        db.flush()
        generate_seats_for_layout(db, layout, DEFAULT_LAYOUT_CONFIG)
        publish_layout_version(db, layout)

    # 4. Movies (copyright-free original demo catalog)
    movie_defs = [
        {
            "title": "MONSOON MERIDIAN",
            "slug": "monsoon-meridian",
            "synopsis": "An atmospheric coastal thriller following an acoustic engineer who uncovers a submerged signal beneath Tirunelveli's monsoon skies.",
            "duration_minutes": 148,
            "language": "Tamil",
            "format": "4K RGB Laser · Dolby Atmos",
            "genre": "Thriller / Mystery",
            "certification": "UA",
            "release_date": date.today() - timedelta(days=4),
            "status": "NOW_SHOWING",
            "poster_file": "monsoon-meridian.jpg",
            "poster": ("monsoon-meridian.svg", "MONSOON MERIDIAN", "4K LASER · DOLBY ATMOS", "#dc2626", "#1c1917"),
        },
        {
            "title": "CRIMSON VELVET",
            "slug": "crimson-velvet",
            "synopsis": "A sweeping musical drama inside a historic South Indian theatre revival, scored for multi-channel spatial cinema.",
            "duration_minutes": 156,
            "language": "Tamil",
            "format": "4K RGB Laser · 7.1 Surround",
            "genre": "Musical / Drama",
            "certification": "U",
            "release_date": date.today() - timedelta(days=10),
            "status": "NOW_SHOWING",
            "poster_file": "crimson-velvet.jpg",
            "poster": ("crimson-velvet.svg", "CRIMSON VELVET", "SPATIAL SOUND EDITION", "#e11d48", "#271018"),
        },
        {
            "title": "ORBITAL HORIZON",
            "slug": "orbital-horizon",
            "synopsis": "A deep-space rescue mission tests an international crew's precision when solar storms sever Earth telemetry.",
            "duration_minutes": 139,
            "language": "English",
            "format": "2.39:1 Scope · Dolby Atmos",
            "genre": "Sci-Fi / Adventure",
            "certification": "UA",
            "release_date": date.today() - timedelta(days=2),
            "status": "NOW_SHOWING",
            "poster_file": "orbital-horizon.jpg",
            "poster": ("orbital-horizon.svg", "ORBITAL HORIZON", "2.39:1 SCOPE PRESENTATION", "#f59e0b", "#0f172a"),
        },
        {
            "title": "TAMIRABARANI CHRONICLES",
            "slug": "tamirabarani-chronicles",
            "synopsis": "An upcoming historical epic tracing river trade, temple architecture, and forgotten folk ballads across southern Tamil Nadu.",
            "duration_minutes": 164,
            "language": "Tamil",
            "format": "4K RGB Laser · Dolby Atmos",
            "genre": "Historical / Epic",
            "certification": "U",
            "release_date": date.today() + timedelta(days=14),
            "status": "UPCOMING",
            "poster_file": "tamirabarani-chronicles.jpg",
            "poster": ("tamirabarani-chronicles.svg", "TAMIRABARANI", "COMING NEXT MONTH", "#ea580c", "#1e1b18"),
        },
    ]

    posters_root = BASE_DIR / "frontend" / "public" / "posters"
    movies_by_slug: dict[str, Movie] = {}
    for mdef in movie_defs:
        movie = db.scalar(select(Movie).where(Movie.slug == mdef["slug"]))
        jpg_path = posters_root / mdef["poster_file"]
        poster_url = f"/posters/{mdef['poster_file']}" if jpg_path.exists() else _ensure_poster_svg(*mdef["poster"])
        if not movie:
            movie = Movie(
                title=mdef["title"],
                slug=mdef["slug"],
                synopsis=mdef["synopsis"],
                duration_minutes=mdef["duration_minutes"],
                language=mdef["language"],
                format=mdef["format"],
                genre=mdef["genre"],
                certification=mdef["certification"],
                release_date=mdef["release_date"],
                status=mdef["status"],
                poster_url=poster_url,
                backdrop_url=poster_url,
            )
            db.add(movie)
            db.flush()
            db.add(MovieAsset(movie_id=movie.id, asset_type="POSTER", url=poster_url, label="Official Key Art"))
        else:
            if movie.poster_url and movie.poster_url.endswith(".svg") and jpg_path.exists():
                movie.poster_url = poster_url
                movie.backdrop_url = poster_url
                db.flush()
        movies_by_slug[mdef["slug"]] = movie

    # 5. Pricing Rules & Promotions
    if not db.scalar(select(PricingRule).limit(1)):
        db.add_all([
            PricingRule(
                name="Weekend Evening Premium (+15%)",
                rule_type="WEEKEND",
                multiplier=1.15,
                flat_adjustment=0.0,
                is_active=True,
                priority=10,
            ),
            PricingRule(
                name="High-Demand Surge (>=60% Occupancy, +12%)",
                rule_type="DEMAND_SURGE",
                multiplier=1.12,
                flat_adjustment=0.0,
                min_occupancy_pct=60.0,
                is_active=True,
                priority=20,
            ),
            PricingRule(
                name="Last-Minute Showtime Adjustment (<=3h, +₹15)",
                rule_type="TIME_TO_SHOW",
                multiplier=1.0,
                flat_adjustment=15.0,
                max_hours_before_show=3.0,
                is_active=True,
                priority=30,
            ),
        ])
        db.flush()

    if not db.scalar(select(Promotion).limit(1)):
        db.add_all([
            Promotion(
                code="KINO10",
                description="10% off on bookings above ₹300 (up to ₹150)",
                discount_type="PERCENT",
                discount_value=10.0,
                min_subtotal=300.0,
                max_discount=150.0,
                usage_limit=500,
                is_active=True,
            ),
            Promotion(
                code="VELVET50",
                description="Flat ₹50 off on bookings above ₹400",
                discount_type="FLAT",
                discount_value=50.0,
                min_subtotal=400.0,
                max_discount=50.0,
                usage_limit=500,
                is_active=True,
            ),
        ])
        db.flush()

    # 6. Shows (only create if none exist yet; ZERO fake bookings!)
    if not db.scalar(select(Show).limit(1)) and aud.published_layout_version_id:
        layout_id = aud.published_layout_version_id
        seats = db.scalars(select(Seat).where(Seat.layout_version_id == layout_id)).all()
        rules = db.scalars(select(PricingRule).where(PricingRule.is_active.is_(True))).all()

        now = datetime.now(timezone.utc).replace(minute=0, second=0, microsecond=0)
        schedule_specs = [
            ("monsoon-meridian", now + timedelta(hours=3), 1.0, True),
            ("monsoon-meridian", now + timedelta(hours=7), 1.05, True),
            ("crimson-velvet", now + timedelta(hours=5), 1.0, True),
            ("orbital-horizon", now + timedelta(hours=9), 1.1, True),
            ("monsoon-meridian", now + timedelta(days=1, hours=4), 1.0, True),
            ("orbital-horizon", now + timedelta(days=1, hours=8), 1.05, True),
        ]
        for slug, start_dt, mult, demand_on in schedule_specs:
            mov = movies_by_slug[slug]
            show = Show(
                movie_id=mov.id,
                auditorium_id=aud.id,
                layout_version_id=layout_id,
                start_time=start_dt,
                end_time=start_dt + timedelta(minutes=mov.duration_minutes + 15),
                screen_format=mov.format,
                language=mov.language,
                base_price_multiplier=mult,
                demand_pricing_enabled=demand_on,
                status="ON_SALE",
            )
            db.add(show)
            db.flush()

            for seat in seats:
                base_p = seat.section.base_price
                dyn_p, _ = compute_dynamic_price(
                    base_price=base_p,
                    category=seat.category,
                    show_start_time=show.start_time,
                    occupancy_pct=0.0,
                    rules=rules,
                    show_multiplier=show.base_price_multiplier,
                    demand_pricing_enabled=show.demand_pricing_enabled,
                )
                db.add(
                    ShowSeatInventory(
                        show_id=show.id,
                        seat_id=seat.id,
                        status="ADMIN_BLOCKED" if seat.default_blocked else "AVAILABLE",
                        base_price=base_p,
                        dynamic_price=dyn_p,
                    )
                )
        db.flush()
    db.commit()
