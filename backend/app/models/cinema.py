from datetime import date, datetime, timezone
from typing import Optional
from sqlalchemy import Boolean, Date, DateTime, Float, ForeignKey, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base


def _utcnow():
    return datetime.now(timezone.utc)


class Movie(Base):
    __tablename__ = "movies"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    slug: Mapped[str] = mapped_column(String(200), unique=True, nullable=False, index=True)
    synopsis: Mapped[str] = mapped_column(Text, default="", nullable=False)
    duration_minutes: Mapped[int] = mapped_column(Integer, default=145, nullable=False)
    language: Mapped[str] = mapped_column(String(60), default="Tamil", nullable=False)
    format: Mapped[str] = mapped_column(String(60), default="4K RGB Laser · Dolby Atmos", nullable=False)
    genre: Mapped[str] = mapped_column(String(120), default="Action / Drama", nullable=False)
    certification: Mapped[str] = mapped_column(String(16), default="UA", nullable=False)
    release_date: Mapped[Optional[date]] = mapped_column(Date, nullable=True)
    status: Mapped[str] = mapped_column(String(24), default="NOW_SHOWING", nullable=False, index=True)
    poster_url: Mapped[str] = mapped_column(String(500), default="", nullable=False)
    backdrop_url: Mapped[str] = mapped_column(String(500), default="", nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)

    assets: Mapped[list["MovieAsset"]] = relationship("MovieAsset", back_populates="movie", cascade="all, delete-orphan")
    shows: Mapped[list["Show"]] = relationship("Show", back_populates="movie")


class MovieAsset(Base):
    __tablename__ = "movie_assets"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    movie_id: Mapped[int] = mapped_column(ForeignKey("movies.id", ondelete="CASCADE"), nullable=False, index=True)
    asset_type: Mapped[str] = mapped_column(String(32), default="POSTER", nullable=False)
    url: Mapped[str] = mapped_column(String(500), nullable=False)
    label: Mapped[str] = mapped_column(String(120), default="", nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)

    movie: Mapped["Movie"] = relationship("Movie", back_populates="assets")


class Theatre(Base):
    __tablename__ = "theatres"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    city: Mapped[str] = mapped_column(String(100), nullable=False)
    address: Mapped[str] = mapped_column(Text, default="", nullable=False)
    amenities_json: Mapped[str] = mapped_column(Text, default="[]", nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)

    auditoriums: Mapped[list["Auditorium"]] = relationship("Auditorium", back_populates="theatre")


class Auditorium(Base):
    __tablename__ = "auditoriums"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    theatre_id: Mapped[int] = mapped_column(ForeignKey("theatres.id"), nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    code: Mapped[str] = mapped_column(String(40), unique=True, nullable=False, index=True)
    description: Mapped[str] = mapped_column(Text, default="", nullable=False)
    reconstruction_note: Mapped[str] = mapped_column(
        Text,
        default="Configurable 3D auditorium reconstruction inspired by public interior references; dimensions, row counts, and seat placement are editable.",
        nullable=False,
    )
    has_lift_access: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    published_layout_version_id: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)

    theatre: Mapped["Theatre"] = relationship("Theatre", back_populates="auditoriums")
    layout_versions: Mapped[list["AuditoriumLayoutVersion"]] = relationship(
        "AuditoriumLayoutVersion", back_populates="auditorium", cascade="all, delete-orphan"
    )
    shows: Mapped[list["Show"]] = relationship("Show", back_populates="auditorium")


class AuditoriumLayoutVersion(Base):
    __tablename__ = "auditorium_layout_versions"
    __table_args__ = (UniqueConstraint("auditorium_id", "version_number", name="uq_auditorium_version"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    auditorium_id: Mapped[int] = mapped_column(ForeignKey("auditoriums.id", ondelete="CASCADE"), nullable=False, index=True)
    version_number: Mapped[int] = mapped_column(Integer, nullable=False)
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    status: Mapped[str] = mapped_column(String(24), default="DRAFT", nullable=False, index=True)
    width_m: Mapped[float] = mapped_column(Float, default=22.0, nullable=False)
    depth_m: Mapped[float] = mapped_column(Float, default=28.0, nullable=False)
    height_m: Mapped[float] = mapped_column(Float, default=10.5, nullable=False)
    screen_width_m: Mapped[float] = mapped_column(Float, default=15.6, nullable=False)
    screen_height_m: Mapped[float] = mapped_column(Float, default=6.8, nullable=False)
    screen_z_m: Mapped[float] = mapped_column(Float, default=-12.8, nullable=False)
    screen_y_m: Mapped[float] = mapped_column(Float, default=4.6, nullable=False)
    screen_aspect_ratio: Mapped[str] = mapped_column(String(16), default="2.39:1", nullable=False)
    floor_rake_deg: Mapped[float] = mapped_column(Float, default=9.5, nullable=False)
    config_json: Mapped[str] = mapped_column(Text, default="{}", nullable=False)
    created_by_id: Mapped[Optional[int]] = mapped_column(ForeignKey("users.id"), nullable=True)
    published_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)

    auditorium: Mapped["Auditorium"] = relationship("Auditorium", back_populates="layout_versions")
    sections: Mapped[list["SeatingSection"]] = relationship(
        "SeatingSection", back_populates="layout_version", cascade="all, delete-orphan"
    )
    rows: Mapped[list["SeatRow"]] = relationship(
        "SeatRow", back_populates="layout_version", cascade="all, delete-orphan"
    )
    seats: Mapped[list["Seat"]] = relationship(
        "Seat", back_populates="layout_version", cascade="all, delete-orphan"
    )


class SeatingSection(Base):
    __tablename__ = "seating_sections"
    __table_args__ = (UniqueConstraint("layout_version_id", "code", name="uq_layout_section_code"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    layout_version_id: Mapped[int] = mapped_column(
        ForeignKey("auditorium_layout_versions.id", ondelete="CASCADE"), nullable=False, index=True
    )
    name: Mapped[str] = mapped_column(String(80), nullable=False)
    code: Mapped[str] = mapped_column(String(32), nullable=False)
    category: Mapped[str] = mapped_column(String(32), nullable=False)
    base_price: Mapped[float] = mapped_column(Float, nullable=False)
    color_hex: Mapped[str] = mapped_column(String(16), default="#C81E2B", nullable=False)
    sort_order: Mapped[int] = mapped_column(Integer, default=0, nullable=False)

    layout_version: Mapped["AuditoriumLayoutVersion"] = relationship("AuditoriumLayoutVersion", back_populates="sections")
    rows: Mapped[list["SeatRow"]] = relationship("SeatRow", back_populates="section")
    seats: Mapped[list["Seat"]] = relationship("Seat", back_populates="section")


class SeatRow(Base):
    __tablename__ = "seat_rows"
    __table_args__ = (UniqueConstraint("layout_version_id", "row_label", name="uq_layout_row_label"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    layout_version_id: Mapped[int] = mapped_column(
        ForeignKey("auditorium_layout_versions.id", ondelete="CASCADE"), nullable=False, index=True
    )
    section_id: Mapped[int] = mapped_column(ForeignKey("seating_sections.id", ondelete="CASCADE"), nullable=False)
    row_label: Mapped[str] = mapped_column(String(8), nullable=False)
    row_index: Mapped[int] = mapped_column(Integer, nullable=False)
    z_pos: Mapped[float] = mapped_column(Float, nullable=False)
    elevation_y: Mapped[float] = mapped_column(Float, nullable=False)
    row_spacing_m: Mapped[float] = mapped_column(Float, default=1.08, nullable=False)

    layout_version: Mapped["AuditoriumLayoutVersion"] = relationship("AuditoriumLayoutVersion", back_populates="rows")
    section: Mapped["SeatingSection"] = relationship("SeatingSection", back_populates="rows")
    seats: Mapped[list["Seat"]] = relationship("Seat", back_populates="row")


class Seat(Base):
    __tablename__ = "seats"
    __table_args__ = (UniqueConstraint("layout_version_id", "seat_code", name="uq_layout_seat_code"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    layout_version_id: Mapped[int] = mapped_column(
        ForeignKey("auditorium_layout_versions.id", ondelete="CASCADE"), nullable=False, index=True
    )
    section_id: Mapped[int] = mapped_column(ForeignKey("seating_sections.id", ondelete="CASCADE"), nullable=False, index=True)
    row_id: Mapped[int] = mapped_column(ForeignKey("seat_rows.id", ondelete="CASCADE"), nullable=False, index=True)
    seat_code: Mapped[str] = mapped_column(String(16), nullable=False)
    row_label: Mapped[str] = mapped_column(String(8), nullable=False)
    seat_number: Mapped[int] = mapped_column(Integer, nullable=False)
    col_index: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    block_name: Mapped[str] = mapped_column(String(24), default="CENTER", nullable=False)
    category: Mapped[str] = mapped_column(String(32), default="PREMIUM", nullable=False)
    is_accessible: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    is_aisle_edge: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    default_blocked: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    metadata_json: Mapped[str] = mapped_column(Text, default="{}", nullable=False)

    layout_version: Mapped["AuditoriumLayoutVersion"] = relationship("AuditoriumLayoutVersion", back_populates="seats")
    section: Mapped["SeatingSection"] = relationship("SeatingSection", back_populates="seats")
    row: Mapped["SeatRow"] = relationship("SeatRow", back_populates="seats")
    coordinate: Mapped["SeatCoordinate"] = relationship(
        "SeatCoordinate", back_populates="seat", uselist=False, cascade="all, delete-orphan"
    )


class SeatCoordinate(Base):
    __tablename__ = "seat_coordinates"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    seat_id: Mapped[int] = mapped_column(ForeignKey("seats.id", ondelete="CASCADE"), unique=True, nullable=False)
    x: Mapped[float] = mapped_column(Float, nullable=False)
    y: Mapped[float] = mapped_column(Float, nullable=False)
    z: Mapped[float] = mapped_column(Float, nullable=False)
    yaw_deg: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    pitch_deg: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    scale: Mapped[float] = mapped_column(Float, default=1.0, nullable=False)

    seat: Mapped["Seat"] = relationship("Seat", back_populates="coordinate")
