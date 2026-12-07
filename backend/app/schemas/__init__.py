from datetime import date, datetime
from typing import Any, Optional
from pydantic import BaseModel, EmailStr, Field


class TokenOut(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: dict[str, Any]


class RegisterIn(BaseModel):
    email: EmailStr
    full_name: str = Field(min_length=2, max_length=120)
    phone: str = ""
    password: str = Field(min_length=6, max_length=100)


class LoginIn(BaseModel):
    email: EmailStr
    password: str


class RoleUpdateIn(BaseModel):
    role_name: str
    is_active: bool = True


class MovieIn(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    synopsis: str = ""
    duration_minutes: int = Field(default=145, ge=30, le=360)
    language: str = "Tamil"
    format: str = "4K RGB Laser · Dolby Atmos"
    genre: str = "Drama"
    certification: str = "UA"
    release_date: Optional[date] = None
    status: str = "NOW_SHOWING"
    poster_url: str = ""
    backdrop_url: str = ""


class ShowIn(BaseModel):
    movie_id: int
    auditorium_id: int
    layout_version_id: Optional[int] = None
    start_time: datetime
    screen_format: Optional[str] = None
    language: Optional[str] = None
    base_price_multiplier: float = Field(default=1.0, ge=0.5, le=3.0)
    demand_pricing_enabled: bool = True


class LayoutGenerateIn(BaseModel):
    name: Optional[str] = None
    width_m: float = Field(default=22.0, ge=10.0, le=45.0)
    depth_m: float = Field(default=28.0, ge=12.0, le=50.0)
    height_m: float = Field(default=10.5, ge=5.0, le=20.0)
    screen_width_m: float = Field(default=15.8, ge=6.0, le=30.0)
    screen_height_m: float = Field(default=6.6, ge=3.0, le=16.0)
    screen_z_m: float = -12.6
    screen_y_m: float = 4.6
    screen_aspect_ratio: str = "2.39:1"
    floor_rake_deg: float = Field(default=10.2, ge=0.0, le=25.0)
    config: dict[str, Any]


class SeatUpdateIn(BaseModel):
    x: Optional[float] = None
    y: Optional[float] = None
    z: Optional[float] = None
    yaw_deg: Optional[float] = None
    category: Optional[str] = None
    is_accessible: Optional[bool] = None
    default_blocked: Optional[bool] = None
    seat_code: Optional[str] = None


class SeatCreateIn(BaseModel):
    row_label: str = Field(min_length=1, max_length=6)
    seat_number: int = Field(ge=1, le=99)
    section_id: int
    block_name: str = "CENTER"
    category: str = "PREMIUM"
    x: float
    y: float
    z: float
    yaw_deg: float = 0.0
    is_accessible: bool = False


class SeatLockIn(BaseModel):
    seat_ids: list[int]
    session_token: str = Field(min_length=6, max_length=120)
    ttl_seconds: Optional[int] = Field(default=None, ge=30, le=900)


class CheckoutIn(BaseModel):
    show_id: int
    seat_ids: list[int]
    session_token: str
    customer_name: str = Field(min_length=2, max_length=120)
    customer_email: EmailStr
    customer_phone: str = ""
    promo_code: Optional[str] = None
    idempotency_key: str = Field(min_length=6, max_length=120)


class ConfirmPaymentIn(BaseModel):
    session_token: str
    simulate_success: bool = True
    razorpay_payment_id: Optional[str] = None
    razorpay_signature: Optional[str] = None


class PricingRuleIn(BaseModel):
    name: str
    rule_type: str
    auditorium_id: Optional[int] = None
    show_id: Optional[int] = None
    section_category: Optional[str] = None
    multiplier: float = Field(default=1.0, ge=0.2, le=4.0)
    flat_adjustment: float = 0.0
    min_occupancy_pct: Optional[float] = None
    max_hours_before_show: Optional[float] = None
    is_active: bool = True
    priority: int = 10


class RecommendationIn(BaseModel):
    group_size: int = Field(default=2, ge=1, le=10)
    budget_max: Optional[float] = None
    preferred_category: Optional[str] = None
    weights: Optional[dict[str, float]] = None


class QRVerifyIn(BaseModel):
    code: str = Field(min_length=3, max_length=240)
    show_id: Optional[int] = None
    gate_name: str = "Main Entry Gate A"
    commit_checkin: bool = True


class SimSessionCreateIn(BaseModel):
    name: str = "Auditorium Simulation"
    mode: str = "LIVE_BOOKING"
    layout_version_id: int
    show_id: Optional[int] = None
    config: dict[str, Any] = {}
