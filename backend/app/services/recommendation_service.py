import math
from typing import Any, Optional


def score_seat_geometry(
    x: float,
    y: float,
    z: float,
    price: float,
    min_price: float,
    max_price: float,
    screen_width_m: float,
    screen_y_m: float,
    screen_z_m: float,
    weights: Optional[dict[str, float]] = None,
    budget_max: Optional[float] = None,
) -> dict[str, Any]:
    """
    Computes physically grounded viewing geometry metrics and an interpretable preference score (0-100).
    """
    w = {
        "center": 0.35,
        "distance": 0.30,
        "angle": 0.20,
        "price": 0.15,
    }
    if weights:
        w.update(weights)

    eye_y = y + 0.95
    dz = max(1.5, z - screen_z_m)
    dy = screen_y_m - eye_y
    distance_m = math.sqrt(x * x + dy * dy + dz * dz)

    # Horizontal off-axis angle (0 deg is dead center)
    horiz_angle_deg = math.degrees(math.atan2(abs(x), dz))
    # Vertical elevation angle (0-12 deg upward is ergonomic comfort zone)
    vert_angle_deg = math.degrees(math.atan2(abs(dy), dz))
    # Horizontal field of view subtended by screen
    fov_deg = math.degrees(2.0 * math.atan2(screen_width_m / 2.0, dz))

    # Ideal viewing distance ~ 1.35 * screen_width (approx 40 deg horizontal FOV)
    ideal_dist = screen_width_m * 1.35
    dist_penalty = abs(distance_m - ideal_dist) / max(ideal_dist, 1.0)
    distance_score = max(0.0, 100.0 * (1.0 - min(1.0, dist_penalty * 1.25)))

    center_score = max(0.0, 100.0 * (1.0 - min(1.0, horiz_angle_deg / 35.0)))
    angle_score = max(0.0, 100.0 * (1.0 - min(1.0, (horiz_angle_deg * 0.7 + max(0.0, vert_angle_deg - 6.0) * 1.1) / 30.0)))

    price_span = max(1.0, max_price - min_price)
    price_norm = (price - min_price) / price_span
    price_score = max(0.0, 100.0 * (1.0 - price_norm))

    if budget_max is not None and price > budget_max:
        # Penalize over-budget seats strongly for budget ranking while still keeping geometry intact
        budget_penalty = 28.0
    else:
        budget_penalty = 0.0

    total_w = max(0.01, w["center"] + w["distance"] + w["angle"] + w["price"])
    composite = (
        w["center"] * center_score
        + w["distance"] * distance_score
        + w["angle"] * angle_score
        + w["price"] * price_score
    ) / total_w - budget_penalty

    return {
        "score": round(max(0.0, min(100.0, composite)), 1),
        "distance_m": round(distance_m, 2),
        "horiz_angle_deg": round(horiz_angle_deg, 1),
        "vert_angle_deg": round(vert_angle_deg, 1),
        "screen_fov_deg": round(fov_deg, 1),
        "center_score": round(center_score, 1),
        "distance_score": round(distance_score, 1),
    }


def _explain_seat(seat: dict[str, Any], geom: dict[str, Any], focus: str) -> str:
    reasons = []
    if geom["horiz_angle_deg"] <= 8.0:
        reasons.append(f"near-zero lateral offset ({geom['horiz_angle_deg']}°)")
    else:
        reasons.append(f"{geom['horiz_angle_deg']}° viewing angle")
    reasons.append(f"{geom['distance_m']}m from screen ({geom['screen_fov_deg']}° FOV)")
    reasons.append(f"Row {seat['row_label']} ({seat['category'].replace('_', ' ').title()})")
    if focus == "budget":
        reasons.append(f"priced at ₹{seat['dynamic_price']:.0f}")
    return " · ".join(reasons)


def recommend_seats(
    seats_data: list[dict[str, Any]],
    screen_width_m: float,
    screen_y_m: float,
    screen_z_m: float,
    group_size: int = 2,
    budget_max: Optional[float] = None,
    preferred_category: Optional[str] = None,
    weights: Optional[dict[str, float]] = None,
) -> dict[str, Any]:
    """
    Produces Best Overall, Best Budget, Best Centre, and Best Group Adjacent seat recommendations
    strictly from AVAILABLE seats in the show inventory.
    """
    available = [s for s in seats_data if s["status"] == "AVAILABLE"]
    if not available:
        return {
            "available_count": 0,
            "best_overall": None,
            "best_budget": None,
            "best_centre": None,
            "best_group": None,
            "alternative_groups": [],
        }

    prices = [s["dynamic_price"] for s in available]
    min_p, max_p = min(prices), max(prices)

    scored: list[tuple[dict[str, Any], dict[str, Any]]] = []
    for s in available:
        if preferred_category and s["category"] != preferred_category:
            pass  # soft preference handled below or strict filter for category match
        geom = score_seat_geometry(
            x=s["x"],
            y=s["y"],
            z=s["z"],
            price=s["dynamic_price"],
            min_price=min_p,
            max_price=max_p,
            screen_width_m=screen_width_m,
            screen_y_m=screen_y_m,
            screen_z_m=screen_z_m,
            weights=weights,
            budget_max=budget_max,
        )
        scored.append((s, geom))

    pool = [item for item in scored if not preferred_category or item[0]["category"] == preferred_category]
    if not pool:
        pool = scored

    # Find contiguous group blocks within the same row AND same block (no aisle splits)
    by_row_block: dict[tuple[str, str], list[tuple[dict[str, Any], dict[str, Any]]]] = {}
    for s, g in pool:
        by_row_block.setdefault((s["row_label"], s["block_name"]), []).append((s, g))

    contiguous_groups: list[dict[str, Any]] = []
    for (row_label, block_name), items in by_row_block.items():
        items_sorted = sorted(items, key=lambda x: x[0]["seat_number"])
        # Build maximal contiguous runs of seat_number
        runs: list[list[tuple[dict[str, Any], dict[str, Any]]]] = []
        cur_run: list[tuple[dict[str, Any], dict[str, Any]]] = []
        for item in items_sorted:
            if not cur_run or item[0]["seat_number"] == cur_run[-1][0]["seat_number"] + 1:
                cur_run.append(item)
            else:
                runs.append(cur_run)
                cur_run = [item]
        if cur_run:
            runs.append(cur_run)

        for run in runs:
            if len(run) < group_size:
                continue
            for i in range(len(run) - group_size + 1):
                window = run[i : i + group_size]
                avg_score = sum(w[1]["score"] for w in window) / group_size
                avg_angle = sum(w[1]["horiz_angle_deg"] for w in window) / group_size
                total_price = sum(w[0]["dynamic_price"] for w in window)
                # Slight bonus for CENTER block over wings
                block_bonus = 6.0 if block_name == "CENTER" else 0.0
                # Avoid leaving orphan 1-seat gap when possible
                left_gap = i == 1
                right_gap = (len(run) - (i + group_size)) == 1
                orphan_penalty = (3.0 if left_gap else 0.0) + (3.0 if right_gap else 0.0)
                group_score = round(avg_score + block_bonus - orphan_penalty, 1)

                seat_objs = [w[0] for w in window]
                rep_geom = window[len(window) // 2][1]
                contiguous_groups.append({
                    "label": "Best Group Adjacent",
                    "seat_ids": [s["seat_id"] for s in seat_objs],
                    "seat_codes": [s["seat_code"] for s in seat_objs],
                    "row_label": row_label,
                    "block_name": block_name,
                    "category": seat_objs[0]["category"],
                    "total_price": round(total_price, 2),
                    "avg_score": group_score,
                    "avg_horiz_angle_deg": round(avg_angle, 1),
                    "avg_distance_m": rep_geom["distance_m"],
                    "explanation": (
                        f"{group_size} adjacent seats in Row {row_label} ({block_name.title()} block), "
                        f"mean {round(avg_angle, 1)}° angle, ₹{total_price:.0f} total"
                    ),
                })

    contiguous_groups.sort(key=lambda g: g["avg_score"], reverse=True)

    # Single-seat / N-seat top picks by strategy
    overall_sorted = sorted(pool, key=lambda x: x[1]["score"], reverse=True)
    centre_sorted = sorted(pool, key=lambda x: (x[1]["horiz_angle_deg"], -x[1]["distance_score"]))
    budget_candidates = [x for x in pool if budget_max is None or x[0]["dynamic_price"] <= budget_max]
    if not budget_candidates:
        budget_candidates = pool
    budget_sorted = sorted(budget_candidates, key=lambda x: (x[0]["dynamic_price"], -x[1]["score"]))

    def pick_group_or_top(sorted_list, label: str, focus: str) -> Optional[dict[str, Any]]:
        if not sorted_list:
            return None
        # Try to pick contiguous from contiguous_groups matching focus if group_size > 1
        if group_size > 1 and contiguous_groups:
            if focus == "budget":
                c_sorted = sorted(contiguous_groups, key=lambda g: (g["total_price"], -g["avg_score"]))
                chosen = dict(c_sorted[0])
                chosen["label"] = label
                chosen["explanation"] = f"Lowest-cost {group_size} adjacent seats: " + chosen["explanation"]
                return chosen
            if focus == "centre":
                c_sorted = sorted(contiguous_groups, key=lambda g: (g["avg_horiz_angle_deg"], -g["avg_score"]))
                chosen = dict(c_sorted[0])
                chosen["label"] = label
                chosen["explanation"] = f"Most centered {group_size} adjacent seats: " + chosen["explanation"]
                return chosen
            chosen = dict(contiguous_groups[0])
            chosen["label"] = label
            return chosen

        picks = sorted_list[: min(group_size, len(sorted_list))]
        seat_objs = [p[0] for p in picks]
        return {
            "label": label,
            "seat_ids": [s["seat_id"] for s in seat_objs],
            "seat_codes": [s["seat_code"] for s in seat_objs],
            "row_label": seat_objs[0]["row_label"],
            "block_name": seat_objs[0]["block_name"],
            "category": seat_objs[0]["category"],
            "total_price": round(sum(s["dynamic_price"] for s in seat_objs), 2),
            "avg_score": round(sum(p[1]["score"] for p in picks) / len(picks), 1),
            "avg_horiz_angle_deg": round(sum(p[1]["horiz_angle_deg"] for p in picks) / len(picks), 1),
            "avg_distance_m": round(sum(p[1]["distance_m"] for p in picks) / len(picks), 2),
            "explanation": _explain_seat(seat_objs[0], picks[0][1], focus),
        }

    best_group = contiguous_groups[0] if contiguous_groups else None
    alt_groups = contiguous_groups[1:4] if len(contiguous_groups) > 1 else []

    # If no contiguous group exists in same row, build split fallback recommendation
    if group_size > 1 and best_group is None:
        split_picks = overall_sorted[: min(group_size, len(overall_sorted))]
        seat_objs = [p[0] for p in split_picks]
        best_group = {
            "label": "Best Available Split Seats",
            "seat_ids": [s["seat_id"] for s in seat_objs],
            "seat_codes": [s["seat_code"] for s in seat_objs],
            "row_label": seat_objs[0]["row_label"],
            "block_name": seat_objs[0]["block_name"],
            "category": seat_objs[0]["category"],
            "total_price": round(sum(s["dynamic_price"] for s in seat_objs), 2),
            "avg_score": round(sum(p[1]["score"] for p in split_picks) / len(split_picks), 1),
            "avg_horiz_angle_deg": round(sum(p[1]["horiz_angle_deg"] for p in split_picks) / len(split_picks), 1),
            "avg_distance_m": round(sum(p[1]["distance_m"] for p in split_picks) / len(split_picks), 2),
            "explanation": f"No {group_size} adjacent seats in one row; highest-scoring available seats selected",
        }

    return {
        "available_count": len(available),
        "best_overall": pick_group_or_top(overall_sorted, "Best Overall View", "overall"),
        "best_budget": pick_group_or_top(budget_sorted, "Best Budget Seats", "budget"),
        "best_centre": pick_group_or_top(centre_sorted, "Best Centre Seats", "centre"),
        "best_group": best_group,
        "alternative_groups": alt_groups,
    }
