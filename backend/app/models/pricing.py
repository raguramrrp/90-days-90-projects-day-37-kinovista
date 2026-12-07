from datetime import datetime, timezone
from typing import Optional
from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


def _utcnow():
    return datetime.now(timezone.utc)


class PricingRule(Base):
    __tablename__ = "pricing_rules"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    rule_type: Mapped[str] = mapped_column(String(32), nullable=False, index=True)
    auditorium_id: Mapped[Optional[int]] = mapped_column(ForeignKey("auditoriums.id"), nullable=True)
    show_id: Mapped[Optional[int]] = mapped_column(ForeignKey("shows.id"), nullable=True)
    section_category: Mapped[Optional[str]] = mapped_column(String(32), nullable=True)
    multiplier: Mapped[float] = mapped_column(Float, default=1.0, nullable=False)
    flat_adjustment: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    min_occupancy_pct: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    max_hours_before_show: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    priority: Mapped[int] = mapped_column(Integer, default=10, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)


class PricingHistory(Base):
    __tablename__ = "pricing_history"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    show_id: Mapped[Optional[int]] = mapped_column(ForeignKey("shows.id"), nullable=True, index=True)
    seat_category: Mapped[str] = mapped_column(String(32), nullable=False)
    old_price: Mapped[float] = mapped_column(Float, nullable=False)
    new_price: Mapped[float] = mapped_column(Float, nullable=False)
    applied_rules_json: Mapped[str] = mapped_column(Text, default="[]", nullable=False)
    reason: Mapped[str] = mapped_column(String(200), default="", nullable=False)
    changed_by_id: Mapped[Optional[int]] = mapped_column(ForeignKey("users.id"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)


class Promotion(Base):
    __tablename__ = "promotions"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    code: Mapped[str] = mapped_column(String(40), unique=True, nullable=False, index=True)
    description: Mapped[str] = mapped_column(String(200), default="", nullable=False)
    discount_type: Mapped[str] = mapped_column(String(16), default="PERCENT", nullable=False)
    discount_value: Mapped[float] = mapped_column(Float, default=10.0, nullable=False)
    min_subtotal: Mapped[float] = mapped_column(Float, default=200.0, nullable=False)
    max_discount: Mapped[float] = mapped_column(Float, default=250.0, nullable=False)
    usage_limit: Mapped[int] = mapped_column(Integer, default=1000, nullable=False)
    used_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    valid_until: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)


class AuditLog(Base):
    __tablename__ = "audit_logs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    actor_user_id: Mapped[Optional[int]] = mapped_column(ForeignKey("users.id"), nullable=True, index=True)
    action: Mapped[str] = mapped_column(String(80), nullable=False, index=True)
    entity_type: Mapped[str] = mapped_column(String(60), nullable=False)
    entity_id: Mapped[str] = mapped_column(String(64), default="", nullable=False)
    details_json: Mapped[str] = mapped_column(Text, default="{}", nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)
