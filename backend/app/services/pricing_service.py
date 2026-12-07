import json
from datetime import datetime, timezone
from typing import Any, Optional
from sqlalchemy import select, func
from sqlalchemy.orm import Session, joinedload

from app.core.config import get_settings
from app.models.booking import Show, ShowSeatInventory
from app.models.pricing import PricingHistory, PricingRule, Promotion


def compute_dynamic_price(
    base_price: float,
    category: str,
    show_start_time: datetime,
    occupancy_pct: float,
    rules: list[PricingRule],
    show_multiplier: float = 1.0,
    demand_pricing_enabled: bool = True,
    now: Optional[datetime] = None,
) -> tuple[float, list[dict[str, Any]]]:
    """
    Pure backend pricing engine. Applies active rules in priority order and returns
    (final_unit_price, applied_rules_breakdown).
    """
    now_dt = now or datetime.now(timezone.utc)
    if show_start_time.tzinfo is None:
        show_start_time = show_start_time.replace(tzinfo=timezone.utc)
    hours_until_show = max(0.0, (show_start_time - now_dt).total_seconds() / 3600.0)
    is_weekend = show_start_time.weekday() >= 4  # Fri/Sat/Sun

    price = base_price * show_multiplier
    applied: list[dict[str, Any]] = []
    if abs(show_multiplier - 1.0) > 1e-6:
        applied.append({
            "rule_name": "Show Base Multiplier",
            "rule_type": "SHOW_MULTIPLIER",
            "multiplier": show_multiplier,
            "flat_adjustment": 0.0,
        })

    for rule in sorted(rules, key=lambda r: (r.priority, r.id)):
        if not rule.is_active:
            continue
        if rule.section_category and rule.section_category != category:
            continue

        matches = False
        if rule.rule_type in ("SECTION_BASE", "SHOW_OVERRIDE", "SPECIAL_EVENT"):
            matches = True
        elif rule.rule_type == "WEEKEND" and is_weekend:
            matches = True
        elif rule.rule_type == "DEMAND_SURGE" and demand_pricing_enabled:
            threshold = rule.min_occupancy_pct if rule.min_occupancy_pct is not None else 50.0
            if occupancy_pct >= threshold:
                matches = True
        elif rule.rule_type == "TIME_TO_SHOW" and demand_pricing_enabled:
            max_h = rule.max_hours_before_show if rule.max_hours_before_show is not None else 4.0
            if hours_until_show <= max_h:
                matches = True

        if matches:
            price = price * rule.multiplier + rule.flat_adjustment
            applied.append({
                "rule_id": rule.id,
                "rule_name": rule.name,
                "rule_type": rule.rule_type,
                "multiplier": rule.multiplier,
                "flat_adjustment": rule.flat_adjustment,
            })

    final_price = round(max(50.0, price), 2)
    return final_price, applied


def refresh_show_dynamic_prices(
    db: Session,
    show: Show,
    changed_by_id: Optional[int] = None,
    reason: str = "Automated pricing recalculation",
) -> int:
    total_seats = db.scalar(
        select(func.count(ShowSeatInventory.id)).where(ShowSeatInventory.show_id == show.id)
    ) or 0
    occupied_seats = db.scalar(
        select(func.count(ShowSeatInventory.id)).where(
            ShowSeatInventory.show_id == show.id,
            ShowSeatInventory.status.in_(["BOOKED", "LOCKED"]),
        )
    ) or 0
    occupancy_pct = (occupied_seats / total_seats * 100.0) if total_seats > 0 else 0.0

    rules = db.scalars(
        select(PricingRule).where(
            PricingRule.is_active.is_(True),
            (PricingRule.show_id.is_(None) | (PricingRule.show_id == show.id)),
            (PricingRule.auditorium_id.is_(None) | (PricingRule.auditorium_id == show.auditorium_id)),
        )
    ).all()

    items = db.scalars(
        select(ShowSeatInventory).options(joinedload(ShowSeatInventory.seat)).where(ShowSeatInventory.show_id == show.id)
    ).all()

    updated = 0
    recorded_categories: set[str] = set()
    for inv in items:
        cat = inv.seat.category
        new_price, applied = compute_dynamic_price(
            base_price=inv.base_price,
            category=cat,
            show_start_time=show.start_time,
            occupancy_pct=occupancy_pct,
            rules=rules,
            show_multiplier=show.base_price_multiplier,
            demand_pricing_enabled=show.demand_pricing_enabled,
        )
        if abs(new_price - inv.dynamic_price) >= 0.01:
            old_price = inv.dynamic_price
            inv.dynamic_price = new_price
            updated += 1
            if cat not in recorded_categories:
                recorded_categories.add(cat)
                db.add(
                    PricingHistory(
                        show_id=show.id,
                        seat_category=cat,
                        old_price=old_price,
                        new_price=new_price,
                        applied_rules_json=json.dumps(applied),
                        reason=reason,
                        changed_by_id=changed_by_id,
                    )
                )
    db.flush()
    return updated


def calculate_checkout_totals(
    db: Session,
    unit_prices: list[float],
    promo_code: Optional[str] = None,
) -> dict[str, Any]:
    settings = get_settings()
    subtotal = round(sum(unit_prices), 2)
    discount_amount = 0.0
    applied_promo = None

    if promo_code:
        code_clean = promo_code.strip().upper()
        promo = db.scalar(
            select(Promotion).where(
                Promotion.code == code_clean,
                Promotion.is_active.is_(True),
            )
        )
        now = datetime.now(timezone.utc)
        if promo and (promo.valid_until is None or promo.valid_until.replace(tzinfo=timezone.utc) >= now):
            if promo.used_count < promo.usage_limit and subtotal >= promo.min_subtotal:
                if promo.discount_type == "PERCENT":
                    raw_disc = subtotal * (promo.discount_value / 100.0)
                else:
                    raw_disc = promo.discount_value
                discount_amount = round(min(raw_disc, promo.max_discount, subtotal), 2)
                applied_promo = promo.code

    discounted_subtotal = max(0.0, subtotal - discount_amount)
    convenience_fee = round(discounted_subtotal * settings.CONVENIENCE_FEE_RATE, 2)
    tax_amount = round((discounted_subtotal + convenience_fee) * settings.TAX_GST_RATE, 2)
    total_amount = round(discounted_subtotal + convenience_fee + tax_amount, 2)

    return {
        "subtotal": subtotal,
        "discount_amount": discount_amount,
        "convenience_fee": convenience_fee,
        "tax_amount": tax_amount,
        "total_amount": total_amount,
        "applied_promo": applied_promo,
    }
