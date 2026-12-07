from datetime import datetime
from typing import Optional
from fastapi import APIRouter, Depends, Response
from sqlalchemy.orm import Session

from app.api.deps import require_roles
from app.core.database import get_db
from app.models.users import User
from app.services.analytics_service import export_analytics_csv, export_analytics_pdf, get_analytics_summary

router = APIRouter(prefix="/api/analytics", tags=["analytics"])


@router.get("/summary")
def analytics_summary(
    date_from: Optional[datetime] = None,
    date_to: Optional[datetime] = None,
    movie_id: Optional[int] = None,
    auditorium_id: Optional[int] = None,
    show_id: Optional[int] = None,
    category: Optional[str] = None,
    _staff: User = Depends(require_roles("ADMIN", "BOOKING_OPERATOR")),
    db: Session = Depends(get_db),
):
    return get_analytics_summary(
        db=db,
        date_from=date_from,
        date_to=date_to,
        movie_id=movie_id,
        auditorium_id=auditorium_id,
        show_id=show_id,
        category=category,
    )


@router.get("/export/csv")
def export_csv(
    movie_id: Optional[int] = None,
    auditorium_id: Optional[int] = None,
    show_id: Optional[int] = None,
    category: Optional[str] = None,
    _staff: User = Depends(require_roles("ADMIN", "BOOKING_OPERATOR")),
    db: Session = Depends(get_db),
):
    data = get_analytics_summary(db=db, movie_id=movie_id, auditorium_id=auditorium_id, show_id=show_id, category=category)
    csv_text = export_analytics_csv(data)
    return Response(
        content=csv_text,
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="kinovista-analytics.csv"'},
    )


@router.get("/export/pdf")
def export_pdf(
    movie_id: Optional[int] = None,
    auditorium_id: Optional[int] = None,
    show_id: Optional[int] = None,
    category: Optional[str] = None,
    _staff: User = Depends(require_roles("ADMIN", "BOOKING_OPERATOR")),
    db: Session = Depends(get_db),
):
    data = get_analytics_summary(db=db, movie_id=movie_id, auditorium_id=auditorium_id, show_id=show_id, category=category)
    pdf_bytes = export_analytics_pdf(data)
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": 'attachment; filename="kinovista-analytics.pdf"'},
    )
