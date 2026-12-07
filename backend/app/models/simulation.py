from datetime import datetime, timezone
from typing import Optional
from sqlalchemy import DateTime, ForeignKey, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base


def _utcnow():
    return datetime.now(timezone.utc)


class SimulationSession(Base):
    __tablename__ = "simulation_sessions"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    mode: Mapped[str] = mapped_column(String(32), nullable=False, index=True)
    show_id: Mapped[Optional[int]] = mapped_column(ForeignKey("shows.id"), nullable=True)
    layout_version_id: Mapped[int] = mapped_column(ForeignKey("auditorium_layout_versions.id"), nullable=False)
    config_json: Mapped[str] = mapped_column(Text, default="{}", nullable=False)
    metrics_json: Mapped[str] = mapped_column(Text, default="{}", nullable=False)
    status: Mapped[str] = mapped_column(String(24), default="ACTIVE", nullable=False)
    created_by_id: Mapped[Optional[int]] = mapped_column(ForeignKey("users.id"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)
    ended_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)

    events: Mapped[list["SimulationEvent"]] = relationship(
        "SimulationEvent", back_populates="session", cascade="all, delete-orphan"
    )
    seat_states: Mapped[list["SimulationSeatState"]] = relationship(
        "SimulationSeatState", back_populates="session", cascade="all, delete-orphan"
    )


class SimulationSeatState(Base):
    __tablename__ = "simulation_seat_states"
    __table_args__ = (UniqueConstraint("session_id", "seat_id", name="uq_sim_session_seat"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    session_id: Mapped[int] = mapped_column(ForeignKey("simulation_sessions.id", ondelete="CASCADE"), nullable=False, index=True)
    seat_id: Mapped[int] = mapped_column(ForeignKey("seats.id", ondelete="CASCADE"), nullable=False, index=True)
    status: Mapped[str] = mapped_column(String(24), default="AVAILABLE", nullable=False)
    holder_label: Mapped[str] = mapped_column(String(80), default="", nullable=False)
    expires_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, onupdate=_utcnow, nullable=False)

    session: Mapped["SimulationSession"] = relationship("SimulationSession", back_populates="seat_states")


class SimulationEvent(Base):
    __tablename__ = "simulation_events"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    session_id: Mapped[int] = mapped_column(ForeignKey("simulation_sessions.id", ondelete="CASCADE"), nullable=False, index=True)
    event_type: Mapped[str] = mapped_column(String(40), nullable=False)
    actor_label: Mapped[str] = mapped_column(String(80), default="", nullable=False)
    seat_id: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    seat_code: Mapped[str] = mapped_column(String(16), default="", nullable=False)
    outcome: Mapped[str] = mapped_column(String(32), default="OK", nullable=False)
    details_json: Mapped[str] = mapped_column(Text, default="{}", nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)

    session: Mapped["SimulationSession"] = relationship("SimulationSession", back_populates="events")
