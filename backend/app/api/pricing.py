import json
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import require_roles
from app.core.database import get_db
from app.models.booking import Show
from app.models.pricing import PricingHistory, PricingRule, Promotion
from app.models.users import User
from app.schemas import PricingRuleIn
from app.services.pricing_service import refresh_show_dynamic_prices

router = APIRouter(prefix="/api/pricing", tags=["pricing"])


@router.get("/rules")
def list_pricing_rules(db: Session = Depends(get_db)):
    rules = db.scalars(select(PricingRule).order_by(PricingRule.priority, PricingRule.id)).all()
    return [
        {
            "id": r.id,
            "name": r.name,
            "rule_type": r.rule_type,
            "auditorium_id": r.auditorium_id,
            "show_id": r.show_id,
            "section_category": r.section_category,
            "multiplier": r.multiplier,
            "flat_adjustment": r.flat_adjustment,
            "min_occupancy_pct": r.min_occupancy_pct,
            "max_hours_before_show": r.max_hours_before_show,
            "is_active": r.is_active,
            "priority": r.priority,
        }
        for r in rules
    ]


@router.post("/rules", status_code=201)
def create_pricing_rule(
    body: PricingRuleIn,
    _admin: User = Depends(require_roles("ADMIN")),
    db: Session = Depends(get_db),
):
    rule = PricingRule(**body.model_dump())
    db.add(rule)
    db.commit()
    db.refresh(rule)
    return {"id": rule.id, "name": rule.name, "is_active": rule.is_active}


@router.patch("/rules/{rule_id}/toggle")
def toggle_pricing_rule(
    rule_id: int,
    admin: User = Depends(require_roles("ADMIN")),
    db: Session = Depends(get_db),
):
    rule = db.get(PricingRule, rule_id)
    if not rule:
        raise HTTPException(status_code=404, detail="Pricing rule not found.")
    rule.is_active = not rule.is_active
    db.flush()
    for show in db.scalars(select(Show).where(Show.status == "ON_SALE")).all():
        refresh_show_dynamic_prices(db, show, changed_by_id=admin.id, reason=f"Rule toggled: {rule.name}")
    db.commit()
    return {"id": rule.id, "is_active": rule.is_active}


@router.post("/shows/{show_id}/demand-toggle")
def toggle_show_demand_pricing(
    show_id: int,
    enabled: bool,
    admin: User = Depends(require_roles("ADMIN")),
    db: Session = Depends(get_db),
):
    show = db.get(Show, show_id)
    if not show:
        raise HTTPException(status_code=404, detail="Show not found.")
    show.demand_pricing_enabled = enabled
    updated = refresh_show_dynamic_prices(
        db, show, changed_by_id=admin.id, reason=f"Admin set demand_pricing_enabled={enabled}"
    )
    db.commit()
    return {"show_id": show.id, "demand_pricing_enabled": show.demand_pricing_enabled, "updated_seats": updated}


@router.get("/history")
def list_pricing_history(
    _admin: User = Depends(require_roles("ADMIN", "BOOKING_OPERATOR")),
    db: Session = Depends(get_db),
):
    hist = db.scalars(select(PricingHistory).order_by(PricingHistory.created_at.desc()).limit(100)).all()
    return [
        {
            "id": h.id,
            "show_id": h.show_id,
            "seat_category": h.seat_category,
            "old_price": h.old_price,
            "new_price": h.new_price,
            "applied_rules": json.loads(h.applied_rules_json or "[]"),
            "reason": h.reason,
            "created_at": h.created_at.isoformat(),
        }
        for h in hist
    ]


@router.get("/promotions")
def list_promotions(db: Session = Depends(get_db)):
    promos = db.scalars(select(Promotion).where(Promotion.is_active.is_(True))).all()
    return [
        {
            "id": p.id,
            "code": p.code,
            "description": p.description,
            "discount_type": p.discount_type,
            "discount_value": p.discount_value,
            "min_subtotal": p.min_subtotal,
            "max_discount": p.max_discount,
        }
        for p in promos
    ]
