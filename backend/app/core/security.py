import hashlib
import hmac
import secrets
from datetime import datetime, timedelta, timezone
from typing import Optional

import bcrypt
import jwt

from app.core.config import get_settings


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def hash_password(password: str) -> str:
    salt = bcrypt.gensalt(rounds=10)
    return bcrypt.hashpw(password.encode("utf-8"), salt).decode("utf-8")


def verify_password(password: str, password_hash: str) -> bool:
    try:
        return bcrypt.checkpw(password.encode("utf-8"), password_hash.encode("utf-8"))
    except Exception:
        return False


def create_access_token(subject: str, role: str, expires_delta: Optional[timedelta] = None) -> str:
    settings = get_settings()
    now = utcnow()
    expire = now + (expires_delta or timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES))
    payload = {
        "sub": subject,
        "role": role,
        "iat": int(now.timestamp()),
        "exp": int(expire.timestamp()),
    }
    return jwt.encode(payload, settings.SECRET_KEY, algorithm="HS256")


def decode_access_token(token: str) -> dict:
    settings = get_settings()
    return jwt.decode(token, settings.SECRET_KEY, algorithms=["HS256"])


def generate_ticket_token() -> str:
    return f"KV-{secrets.token_hex(8).upper()}"


def sign_ticket_token(ticket_token: str, show_id: int, booking_id: int) -> str:
    settings = get_settings()
    msg = f"{ticket_token}|{show_id}|{booking_id}".encode("utf-8")
    return hmac.new(settings.QR_SIGNING_SECRET.encode("utf-8"), msg, hashlib.sha256).hexdigest()[:24]


def build_qr_payload(ticket_token: str, show_id: int, booking_id: int) -> tuple[str, str]:
    sig = sign_ticket_token(ticket_token, show_id, booking_id)
    payload = f"KV1|{ticket_token}|{sig}"
    return sig, payload


def verify_qr_payload(payload: str, ticket_token: str, show_id: int, booking_id: int) -> bool:
    parts = payload.strip().split("|")
    if len(parts) != 3 or parts[0] != "KV1" or parts[1] != ticket_token:
        return False
    expected_sig = sign_ticket_token(ticket_token, show_id, booking_id)
    return hmac.compare_digest(parts[2], expected_sig)
