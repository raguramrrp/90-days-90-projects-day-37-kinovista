import base64
import io
from datetime import timedelta, timezone
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4, landscape
from reportlab.lib.units import mm
from reportlab.lib.utils import ImageReader
from reportlab.pdfgen import canvas
import qrcode

from app.models.booking import Booking, Ticket


def compute_nearest_entry_gate(booking: Booking) -> dict[str, str]:
    """
    Computes the nearest auditorium entry gate and aisle guidance from actual 3D seat coordinates.
    """
    seats = booking.booking_seats or []
    show = booking.show
    aud = show.auditorium if show else None
    has_lift = bool(aud.has_lift_access) if aud else True

    if not seats:
        return {
            "gate_name": "Gate A1 — Main Auditorium Concourse",
            "aisle_guidance": "Follow central concourse signs to your row",
            "access_note": "Lift Access Available" if has_lift else "Staircase Concourse",
        }

    # Resolve seat coordinates if available
    xs: list[float] = []
    zs: list[float] = []
    any_accessible = False
    blocks: list[str] = []
    for bs in seats:
        seat_obj = getattr(bs, "seat", None)
        if seat_obj:
            blocks.append(seat_obj.block_name)
            if seat_obj.is_accessible:
                any_accessible = True
            if seat_obj.coordinate:
                xs.append(seat_obj.coordinate.x)
                zs.append(seat_obj.coordinate.z)

    avg_x = sum(xs) / len(xs) if xs else 0.0
    avg_z = sum(zs) / len(zs) if zs else 0.0
    primary_block = blocks[0] if blocks else "CENTER"

    # Rear/Balcony rows (z >= 2.5) or accessible seats are nearest to Rear Lift Concourse
    if any_accessible or avg_z >= 2.5:
        if avg_x > 1.5 or primary_block == "RIGHT":
            gate = "Gate B2 — Rear Balcony Right Entry"
            aisle = "Enter from Rear Right Concourse · Proceed down Right Aisle"
        else:
            gate = "Gate B1 — Rear Lift Lobby & Balcony Left Entry"
            aisle = "Direct Lift Access to Rear Concourse · Proceed down Left Aisle"
    else:
        if avg_x > 0.5 or primary_block == "RIGHT":
            gate = "Gate A2 — Front-Right Orchestra Entry"
            aisle = "Enter via Lower Right Corridor · Follow illuminated Right Aisle steps"
        else:
            gate = "Gate A1 — Front-Left Orchestra Entry"
            aisle = "Enter via Lower Left Corridor · Follow illuminated Left Aisle steps"

    return {
        "gate_name": gate,
        "aisle_guidance": aisle,
        "access_note": "Wheelchair / Lift Accessible Route" if any_accessible or (has_lift and avg_z >= 2.5) else ("Lift Available to Level" if has_lift else "Standard Entry"),
    }


def generate_qr_png_bytes(qr_payload: str) -> bytes:
    qr = qrcode.QRCode(
        version=2,
        error_correction=qrcode.constants.ERROR_CORRECT_M,
        box_size=8,
        border=2,
    )
    qr.add_data(qr_payload)
    qr.make(fit=True)
    img = qr.make_image(fill_color="#111111", back_color="#FFFFFF")
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def generate_qr_data_url(qr_payload: str) -> str:
    raw = generate_qr_png_bytes(qr_payload)
    return "data:image/png;base64," + base64.b64encode(raw).decode("ascii")


def generate_ticket_pdf_bytes(booking: Booking, ticket: Ticket) -> bytes:
    """
    Renders a clean, real-world cinema admission ticket (landscape A4 card)
    with crisp white ticket stock, thin RR Cinemas accent stripe, showtime,
    seat table, nearest entry gate, itemized pricing, and perforated QR tear-off stub.
    """
    buf = io.BytesIO()
    page_w, page_h = landscape(A4)
    c = canvas.Canvas(buf, pagesize=(page_w, page_h))

    # Subtle neutral paper backdrop
    c.setFillColor(colors.HexColor("#F3F4F6"))
    c.rect(0, 0, page_w, page_h, fill=1, stroke=0)

    card_x = 18 * mm
    card_y = 24 * mm
    card_w = page_w - 36 * mm
    card_h = page_h - 48 * mm
    stub_x = card_x + card_w * 0.70

    # Clean White Ticket Stock with thin neutral border
    c.setFillColor(colors.white)
    c.setStrokeColor(colors.HexColor("#D1D5DB"))
    c.setLineWidth(1)
    c.roundRect(card_x, card_y, card_w, card_h, 8, fill=1, stroke=1)

    # Right Tear-Off Stub on warm off-white stock
    c.setFillColor(colors.HexColor("#F9FAFB"))
    c.roundRect(stub_x, card_y, card_x + card_w - stub_x, card_h, 8, fill=1, stroke=0)
    c.rect(stub_x, card_y, 10, card_h, fill=1, stroke=0)

    # Top thin cinema red accent stripe (real-world thermal/e-ticket style)
    c.setFillColor(colors.HexColor("#E52D32"))
    c.rect(card_x, card_y + card_h - 3 * mm, card_w, 3 * mm, fill=1, stroke=0)

    show = booking.show
    aud = show.auditorium if show else None
    theatre = aud.theatre if aud else None
    movie = show.movie if show else None

    theatre_name = theatre.name if theatre else "RR Cinemas"
    theatre_addr = theatre.address if theatre else "High Ground Concourse, Tirunelveli"
    aud_name = aud.name if aud else "Screen 1 — Grand Velvet Auditorium"

    # Header bar
    c.setFillColor(colors.HexColor("#E52D32"))
    c.setFont("Helvetica-Bold", 10)
    c.drawString(card_x + 12 * mm, card_y + card_h - 12 * mm, f"{theatre_name.upper()}  ·  ADMISSION TICKET")

    c.setFillColor(colors.HexColor("#6B7280"))
    c.setFont("Courier-Bold", 9.5)
    c.drawRightString(stub_x - 10 * mm, card_y + card_h - 12 * mm, f"BOOKING ID: {booking.booking_reference}")

    movie_title = movie.title if movie else "FEATURE PRESENTATION"
    c.setFillColor(colors.HexColor("#111827"))
    c.setFont("Helvetica-Bold", 22)
    c.drawString(card_x + 12 * mm, card_y + card_h - 23 * mm, movie_title[:36])

    fmt_text = (show.screen_format if show else "4K RGB LASER · ATMOS")[:34]
    c.setFillColor(colors.HexColor("#4B5563"))
    c.setFont("Helvetica", 9.5)
    c.drawString(
        card_x + 12 * mm,
        card_y + card_h - 29.5 * mm,
        f"{show.language if show else 'Tamil'}  ·  {movie.certification if movie else 'UA'}  ·  {movie.duration_minutes if movie else 145} mins  ·  {fmt_text}",
    )

    # Divider line
    c.setStrokeColor(colors.HexColor("#E5E7EB"))
    c.line(card_x + 12 * mm, card_y + card_h - 34 * mm, stub_x - 10 * mm, card_y + card_h - 34 * mm)

    # Theatre & Auditorium Row
    y = card_y + card_h - 43 * mm
    c.setFillColor(colors.HexColor("#6B7280"))
    c.setFont("Helvetica-Bold", 7.5)
    c.drawString(card_x + 12 * mm, y, "CINEMA & AUDITORIUM")
    c.setFillColor(colors.HexColor("#111827"))
    c.setFont("Helvetica-Bold", 11.5)
    c.drawString(card_x + 12 * mm, y - 5.5 * mm, f"{theatre_name} — {aud_name}")
    c.setFillColor(colors.HexColor("#6B7280"))
    c.setFont("Helvetica", 8.5)
    c.drawString(card_x + 12 * mm, y - 10.5 * mm, theatre_addr)

    # Nearest Entry Gate strip (clean bordered inset)
    gate_info = compute_nearest_entry_gate(booking)
    gate_box_y = y - 31 * mm
    c.setFillColor(colors.HexColor("#F9FAFB"))
    c.setStrokeColor(colors.HexColor("#E5E7EB"))
    c.setLineWidth(0.8)
    c.roundRect(card_x + 12 * mm, gate_box_y, stub_x - card_x - 22 * mm, 16 * mm, 4, fill=1, stroke=1)

    c.setFillColor(colors.HexColor("#E52D32"))
    c.setFont("Helvetica-Bold", 7.5)
    c.drawString(card_x + 15 * mm, gate_box_y + 11.5 * mm, "NEAREST ENTRY GATE & ACCESS")
    c.setFillColor(colors.HexColor("#111827"))
    c.setFont("Helvetica-Bold", 10.5)
    c.drawString(card_x + 15 * mm, gate_box_y + 6.2 * mm, gate_info["gate_name"])
    c.setFillColor(colors.HexColor("#4B5563"))
    c.setFont("Helvetica", 8)
    c.drawString(card_x + 15 * mm, gate_box_y + 1.8 * mm, f"{gate_info['aisle_guidance']} ({gate_info['access_note']})")

    # Show Date, Showtime, Doors Open
    grid_y = gate_box_y - 11 * mm
    ist_tz = timezone(timedelta(hours=5, minutes=30))
    if show:
        start_dt = show.start_time if show.start_time.tzinfo else show.start_time.replace(tzinfo=timezone.utc)
        local_dt = start_dt.astimezone(ist_tz)
        date_str = local_dt.strftime("%a, %d %b %Y")
        time_str = local_dt.strftime("%I:%M %p IST")
        doors_str = (local_dt - timedelta(minutes=20)).strftime("%I:%M %p")
    else:
        date_str, time_str, doors_str = "Scheduled", "TBA", "TBA"

    col1 = card_x + 12 * mm
    col2 = card_x + 68 * mm
    col3 = card_x + 124 * mm

    for lx, label, val in (
        (col1, "SHOW DATE", date_str),
        (col2, "SHOWTIME", time_str),
        (col3, "DOORS OPEN", doors_str),
    ):
        c.setFillColor(colors.HexColor("#6B7280"))
        c.setFont("Helvetica-Bold", 7.5)
        c.drawString(lx, grid_y, label)
        c.setFillColor(colors.HexColor("#111827"))
        c.setFont("Helvetica-Bold", 11)
        c.drawString(lx, grid_y - 5 * mm, val)

    # Seats tabular block
    seats_y = grid_y - 17 * mm
    c.setFillColor(colors.HexColor("#6B7280"))
    c.setFont("Helvetica-Bold", 7.5)
    c.drawString(col1, seats_y, f"SEATS RESERVED ({booking.seat_count})")
    seat_summary = ",  ".join(f"{bs.seat_code} ({bs.category.replace('_', ' ').title()})" for bs in booking.booking_seats[:12])
    c.setFillColor(colors.HexColor("#111827"))
    c.setFont("Helvetica-Bold", 11)
    c.drawString(col1, seats_y - 6 * mm, seat_summary[:82])

    # Bottom Guest & Payment summary
    foot_y = card_y + 8 * mm
    c.setStrokeColor(colors.HexColor("#E5E7EB"))
    c.line(col1, foot_y + 7 * mm, stub_x - 10 * mm, foot_y + 7 * mm)
    c.setFillColor(colors.HexColor("#4B5563"))
    c.setFont("Helvetica", 8.5)
    c.drawString(col1, foot_y + 1.5 * mm, f"Guest: {booking.customer_name}   |   {booking.customer_email}")
    c.setFillColor(colors.HexColor("#065F46"))
    c.setFont("Helvetica-Bold", 9.5)
    c.drawRightString(
        stub_x - 10 * mm,
        foot_y + 1.5 * mm,
        f"Total Paid: INR {booking.total_amount:.2f} (incl. Fee & GST)",
    )

    # Perforated Tear-Off Divider with Semi-Circle Notches
    c.setDash(3, 4)
    c.setStrokeColor(colors.HexColor("#CBD5E1"))
    c.setLineWidth(1)
    c.line(stub_x, card_y + 6 * mm, stub_x, card_y + card_h - 6 * mm)
    c.setDash()

    c.setFillColor(colors.HexColor("#F3F4F6"))
    c.circle(stub_x, card_y, 4.5 * mm, fill=1, stroke=0)
    c.circle(stub_x, card_y + card_h, 4.5 * mm, fill=1, stroke=0)

    # Right Tear-Off QR Stub
    stub_center_x = stub_x + (card_x + card_w - stub_x) / 2
    c.setFillColor(colors.HexColor("#111827"))
    c.setFont("Helvetica-Bold", 9.5)
    c.drawCentredString(stub_center_x, card_y + card_h - 14 * mm, "ADMIT AT GATE")
    c.setFillColor(colors.HexColor("#E52D32"))
    c.setFont("Helvetica-Bold", 8.5)
    c.drawCentredString(stub_center_x, card_y + card_h - 20 * mm, gate_info["gate_name"].split("—")[0].strip())

    qr_bytes = generate_qr_png_bytes(ticket.qr_payload)
    qr_img = ImageReader(io.BytesIO(qr_bytes))
    qr_size = 46 * mm
    c.drawImage(qr_img, stub_center_x - qr_size / 2, card_y + card_h / 2 - qr_size / 2 + 2 * mm, width=qr_size, height=qr_size)

    c.setFillColor(colors.HexColor("#111827"))
    c.setFont("Courier-Bold", 8.5)
    c.drawCentredString(stub_center_x, card_y + 26 * mm, ticket.ticket_token)
    c.setFillColor(colors.HexColor("#6B7280"))
    c.setFont("Helvetica", 7.5)
    c.drawCentredString(stub_center_x, card_y + 20 * mm, f"Ref: {booking.booking_reference}")
    c.drawCentredString(stub_center_x, card_y + 14 * mm, f"Status: {ticket.status} · Single Entry")
    c.drawCentredString(stub_center_x, card_y + 8 * mm, f"Seats: {', '.join(bs.seat_code for bs in booking.booking_seats[:6])}")

    c.showPage()
    c.save()
    return buf.getvalue()
