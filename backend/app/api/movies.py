import re
import secrets
from pathlib import Path
from typing import Optional
from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import require_roles
from app.core.config import get_settings
from app.core.database import get_db
from app.models.cinema import Movie, MovieAsset
from app.models.users import User
from app.schemas import MovieIn

router = APIRouter(prefix="/api/movies", tags=["movies"])


def _slugify(text: str) -> str:
    s = re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")
    return s or f"movie-{secrets.token_hex(3)}"


def _movie_dict(m: Movie) -> dict:
    return {
        "id": m.id,
        "title": m.title,
        "slug": m.slug,
        "synopsis": m.synopsis,
        "duration_minutes": m.duration_minutes,
        "language": m.language,
        "format": m.format,
        "genre": m.genre,
        "certification": m.certification,
        "release_date": m.release_date.isoformat() if m.release_date else None,
        "status": m.status,
        "poster_url": m.poster_url,
        "backdrop_url": m.backdrop_url,
    }


@router.get("")
def list_movies(status: Optional[str] = None, db: Session = Depends(get_db)):
    stmt = select(Movie).order_by(Movie.id)
    if status:
        stmt = stmt.where(Movie.status == status)
    return [_movie_dict(m) for m in db.scalars(stmt).all()]


@router.get("/{movie_id}")
def get_movie(movie_id: int, db: Session = Depends(get_db)):
    m = db.get(Movie, movie_id)
    if not m:
        raise HTTPException(status_code=404, detail="Movie not found.")
    return _movie_dict(m)


@router.post("", status_code=201)
def create_movie(
    body: MovieIn,
    _admin: User = Depends(require_roles("ADMIN")),
    db: Session = Depends(get_db),
):
    slug = _slugify(body.title)
    if db.scalar(select(Movie).where(Movie.slug == slug)):
        slug = f"{slug}-{secrets.token_hex(2)}"
    m = Movie(
        title=body.title,
        slug=slug,
        synopsis=body.synopsis,
        duration_minutes=body.duration_minutes,
        language=body.language,
        format=body.format,
        genre=body.genre,
        certification=body.certification,
        release_date=body.release_date,
        status=body.status,
        poster_url=body.poster_url or "/posters/monsoon-meridian.svg",
        backdrop_url=body.backdrop_url or body.poster_url or "/posters/monsoon-meridian.svg",
    )
    db.add(m)
    db.commit()
    db.refresh(m)
    return _movie_dict(m)


@router.put("/{movie_id}")
def update_movie(
    movie_id: int,
    body: MovieIn,
    _admin: User = Depends(require_roles("ADMIN")),
    db: Session = Depends(get_db),
):
    m = db.get(Movie, movie_id)
    if not m:
        raise HTTPException(status_code=404, detail="Movie not found.")
    for field in (
        "title", "synopsis", "duration_minutes", "language", "format",
        "genre", "certification", "release_date", "status", "poster_url", "backdrop_url"
    ):
        val = getattr(body, field)
        if val is not None and (field not in ("poster_url", "backdrop_url") or val != ""):
            setattr(m, field, val)
    db.commit()
    db.refresh(m)
    return _movie_dict(m)


@router.post("/{movie_id}/poster")
def upload_poster(
    movie_id: int,
    file: UploadFile = File(...),
    _admin: User = Depends(require_roles("ADMIN")),
    db: Session = Depends(get_db),
):
    m = db.get(Movie, movie_id)
    if not m:
        raise HTTPException(status_code=404, detail="Movie not found.")
    ext = Path(file.filename or "poster.png").suffix.lower()
    if ext not in (".png", ".jpg", ".jpeg", ".webp", ".svg"):
        raise HTTPException(status_code=400, detail="Unsupported image format.")
    settings = get_settings()
    fname = f"movie_{movie_id}_{secrets.token_hex(4)}{ext}"
    out_path = Path(settings.UPLOAD_DIR) / fname
    out_path.write_bytes(file.file.read())
    url = f"/uploads/{fname}"
    m.poster_url = url
    m.backdrop_url = url
    db.add(MovieAsset(movie_id=m.id, asset_type="POSTER", url=url, label="Uploaded Poster"))
    db.commit()
    return {"poster_url": url}
