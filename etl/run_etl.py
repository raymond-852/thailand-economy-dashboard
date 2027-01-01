"""
Thailand Economy & Business Prospects — Main ETL Pipeline.
Usage:
    python3 etl/run_etl.py --mode cloud   # Run in GitHub Actions (cloud-friendly APIs + preserve local drops)
    python3 etl/run_etl.py --mode local   # Run on local MacBook (cloud APIs + BOT API + local CSV drops)
"""

from __future__ import annotations

import argparse
import concurrent.futures
import json
import os
import re
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

ROOT_DIR = Path(__file__).resolve().parent.parent
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from etl.config import (
    BOT_API_SERIES,
    BOT_WAGE_EDUCATION_MAP,
    BOT_WAGE_INDUSTRY_MAP,
    BOT_WAGE_LCI_MAP,
    BOT_WAGE_OCCUPATION_MAP,
    CLOUD_SERIES,
    INDUSTRIES,
    INDUSTRY_WAGE_PAIRS,
    LOCAL_DROP_SERIES,
    OIE_SERIES,
)
from etl.fetchers import (
    fetch_bis_cross_fx_pair,
    fetch_bis_series,
    fetch_bot_api_series,
    fetch_dbnomics_series,
    fetch_imf_datamapper_series,
    fetch_mots_tourism_analytics,
    fetch_oie_series,
    fetch_thailand_population_pyramid,
    fetch_us_treasury_yields,
    fetch_worldbank_series,
    load_nso_lfs_education_wages,
    load_nso_lfs_industry_wages,
    load_nso_restaurant_analytics,
    fetch_yahoo_basket,
    fetch_yahoo_dual_rebased,
    fetch_yahoo_single,
    load_household_income_ses_csv,
    load_local_drop_series,
    load_vital_stats_csvs,
)

OUTPUT_DIR = ROOT_DIR / "public" / "data"
LOCAL_DROP_DIR = ROOT_DIR / "data" / "local_drop"
DASHBOARD_JSON = OUTPUT_DIR / "dashboard.json"
STATUS_JSON = OUTPUT_DIR / "etl_status.json"


def load_dotenv(env_path: Path) -> None:
    if not env_path.exists():
        return
    for line in env_path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        k = k.strip()
        v = v.strip().strip('"').strip("'")
        if k and k not in os.environ:
            os.environ[k] = v


def ensure_local_drop_templates() -> None:
    LOCAL_DROP_DIR.mkdir(parents=True, exist_ok=True)
    for spec in LOCAL_DROP_SERIES:
        fpath = LOCAL_DROP_DIR / spec["filename"]
        if not fpath.exists():
            template = (
                f"# {spec['title']} — {spec['source_name']}\n"
                f"# Portal: {spec['portal_url']}\n"
                f"# Format: YYYY-MM,value  (uncomment or append real observations below)\n"
                f"date,value\n"
            )
            fpath.write_text(template, encoding="utf-8")


def prev_year_period(period: str, frequency: str) -> str | None:
    if frequency == "monthly" and re.match(r"^\d{4}-\d{2}$", period):
        yr, mo = period.split("-")
        return f"{int(yr) - 1}-{mo}"
    if frequency == "quarterly" and re.match(r"^\d{4}-Q[1-4]$", period):
        yr, q = period.split("-")
        return f"{int(yr) - 1}-{q}"
    if frequency == "annual" and re.match(r"^\d{4}$", period):
        return str(int(period) - 1)
    return None


def period_to_approx_date(period: str) -> datetime | None:
    try:
        if re.match(r"^\d{4}-\d{2}$", period):
            yr, mo = map(int, period.split("-"))
            return datetime(yr, mo, 28, tzinfo=timezone.utc)
        if re.match(r"^\d{4}-Q([1-4])$", period):
            yr = int(period[:4])
            q = int(period[-1])
            return datetime(yr, q * 3, 28, tzinfo=timezone.utc)
        if re.match(r"^\d{4}$", period):
            return datetime(int(period), 12, 31, tzinfo=timezone.utc)
    except Exception:
        return None
    return None


def enrich_observations(
    raw_points: list[dict[str, Any]],
    scale: float,
    frequency: str,
    is_rate: bool = False,
) -> list[dict[str, Any]]:
    """Scale values and calculate YoY and period-over-period changes."""
    # Sort and deduplicate
    by_date: dict[str, float] = {}
    raw_by_date: dict[str, float] = {}
    for pt in raw_points:
        d = str(pt["date"]).strip()
        v = float(pt["value"]) * scale
        by_date[d] = round(v, 4)
        if pt.get("rawValue") is not None:
            raw_by_date[d] = round(float(pt["rawValue"]), 4)

    ordered_dates = sorted(by_date.keys())
    enriched: list[dict[str, Any]] = []
    for idx, d in enumerate(ordered_dates):
        val = by_date[d]
        prev_y_key = prev_year_period(d, frequency)
        yoy = None
        if prev_y_key and prev_y_key in by_date:
            base = by_date[prev_y_key]
            if is_rate:
                yoy = round(val - base, 2)
            elif abs(base) > 1e-9:
                yoy = round(((val - base) / abs(base)) * 100.0, 2)

        pop = None
        if idx > 0:
            prev_val = by_date[ordered_dates[idx - 1]]
            if is_rate:
                pop = round(val - prev_val, 2)
            elif abs(prev_val) > 1e-9:
                pop = round(((val - prev_val) / abs(prev_val)) * 100.0, 2)

        obs_row: dict[str, Any] = {
            "date": d,
            "value": round(val, 2),
            "yoy": yoy,
            "pop": pop,
        }
        if d in raw_by_date:
            obs_row["rawValue"] = round(raw_by_date[d], 3)
        enriched.append(obs_row)
    return enriched


def compute_freshness(latest_date: str | None, frequency: str) -> str:
    if not latest_date:
        return "missing"
    dt = period_to_approx_date(latest_date)
    if not dt:
        return "fresh"
    now = datetime.now(timezone.utc)
    age_days = (now - dt).days
    if age_days <= 0:
        return "fresh"
    if frequency == "monthly":
        return "fresh" if age_days <= 95 else ("aging" if age_days <= 210 else "stale")
    if frequency == "quarterly":
        return "fresh" if age_days <= 190 else ("aging" if age_days <= 370 else "stale")
    return "fresh" if age_days <= 450 else "aging"


def fetch_one_cloud_series(spec: dict[str, Any]) -> tuple[dict[str, Any], list[dict[str, Any]], dict[str, Any], str | None]:
    provider = spec["provider"]
    extra: dict[str, Any] = {}
    try:
        if provider == "bis":
            pts = fetch_bis_series(spec["source_code"])
        elif provider == "imf_datamapper":
            pts = fetch_imf_datamapper_series(
                spec["source_code"],
                country_code="THA",
                min_year=int(spec.get("min_year", 2015)),
            )
        elif provider == "dbnomics":
            pts = fetch_dbnomics_series(spec["source_code"], min_year=int(spec.get("min_year", 2015)))
        elif provider == "worldbank":
            pts = fetch_worldbank_series(spec["source_code"], min_year=int(spec.get("min_year", 2000)))
        elif provider == "yahoo_single":
            pts, extra = fetch_yahoo_single(spec["source_code"])
        elif provider == "yahoo_basket":
            pts, extra = fetch_yahoo_basket(spec["tickers"])
        elif provider == "yahoo_dual_rebased":
            pts, extra = fetch_yahoo_dual_rebased(
                primary_ticker=spec["primary_ticker"],
                secondary_ticker=spec["secondary_ticker"],
                primary_label=spec["primary_label"],
                secondary_label=spec["secondary_label"],
                secondary_id=spec["secondary_id"],
                secondary_color=spec.get("secondary_color", "#0ea5e9"),
            )
        elif provider == "us_treasury_yields":
            pts, extra = fetch_us_treasury_yields(start_year=int(spec.get("min_year", 2015)))
        elif provider == "bis_cross_fx_pair":
            pts, extra = fetch_bis_cross_fx_pair(
                base_bis_code=spec["base_bis_code"],
                pair1_bis_code=spec["pair1_bis_code"],
                pair2_bis_code=spec["pair2_bis_code"],
                pair1_label=spec["pair1_label"],
                pair2_label=spec["pair2_label"],
                pair2_id=spec["pair2_id"],
                secondary_color=spec.get("secondary_color", "#f59e0b"),
            )
        else:
            raise ValueError(f"Unknown provider: {provider}")
        return spec, pts, extra, None
    except Exception as exc:
        return spec, [], extra, str(exc)


def compute_industry_scorecard(
    industry: dict[str, Any],
    series_list: list[dict[str, Any]],
) -> dict[str, Any]:
    """
    Evaluate company business prospects for an industry based on weighted YoY% momentum
    and recent direction of its active indicators.
    """
    weighted_sum = 0.0
    total_weight = 0.0
    signals: list[tuple[float, str]] = []

    current_year = datetime.now(timezone.utc).year

    for s in series_list:
        obs = s.get("observations", [])
        if not obs:
            continue
        # For annual forecast series (like IMF WEO), pick the current/latest actual year <= current_year
        actual_obs = [o for o in obs if int(o["date"][:4]) <= current_year]
        latest = actual_obs[-1] if actual_obs else obs[-1]
        yoy = latest.get("yoy")
        val = latest.get("value")
        polarity = s.get("polarity", "neutral")
        weight = float(s.get("weight", 1.0))

        if polarity == "neutral":
            continue

        # If it's a growth rate series (e.g., GDP growth %), use value directly
        if s.get("is_rate") and s.get("unit") == "%" and "GDP Growth" in s.get("title", ""):
            metric = val
        elif yoy is not None:
            metric = yoy
        else:
            continue

        # Normalize directional signal: positive = favorable business prospect
        directional = metric if polarity == "higher_better" else -metric
        # Clamp extreme outliers so one noisy print doesn't dominate
        clamped = max(-25.0, min(25.0, directional))
        weighted_sum += clamped * weight
        total_weight += weight

        sign = "+" if metric >= 0 else ""
        unit_suffix = "pp" if s.get("is_rate") and "GDP Growth" not in s.get("title", "") else "%"
        signals.append((directional, f"{s['title']} ({sign}{metric:.1f}{unit_suffix} YoY)"))

    score = round(weighted_sum / total_weight, 2) if total_weight > 0 else 0.0

    if score >= 2.0:
        status = "Expanding"
    elif score <= -2.0:
        status = "Contracting"
    else:
        status = "Stable"

    # Build primary KPI (highest-weight series with observations)
    sorted_by_weight = sorted(
        [s for s in series_list if s.get("observations")],
        key=lambda x: (-float(x.get("weight", 0)), x["id"]),
    )
    primary = sorted_by_weight[0] if sorted_by_weight else None
    primary_kpi = None
    sparkline = []
    if primary:
        obs = primary["observations"]
        actual_obs = [o for o in obs if int(o["date"][:4]) <= current_year]
        latest = actual_obs[-1] if actual_obs else obs[-1]
        primary_kpi = {
            "seriesId": primary["id"],
            "label": primary["title"],
            "value": latest["value"],
            "unit": primary["unit"],
            "date": latest["date"],
            "yoy": latest.get("yoy"),
            "pop": latest.get("pop"),
            "isRate": bool(primary.get("is_rate", False)),
        }
        spark_pts = (actual_obs if actual_obs else obs)[-14:]
        sparkline = [{"date": p["date"], "value": p["value"]} for p in spark_pts]

    # Auto-generate concise plain-English business prospect summary
    signals.sort(key=lambda x: x[0], reverse=True)
    if signals:
        best = signals[0][1]
        worst = signals[-1][1]
        if status == "Expanding":
            takeaway = f"Positive corporate momentum led by {best}."
        elif status == "Contracting":
            takeaway = f"Business headwinds visible; dragged down by {worst}."
        else:
            if len(signals) > 1 and signals[0][0] > 0 and signals[-1][0] < 0:
                takeaway = f"Mixed outlook: strength in {best}, offset by softness in {worst}."
            else:
                takeaway = f"Steady operating conditions anchored by {best}."
    else:
        takeaway = "Monitoring latest official macro and corporate indicators."

    return {
        "industryId": industry["id"],
        "name": industry["name"],
        "shortName": industry["shortName"],
        "icon": industry["icon"],
        "accent": industry["accent"],
        "description": industry["description"],
        "status": status,
        "prospectScore": score,
        "seriesCount": len(series_list),
        "primaryKpi": primary_kpi,
        "sparkline": sparkline,
        "takeaway": takeaway,
    }


def load_previous_series_map() -> dict[str, dict[str, Any]]:
    if not DASHBOARD_JSON.exists():
        return {}
    try:
        prev = json.loads(DASHBOARD_JSON.read_text(encoding="utf-8"))
        return {s["id"]: s for s in prev.get("series", [])}
    except Exception:
        return {}


def main() -> int:
    parser = argparse.ArgumentParser(description="Run Thailand Economy ETL pipeline")
    parser.add_argument("--mode", choices=["cloud", "local"], default="local")
    args = parser.parse_args()

    load_dotenv(ROOT_DIR / ".env")
    ensure_local_drop_templates()
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

    previous_map = load_previous_series_map()
    now_iso = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    bot_api_key = os.environ.get("BOT_API_KEY", "").strip()

    all_series_output: list[dict[str, Any]] = []
    failed_sources: list[dict[str, Any]] = []
    local_action_items: list[dict[str, Any]] = []
    new_data_updates: list[str] = []

    print(f"[ETL] Starting Thailand Economy ETL (mode={args.mode}, bot_api={'ON' if bot_api_key else 'OFF'})")

    # 1. Fetch Cloud-Friendly Series concurrently
    # When BOT_API_KEY is active, skip legacy DBnomics IMF/IFS, IMF/CPI, and IMF/BOP mirror series
    # (which stalled in mid-2025 on DBnomics) because live 2026 BOT Open API series supersede them.
    active_cloud_specs = [
        spec
        for spec in CLOUD_SERIES
        if not (
            bot_api_key
            and (
                spec.get("id") == "macro_set_index_m"
                or (
                    spec.get("provider") == "dbnomics"
                    and not str(spec.get("source_code", "")).startswith("IMF/WEO")
                    and not bool(spec.get("structural_annual", False))
                )
            )
        )
    ]

    fetched_cloud: dict[str, dict[str, Any]] = {}
    with concurrent.futures.ThreadPoolExecutor(max_workers=8) as executor:
        results = list(executor.map(fetch_one_cloud_series, active_cloud_specs))

    for spec, raw_pts, extra, err in results:
        sid = spec["id"]
        if err or not raw_pts:
            print(f"  [WARN] {sid}: {err or 'empty response'}")
            failed_sources.append(
                {
                    "id": sid,
                    "title": spec["title"],
                    "industry": spec["industry"],
                    "provider": spec["provider"],
                    "error": err or "No observations returned",
                }
            )
            if sid in previous_map:
                # Preserve last good dataset
                preserved = dict(previous_map[sid])
                preserved["lastError"] = err or "Empty response on last run"
                fetched_cloud[sid] = preserved
            continue

        # Merge with previous history if an upstream API returned a truncated/partial stub
        # AND never allow a lagging fallback mirror to roll back a fresher latestDate
        scale_val = float(spec.get("scale", 1.0))
        prev_obs = previous_map[sid]["observations"] if (sid in previous_map and previous_map[sid].get("observations")) else []
        prev_latest = prev_obs[-1]["date"] if prev_obs else None
        raw_latest = str(raw_pts[-1]["date"]).strip() if raw_pts else None

        if prev_latest and raw_latest and raw_latest < prev_latest:
            print(
                f"  [KEEP] {sid:26s} | fetched latest={raw_latest} < existing {prev_latest} "
                f"(prevented rollback from stale fallback)"
            )
            preserved = dict(previous_map[sid])
            fetched_cloud[sid] = preserved
            continue

        if prev_obs and len(raw_pts) < len(prev_obs) * 0.6:
            merged_map = {o["date"]: o["value"] / scale_val for o in prev_obs}
            for pt in raw_pts:
                merged_map[str(pt["date"]).strip()] = float(pt["value"])
            raw_pts = [{"date": k, "value": merged_map[k]} for k in sorted(merged_map.keys())]

        enriched = enrich_observations(
            raw_pts,
            scale=scale_val,
            frequency=spec["frequency"],
            is_rate=bool(spec.get("is_rate", False)),
        )
        latest = enriched[-1] if enriched else None
        if latest and (prev_latest is None or latest["date"] > prev_latest):
            new_data_updates.append(f"{spec['title']} -> {latest['date']}")

        item = {
            "id": sid,
            "industry": spec["industry"],
            "title": spec["title"],
            "subtitle": spec["subtitle"],
            "unit": spec["unit"],
            "frequency": spec["frequency"],
            "sourceName": spec["source_name"],
            "origin": "Cloud API",
            "polarity": spec.get("polarity", "neutral"),
            "weight": spec.get("weight", 1.0),
            "chartType": spec.get("chart_type", "line"),
            "isRate": bool(spec.get("is_rate", False)),
            "latestDate": latest["date"] if latest else None,
            "latestValue": latest["value"] if latest else None,
            "latestYoy": latest["yoy"] if latest else None,
            "latestPop": latest["pop"] if latest else None,
            "freshness": (
                "structural"
                if spec.get("structural_annual")
                else compute_freshness(latest["date"] if latest else None, spec["frequency"])
            ),
            "updatedAt": now_iso,
            "constituents": extra.get("constituents", []),
            "observations": enriched,
        }
        if extra.get("primaryLabel"):
            item["primaryLabel"] = extra["primaryLabel"]
        if extra.get("overlaySeries"):
            enriched_overlays = []
            for ov in extra["overlaySeries"]:
                ov_pts = ov.get("rawPoints", [])
                if ov_pts:
                    ov_enriched = enrich_observations(
                        ov_pts,
                        scale=1.0,
                        frequency=spec["frequency"],
                        is_rate=bool(ov.get("isRate", False)),
                    )
                    enriched_overlays.append(
                        {
                            "id": ov["id"],
                            "name": ov["name"],
                            "color": ov["color"],
                            "unit": ov["unit"],
                            "isRate": bool(ov.get("isRate", False)),
                            "observations": ov_enriched,
                        }
                    )
            if enriched_overlays:
                item["overlaySeries"] = enriched_overlays
        fetched_cloud[sid] = item
        print(f"  [OK]   {sid:28s} | {len(enriched):3d} pts | latest={item['latestDate']} ({item['latestValue']})")

    # 2. Derive Monthly Merchandise Trade Balance (Exports - Imports)
    if "mfg_exports_m" in fetched_cloud and "mfg_imports_m" in fetched_cloud:
        exp_map = {o["date"]: o["value"] for o in fetched_cloud["mfg_exports_m"]["observations"]}
        imp_map = {o["date"]: o["value"] for o in fetched_cloud["mfg_imports_m"]["observations"]}
        common_dates = sorted(set(exp_map.keys()) & set(imp_map.keys()))
        tb_raw = [{"date": d, "value": exp_map[d] - imp_map[d]} for d in common_dates]
        tb_enriched = enrich_observations(tb_raw, scale=1.0, frequency="monthly", is_rate=False)
        latest = tb_enriched[-1] if tb_enriched else None
        fetched_cloud["mfg_trade_balance_m"] = {
            "id": "mfg_trade_balance_m",
            "industry": "manufacturing",
            "title": "Merchandise Trade Balance (Exports - Imports)",
            "subtitle": "Monthly net merchandise trade surplus / deficit",
            "unit": "USD Mn",
            "frequency": "monthly",
            "sourceName": "Derived from IMF IFS / Customs Thailand",
            "origin": "Cloud API",
            "polarity": "higher_better",
            "weight": 1.0,
            "chartType": "bar",
            "isRate": False,
            "latestDate": latest["date"] if latest else None,
            "latestValue": latest["value"] if latest else None,
            "latestYoy": latest["yoy"] if latest else None,
            "latestPop": latest["pop"] if latest else None,
            "freshness": compute_freshness(latest["date"] if latest else None, "monthly"),
            "updatedAt": now_iso,
            "constituents": [],
            "observations": tb_enriched,
        }
        print(f"  [OK]   {'mfg_trade_balance_m':28s} | {len(tb_enriched):3d} pts | latest={latest['date'] if latest else None}")

    all_series_output.extend(fetched_cloud.values())

    # 3. Official Bank of Thailand (BOT) Open API Series (auto-enabled when BOT_API_KEY is configured)
    bot_fetched_ids: set[str] = set()
    bot_series_output: list[dict[str, Any]] = []
    if bot_api_key:
        print(f"[ETL] BOT_API_KEY detected — fetching {len(BOT_API_SERIES)} Bank of Thailand Open API series...")

        def _fetch_bot_one(spec: dict[str, Any]) -> tuple[dict[str, Any], list[dict[str, Any]], str | None]:
            try:
                return spec, fetch_bot_api_series(spec, bot_api_key), None
            except Exception as exc:
                return spec, [], str(exc)

        with concurrent.futures.ThreadPoolExecutor(max_workers=6) as bot_exec:
            bot_results = list(bot_exec.map(_fetch_bot_one, BOT_API_SERIES))

        for spec, pts, err in bot_results:
            if err or not pts:
                print(f"  [WARN] {spec['id']}: {err or 'No observations returned from BOT API'}")
                failed_sources.append(
                    {
                        "id": spec["id"],
                        "title": spec["title"],
                        "industry": spec["industry"],
                        "provider": "bot_api",
                        "error": err or "No observations returned from BOT API",
                    }
                )
                continue

            is_rate = bool(spec.get("is_rate", False))
            scale = float(spec.get("scale", 1.0))
            enriched = enrich_observations(
                pts, scale=scale, frequency=spec["frequency"], is_rate=is_rate
            )
            latest = enriched[-1]
            prev_latest = (
                previous_map[spec["id"]]["observations"][-1]["date"]
                if spec["id"] in previous_map and previous_map[spec["id"]].get("observations")
                else None
            )
            if latest["date"] != prev_latest:
                new_data_updates.append(f"{spec['title']} -> {latest['date']}")
            bot_series_output.append(
                {
                    "id": spec["id"],
                    "industry": spec["industry"],
                    "title": spec["title"],
                    "subtitle": spec["subtitle"],
                    "unit": spec["unit"],
                    "frequency": spec["frequency"],
                    "sourceName": spec["source_name"],
                    "origin": "BOT Open API",
                    "polarity": spec.get("polarity", "neutral"),
                    "weight": spec.get("weight", 1.5),
                    "chartType": spec.get("chart_type", "line"),
                    "isRate": is_rate,
                    "latestDate": latest["date"],
                    "latestValue": latest["value"],
                    "latestYoy": latest["yoy"],
                    "latestPop": latest["pop"],
                    "freshness": compute_freshness(latest["date"], spec["frequency"]),
                    "updatedAt": now_iso,
                    "constituents": [],
                    "hidden": bool(spec.get("hidden", False)),
                    "observations": enriched,
                }
            )
            bot_fetched_ids.add(spec["id"])
            print(f"  [BOT]  {spec['id']:28s} | {len(enriched):3d} pts | latest={latest['date']} ({latest['value']})")

    # Put official BOT Open API series first so they appear prominently at the top of each Industry tab
    # Also derive Credit Card Delinquency Rate (%) when both credit card overdue & outstanding are present
    bot_by_id = {s["id"]: s for s in bot_series_output}
    if "bot_credit_card_overdue_m" in bot_by_id and "bot_credit_card_out_m" in bot_by_id:
        over_map = {o["date"]: o["value"] for o in bot_by_id["bot_credit_card_overdue_m"]["observations"]}
        out_map = {o["date"]: o["value"] for o in bot_by_id["bot_credit_card_out_m"]["observations"]}
        common_dates = sorted(d for d in (set(over_map.keys()) & set(out_map.keys())) if out_map[d] > 0)
        if common_dates:
            rate_raw = [{"date": d, "value": (over_map[d] / out_map[d]) * 100.0} for d in common_dates]
            rate_enriched = enrich_observations(rate_raw, scale=1.0, frequency="monthly", is_rate=True)
            latest = rate_enriched[-1]
            bot_series_output.append(
                {
                    "id": "bot_credit_card_delinq_rate_m",
                    "industry": "personal_debt",
                    "title": "Credit Card Delinquency Rate (>3 Months Overdue)",
                    "subtitle": "Derived share of commercial bank credit card loans overdue > 90 days (lower = healthier)",
                    "unit": "%",
                    "frequency": "monthly",
                    "sourceName": "Derived from Bank of Thailand Open API",
                    "origin": "BOT Open API",
                    "polarity": "lower_better",
                    "weight": 1.7,
                    "chartType": "line",
                    "isRate": True,
                    "latestDate": latest["date"],
                    "latestValue": latest["value"],
                    "latestYoy": latest["yoy"],
                    "latestPop": latest["pop"],
                    "freshness": compute_freshness(latest["date"], "monthly"),
                    "updatedAt": now_iso,
                    "constituents": [],
                    "observations": rate_enriched,
                }
            )
            print(f"  [BOT]  {'bot_credit_card_delinq_rate_m':28s} | {len(rate_enriched):3d} pts | latest={latest['date']} ({latest['value']}%)")

    # Derive 3 high-signal Population & Labor ratios from monthly BOT NSO Labour Force Survey
    def _derive_ratio(
        new_id: str,
        num_id: str,
        den_id: str,
        title: str,
        subtitle: str,
        polarity: str,
        weight: float,
        chart_type: str,
    ) -> None:
        if num_id not in bot_by_id or den_id not in bot_by_id:
            return
        num_map = {o["date"]: o["value"] for o in bot_by_id[num_id]["observations"]}
        den_map = {o["date"]: o["value"] for o in bot_by_id[den_id]["observations"]}
        common = sorted(d for d in (set(num_map.keys()) & set(den_map.keys())) if den_map[d] > 0)
        if not common:
            return
        raw_pts = [{"date": d, "value": (num_map[d] / den_map[d]) * 100.0} for d in common]
        enr = enrich_observations(raw_pts, scale=1.0, frequency="monthly", is_rate=True)
        lat = enr[-1]
        bot_series_output.append(
            {
                "id": new_id,
                "industry": "population_labor",
                "title": title,
                "subtitle": subtitle,
                "unit": "%",
                "frequency": "monthly",
                "sourceName": "Derived from Bank of Thailand / NSO",
                "origin": "BOT Open API",
                "polarity": polarity,
                "weight": weight,
                "chartType": chart_type,
                "isRate": True,
                "latestDate": lat["date"],
                "latestValue": lat["value"],
                "latestYoy": lat["yoy"],
                "latestPop": lat["pop"],
                "freshness": compute_freshness(lat["date"], "monthly"),
                "updatedAt": now_iso,
                "constituents": [],
                "hidden": False,
                "observations": enr,
            }
        )
        print(f"  [BOT]  {new_id:28s} | {len(enr):3d} pts | latest={lat['date']} ({lat['value']}%)")

    _derive_ratio(
        "bot_lfpr_m",
        "bot_labor_force_m",
        "bot_pop_15plus_m",
        "Labour Force Participation Rate",
        "Share of population aged 15+ actively working or seeking work (higher = stronger supply)",
        "higher_better",
        1.7,
        "area",
    )
    _derive_ratio(
        "bot_aging_share_m",
        "_bot_aging_inactive_m",
        "bot_pop_15plus_m",
        "Aging / Out-of-Workforce Share",
        "Share of Pop 15+ outside labor force due to old age/incapacity (monthly aging-society pressure)",
        "lower_better",
        1.5,
        "line",
    )
    _derive_ratio(
        "bot_non_agri_share_m",
        "_bot_non_agri_emp_m",
        "bot_employment_m",
        "Non-Agriculture Employment Share",
        "Share of Thai workforce in corporate, industrial & service sectors vs. farming",
        "higher_better",
        1.3,
        "line",
    )

    visible_bot_series = [
        {k: v for k, v in s.items() if k != "hidden"}
        for s in bot_series_output
        if not s.get("hidden")
    ]

    # 3b. Official Office of Industrial Economics (OIE Thailand — www.oie.go.th)
    # Preserves previously fetched OIE series if non-Thai cloud runner is geo-blocked,
    # and flags local refresh via GitHub Issue when stale/blocked.
    oie_series_output: list[dict[str, Any]] = []
    oie_fetched_ids: set[str] = set()
    print(f"[ETL] Fetching {len(OIE_SERIES)} Official OIE Thailand industrial series...")
    for spec in OIE_SERIES:
        sid = spec["id"]
        try:
            pts = fetch_oie_series(spec["workbook"], spec["row_prefix"])
            if not pts:
                raise RuntimeError(f"Row prefix '{spec['row_prefix']}' not found in {spec['workbook']}")
            is_rate = bool(spec.get("is_rate", False))
            enriched = enrich_observations(pts, scale=1.0, frequency=spec["frequency"], is_rate=is_rate)
            latest = enriched[-1]
            prev_latest = (
                previous_map[sid]["observations"][-1]["date"]
                if sid in previous_map and previous_map[sid].get("observations")
                else None
            )
            if latest["date"] != prev_latest:
                new_data_updates.append(f"{spec['title']} -> {latest['date']}")
            oie_series_output.append(
                {
                    "id": sid,
                    "industry": spec["industry"],
                    "title": spec["title"],
                    "subtitle": spec["subtitle"],
                    "unit": spec["unit"],
                    "frequency": spec["frequency"],
                    "sourceName": spec["source_name"],
                    "origin": "Local ETL" if args.mode == "local" else "Cloud API",
                    "polarity": spec.get("polarity", "neutral"),
                    "weight": spec.get("weight", 1.5),
                    "chartType": spec.get("chart_type", "line"),
                    "isRate": is_rate,
                    "latestDate": latest["date"],
                    "latestValue": latest["value"],
                    "latestYoy": latest["yoy"],
                    "latestPop": latest["pop"],
                    "freshness": compute_freshness(latest["date"], spec["frequency"]),
                    "updatedAt": now_iso,
                    "constituents": [],
                    "observations": enriched,
                }
            )
            oie_fetched_ids.add(sid)
            print(f"  [OIE]  {sid:28s} | {len(enriched):3d} pts | latest={latest['date']} ({latest['value']})")
        except Exception as exc:
            print(f"  [WARN] {sid}: {exc}")
            failed_sources.append(
                {
                    "id": sid,
                    "title": spec["title"],
                    "industry": spec["industry"],
                    "provider": "oie_thailand",
                    "error": str(exc),
                }
            )
            if sid in previous_map:
                preserved = dict(previous_map[sid])
                preserved["lastError"] = str(exc)
                oie_series_output.append(preserved)
                oie_fetched_ids.add(sid)

    all_series_output = oie_series_output + visible_bot_series + all_series_output

    # 4. Local MacBook ETL / Bot-Blocked Thai Ministry CSV Drops
    # Map BOT/OIE equivalents so we don't duplicate or nag when live official APIs already supplied them
    bot_equivalent = {
        "local_bsi_m": "bot_bsi_m",
        "local_tourist_arrivals_m": "bot_tourist_arrivals_m",
        "local_restaurant_receipts_m": "bot_restaurant_sales_m",
        "local_mpi_m": "oie_mpi_sa_m",
    }
    bot_fetched_ids = bot_fetched_ids | oie_fetched_ids
    for spec in LOCAL_DROP_SERIES:
        if bot_equivalent.get(spec["id"]) in bot_fetched_ids:
            continue

        pts = load_local_drop_series(spec, LOCAL_DROP_DIR)
        if pts:
            enriched = enrich_observations(pts, scale=1.0, frequency=spec["frequency"])
            latest = enriched[-1]
            dt = period_to_approx_date(latest["date"])
            age_days = (datetime.now(timezone.utc) - dt).days if dt else 0
            all_series_output.append(
                {
                    "id": spec["id"],
                    "industry": spec["industry"],
                    "title": spec["title"],
                    "subtitle": spec["subtitle"],
                    "unit": spec["unit"],
                    "frequency": spec["frequency"],
                    "sourceName": spec["source_name"],
                    "origin": "Local ETL",
                    "polarity": spec.get("polarity", "neutral"),
                    "weight": spec.get("weight", 1.5),
                    "chartType": spec.get("chart_type", "bar"),
                    "isRate": False,
                    "latestDate": latest["date"],
                    "latestValue": latest["value"],
                    "latestYoy": latest["yoy"],
                    "latestPop": latest["pop"],
                    "freshness": compute_freshness(latest["date"], spec["frequency"]),
                    "updatedAt": now_iso,
                    "constituents": [],
                    "hidden": bool(spec.get("hidden", False)),
                    "observations": enriched,
                }
            )
            print(f"  [LOCAL]{spec['id']:28s} | {len(enriched):3d} pts | latest={latest['date']}")
            if age_days > spec.get("stale_days", 45):
                local_action_items.append(
                    {
                        "id": spec["id"],
                        "title": spec["title"],
                        "industry": spec["industry"],
                        "filename": f"data/local_drop/{spec['filename']}",
                        "portalUrl": spec["portal_url"],
                        "reason": f"Latest observation ({latest['date']}) is {age_days} days old — new monthly release may be available.",
                    }
                )
        else:
            # Record as optional local-drop reminder (especially when monthly release window arrives)
            local_action_items.append(
                {
                    "id": spec["id"],
                    "title": spec["title"],
                    "industry": spec["industry"],
                    "filename": f"data/local_drop/{spec['filename']}",
                    "portalUrl": spec["portal_url"],
                    "reason": "Bot-protected Thai agency series not yet populated locally (add BOT_API_KEY or drop CSV & run ./scripts/run_local_etl.sh).",
                }
            )

    # 5. Fetch Thailand Population Pyramid (Sex x 17 Five-Year Age Brackets, 2000..latest)
    prev_pyramid = None
    if DASHBOARD_JSON.exists():
        try:
            prev_pyramid = json.loads(DASHBOARD_JSON.read_text(encoding="utf-8")).get("populationPyramid")
        except Exception:
            prev_pyramid = None

    print("[ETL] Fetching Thailand Population Pyramid (Sex x Age, World Bank Direct API)...")
    pyramid_data = fetch_thailand_population_pyramid() or prev_pyramid
    if pyramid_data:
        print(f"  [OK]   population_pyramid           | years={pyramid_data['years']}")
    else:
        print("  [WARN] population_pyramid unavailable")

    vital_stats_data = load_vital_stats_csvs(LOCAL_DROP_DIR)
    if vital_stats_data:
        print(
            f"  [LOCAL]vital_stats                  | births/deaths={len(vital_stats_data['birthsDeaths'])} yrs "
            f"(latest={vital_stats_data['birthsDeathsLatestYear']}), marriages={len(vital_stats_data['marriagesDivorces'])} yrs "
            f"(latest={vital_stats_data['marriagesLatestYear']})"
        )

    # 5b. Official Wages, Salaries & Household Income (BOT Open API + NSO Household SES CSV)
    prev_wage_analytics = None
    if DASHBOARD_JSON.exists():
        try:
            prev_wage_analytics = json.loads(DASHBOARD_JSON.read_text(encoding="utf-8")).get("wageAnalytics")
        except Exception:
            prev_wage_analytics = None

    household_ses_data = load_household_income_ses_csv(LOCAL_DROP_DIR)
    wage_series_output: list[dict[str, Any]] = []
    wage_analytics_data: dict[str, Any] | None = prev_wage_analytics

    def _build_wage_card(
        sid: str,
        industry: str,
        title: str,
        subtitle: str,
        unit: str,
        frequency: str,
        source_name: str,
        origin: str,
        polarity: str,
        weight: float,
        chart_type: str,
        primary_pts: list[dict[str, Any]],
        primary_label: str | None = None,
        overlay_spec: dict[str, Any] | None = None,
        structural_annual: bool = False,
        biennial_yoy: bool = False,
    ) -> dict[str, Any] | None:
        if not primary_pts:
            if sid in previous_map:
                return dict(previous_map[sid])
            return None
        enriched = enrich_observations(primary_pts, scale=1.0, frequency=frequency, is_rate=False)
        if biennial_yoy:
            for idx in range(1, len(enriched)):
                if enriched[idx]["yoy"] is None and enriched[idx]["pop"] is not None:
                    enriched[idx]["yoy"] = enriched[idx]["pop"]
        latest = enriched[-1]
        card: dict[str, Any] = {
            "id": sid,
            "industry": industry,
            "title": title,
            "subtitle": subtitle,
            "unit": unit,
            "frequency": frequency,
            "sourceName": source_name,
            "origin": origin,
            "polarity": polarity,
            "weight": weight,
            "chartType": chart_type,
            "isRate": False,
            "latestDate": latest["date"],
            "latestValue": latest["value"],
            "latestYoy": latest["yoy"],
            "latestPop": latest["pop"],
            "freshness": "structural" if structural_annual else compute_freshness(latest["date"], frequency),
            "updatedAt": now_iso,
            "constituents": [],
            "observations": enriched,
        }
        if primary_label:
            card["primaryLabel"] = primary_label
        if overlay_spec and overlay_spec.get("pts"):
            ov_enr = enrich_observations(overlay_spec["pts"], scale=1.0, frequency=frequency, is_rate=False)
            card["overlaySeries"] = [
                {
                    "id": overlay_spec["id"],
                    "name": overlay_spec["name"],
                    "color": overlay_spec["color"],
                    "unit": unit,
                    "isRate": False,
                    "observations": ov_enr,
                }
            ]
        return card

    if bot_api_key:
        # Collect unique BOT wage series codes to fetch concurrently
        wage_codes: list[str] = []
        for item in BOT_WAGE_LCI_MAP:
            wage_codes.append(item["code"])
        for item in BOT_WAGE_INDUSTRY_MAP:
            wage_codes.append(item["all_code"])
            wage_codes.append(item["private_code"])
        for item in BOT_WAGE_OCCUPATION_MAP:
            wage_codes.append(item["code"])
        for item in BOT_WAGE_EDUCATION_MAP:
            wage_codes.append(item["code"])
        wage_codes = sorted(set(wage_codes))
        print(f"[ETL] Fetching {len(wage_codes)} Bank of Thailand Open API wage & labour-cost series...")

        def _fetch_wage_code(code: str) -> tuple[str, list[dict[str, Any]]]:
            try:
                pts = fetch_bot_api_series({"series_code": code, "frequency": "quarterly"}, bot_api_key)
                # Filter out 0.0 placeholders from BOT on unpublished cells
                clean = [p for p in pts if p.get("value") is not None and float(p["value"]) > 0]
                return code, clean
            except Exception:
                return code, []

        wage_raw: dict[str, list[dict[str, Any]]] = {}
        with concurrent.futures.ThreadPoolExecutor(max_workers=8) as wage_exec:
            for code, pts in wage_exec.map(_fetch_wage_code, wage_codes):
                if pts:
                    wage_raw[code] = pts

        lci_by_key = {m["key"]: wage_raw.get(m["code"], []) for m in BOT_WAGE_LCI_MAP}
        ind_all_by_key = {m["key"]: wage_raw.get(m["all_code"], []) for m in BOT_WAGE_INDUSTRY_MAP}
        ind_priv_by_key = {m["key"]: wage_raw.get(m["private_code"], []) for m in BOT_WAGE_INDUSTRY_MAP}
        occ_by_key = {m["key"]: wage_raw.get(m["code"], []) for m in BOT_WAGE_OCCUPATION_MAP}
        edu_by_key = {m["key"]: wage_raw.get(m["code"], []) for m in BOT_WAGE_EDUCATION_MAP}

        # Splice official NSO Thailand LFS 2025-Q1+ Whole Kingdom wages (data/local_drop/nso_lfs_wage_industry.csv)
        # onto BOT's 2015-Q1..2024-Q4 history without altering historical BOT prints or interpolating missing quarters.
        nso_ind_extra = load_nso_lfs_industry_wages(LOCAL_DROP_DIR)
        if nso_ind_extra:
            spliced_keys = 0
            for key, extra_pts in nso_ind_extra.items():
                existing = ind_all_by_key.get(key, [])
                if not existing:
                    continue
                max_bot_date = existing[-1]["date"]
                merged = {p["date"]: float(p["value"]) for p in existing}
                added = 0
                for pt in extra_pts:
                    if pt["date"] > max_bot_date:
                        merged[pt["date"]] = float(pt["value"])
                        added += 1
                if added:
                    ind_all_by_key[key] = [{"date": d, "value": merged[d]} for d in sorted(merged.keys())]
                    spliced_keys += 1
            if spliced_keys:
                print(f"  [NSO]  Spliced official 2025-2026 NSO LFS wages across {spliced_keys} industry series (local_drop).")

        # 5b-1. Core Card 1: Real vs. Nominal Labour Cost Index (All Industries, 2019-Q1 = 100)
        total_lci_pts = lci_by_key.get("total", [])
        cpi_series = fetched_cloud.get("macro_cpi_m") or previous_map.get("macro_cpi_m")
        if total_lci_pts and cpi_series and cpi_series.get("observations"):
            # Compute quarterly average Headline CPI from official monthly CPI
            cpi_q_buckets: dict[str, list[float]] = {}
            for o in cpi_series["observations"]:
                d = o["date"]
                if len(d) >= 7 and d[4] == "-":
                    yr = d[:4]
                    mo = int(d[5:7])
                    q = (mo - 1) // 3 + 1
                    cpi_q_buckets.setdefault(f"{yr}-Q{q}", []).append(float(o["value"]))
            cpi_q_map = {q: sum(vs) / len(vs) for q, vs in cpi_q_buckets.items() if vs}

            nom_map = {p["date"]: float(p["value"]) for p in total_lci_pts}
            common_q = sorted(set(nom_map.keys()) & set(cpi_q_map.keys()))
            base_q = "2019-Q1" if "2019-Q1" in common_q else (common_q[0] if common_q else None)
            if base_q and nom_map[base_q] > 0 and cpi_q_map[base_q] > 0:
                base_nom = nom_map[base_q]
                base_real_ratio = nom_map[base_q] / cpi_q_map[base_q]
                real_lci_pts = [
                    {"date": q, "value": round(((nom_map[q] / cpi_q_map[q]) / base_real_ratio) * 100.0, 2)}
                    for q in common_q
                ]
                nom_lci_rebased = [
                    {"date": q, "value": round((nom_map[q] / base_nom) * 100.0, 2)}
                    for q in common_q
                ]
                c1 = _build_wage_card(
                    sid="wage_real_nominal_lci_q",
                    industry="wages_income",
                    title="Real vs. Nominal Labour Cost Index (All Industries)",
                    subtitle="CPI-adjusted real payroll purchasing power vs. nominal labour cost incl. OT & bonus (2019-Q1 = 100)",
                    unit="Index (2019=100)",
                    frequency="quarterly",
                    source_name="Bank of Thailand Open API / BIS CPI",
                    origin="BOT Open API",
                    polarity="higher_better",
                    weight=1.4,
                    chart_type="line",
                    primary_pts=real_lci_pts,
                    primary_label="Real Labour Cost (CPI-Adj.)",
                    overlay_spec={
                        "id": "wage_nominal_lci_overlay_q",
                        "name": "Nominal Labour Cost Index",
                        "color": "#f59e0b",
                        "pts": nom_lci_rebased,
                    },
                )
                if c1:
                    wage_series_output.append(c1)
                    print(f"  [WAGE] {'wage_real_nominal_lci_q':28s} | {len(c1['observations']):3d} pts | latest={c1['latestDate']} ({c1['latestValue']})")

        # 5b-2. Core Card 2: Average Monthly Employee Wage (All vs. Private Sector)
        all_wage_pts = ind_all_by_key.get("total", [])
        priv_wage_pts = ind_priv_by_key.get("total", [])
        c2 = _build_wage_card(
            sid="wage_avg_monthly_q",
            industry="wages_income",
            title="Average Monthly Employee Wage (All vs. Private Sector)",
            subtitle="Official NSO/BOT nationwide quarterly average monthly wage in Thai Baht (excluding OT & bonus)",
            unit="THB/mo",
            frequency="quarterly",
            source_name="Bank of Thailand / NSO Thailand",
            origin="BOT Open API",
            polarity="higher_better",
            weight=1.2,
            chart_type="line",
            primary_pts=all_wage_pts,
            primary_label="All Employees (Whole Kingdom)",
            overlay_spec={
                "id": "wage_avg_private_overlay_q",
                "name": "Private Sector Employees",
                "color": "#0284c7",
                "pts": priv_wage_pts,
            } if priv_wage_pts else None,
        )
        if c2:
            wage_series_output.append(c2)
            print(f"  [WAGE] {'wage_avg_monthly_q':28s} | {len(c2['observations']):3d} pts | latest={c2['latestDate']} ({c2['latestValue']})")

        # 5b-3. Per-Industry Neutral Wage & Labour-Cost Pairs (inside existing industry tabs)
        for pair in INDUSTRY_WAGE_PAIRS:
            lci_pts = lci_by_key.get(pair["lci_key"], [])
            lci_ov_pts = lci_by_key.get(pair["lci_overlay_key"], [])
            c_lci = _build_wage_card(
                sid=pair["lci_id"],
                industry=pair["industry"],
                title=pair["lci_title"],
                subtitle=pair["lci_subtitle"],
                unit="Index",
                frequency="quarterly",
                source_name="Bank of Thailand Open API",
                origin="BOT Open API",
                polarity="neutral",
                weight=0.0,
                chart_type="line",
                primary_pts=lci_pts,
                primary_label=pair["lci_primary_label"],
                overlay_spec={
                    "id": f"{pair['lci_id']}_bench",
                    "name": pair["lci_overlay_label"],
                    "color": "#64748b",
                    "pts": lci_ov_pts,
                } if lci_ov_pts else None,
            )
            if c_lci:
                wage_series_output.append(c_lci)
                print(f"  [WAGE] {c_lci['id']:28s} | {len(c_lci['observations']):3d} pts | latest={c_lci['latestDate']} ({c_lci['latestValue']})")

            wage_pts = ind_all_by_key.get(pair["wage_key"], [])
            wage_ov_pts = ind_all_by_key.get(pair["wage_overlay_key"], [])
            c_wg = _build_wage_card(
                sid=pair["wage_id"],
                industry=pair["industry"],
                title=pair["wage_title"],
                subtitle=pair["wage_subtitle"],
                unit="THB/mo",
                frequency="quarterly",
                source_name="Bank of Thailand / NSO Thailand",
                origin="BOT Open API",
                polarity="neutral",
                weight=0.0,
                chart_type="line",
                primary_pts=wage_pts,
                primary_label=pair["wage_primary_label"],
                overlay_spec={
                    "id": f"{pair['wage_id']}_bench",
                    "name": pair["wage_overlay_label"],
                    "color": "#64748b",
                    "pts": wage_ov_pts,
                } if wage_ov_pts else None,
            )
            if c_wg:
                wage_series_output.append(c_wg)
                print(f"  [WAGE] {c_wg['id']:28s} | {len(c_wg['observations']):3d} pts | latest={c_wg['latestDate']} ({c_wg['latestValue']})")

        # 5b-4. Assemble WageAnalyticsData payload for the 4 full-width perspective cards
        def _latest_and_yoy(pts: list[dict[str, Any]]) -> tuple[str | None, float | None, float | None]:
            if not pts:
                return None, None, None
            enr = enrich_observations(pts, scale=1.0, frequency="quarterly", is_rate=False)
            lat = enr[-1]
            return lat["date"], lat["value"], lat["yoy"]

        # Industry earnings (All vs Private scopes — excluding aggregate "total" from bar ranking)
        ind_all_items = []
        ind_priv_items = []
        ind_latest_period = ""
        for m in BOT_WAGE_INDUSTRY_MAP:
            if m["key"] == "total":
                continue
            d_a, v_a, yoy_a = _latest_and_yoy(ind_all_by_key.get(m["key"], []))
            d_p, v_p, yoy_p = _latest_and_yoy(ind_priv_by_key.get(m["key"], []))
            if d_a and v_a is not None:
                ind_latest_period = max(ind_latest_period, d_a)
                ind_all_items.append({"code": m["key"], "name": m["name"], "value": v_a, "yoyPct": yoy_a})
            if d_p and v_p is not None:
                ind_priv_items.append({"code": m["key"], "name": m["name"], "value": v_p, "yoyPct": yoy_p})
        ind_all_items.sort(key=lambda x: x["value"], reverse=True)
        ind_priv_items.sort(key=lambda x: x["value"], reverse=True)

        # Industry LCI latest (2026-Q2) comparison
        lci_items = []
        lci_latest_period = ""
        for m in BOT_WAGE_LCI_MAP:
            d_l, v_l, yoy_l = _latest_and_yoy(lci_by_key.get(m["key"], []))
            if d_l and v_l is not None:
                lci_latest_period = max(lci_latest_period, d_l)
                lci_items.append(
                    {
                        "code": m["key"],
                        "name": m["name"],
                        "indexValue": v_l,
                        "yoyPct": yoy_l,
                        "isTotal": m["key"] == "total",
                    }
                )

        # Occupation earnings (latest + quarterly trend)
        occ_items = []
        occ_trend_periods: set[str] = set()
        by_occ_period: dict[str, dict[str, float]] = {}
        occ_latest_period = ""
        for m in BOT_WAGE_OCCUPATION_MAP:
            pts = occ_by_key.get(m["key"], [])
            d_o, v_o, yoy_o = _latest_and_yoy(pts)
            if d_o and v_o is not None:
                occ_latest_period = max(occ_latest_period, d_o)
                occ_items.append({"code": m["key"], "name": m["name"], "value": v_o, "yoyPct": yoy_o})
                pmap = {p["date"]: round(float(p["value"]), 2) for p in pts}
                by_occ_period[m["key"]] = pmap
                occ_trend_periods.update(pmap.keys())
        occ_items.sort(key=lambda x: x["value"], reverse=True)

        # Education earnings (latest + quarterly trend) — prefer newer NSO LFS local CSV (2026-Q3) when available
        edu_items = []
        edu_trend_periods: set[str] = set()
        by_edu_period: dict[str, dict[str, float]] = {}
        edu_latest_period = ""
        for m in BOT_WAGE_EDUCATION_MAP:
            pts = edu_by_key.get(m["key"], [])
            d_e, v_e, yoy_e = _latest_and_yoy(pts)
            if d_e and v_e is not None:
                edu_latest_period = max(edu_latest_period, d_e)
                edu_items.append({"code": m["key"], "name": m["name"], "value": v_e, "yoyPct": yoy_e})
                pmap = {p["date"]: round(float(p["value"]), 2) for p in pts}
                by_edu_period[m["key"]] = pmap
                edu_trend_periods.update(pmap.keys())
        edu_items.sort(key=lambda x: x["value"], reverse=True)

        education_earnings_payload: dict[str, Any] = {
            "latestPeriod": edu_latest_period,
            "levels": edu_items,
            "trendPeriods": sorted(edu_trend_periods),
            "byLevelPeriod": by_edu_period,
        }
        nso_edu = load_nso_lfs_education_wages(LOCAL_DROP_DIR)
        if nso_edu and (not edu_latest_period or nso_edu["latestPeriod"] > edu_latest_period):
            education_earnings_payload = nso_edu
            print(
                f"  [NSO]  Loaded official NSO LFS education wages through "
                f"{nso_edu['latestPeriod']} ({len(nso_edu['levels'])} tiers)."
            )

        wage_analytics_data = {
            "scopeLabels": {
                "primary": "All Employees",
                "alternative": "Private Sector",
                "surveyOnlyNote": "Whole Kingdom (All Employees)",
            },
            "householdSes": household_ses_data,
            "educationEarnings": education_earnings_payload,
            "occupationEarnings": {
                "latestPeriod": occ_latest_period,
                "occupations": occ_items,
                "trendPeriods": sorted(occ_trend_periods),
                "byOccPeriod": by_occ_period,
            },
            "industryEarnings": {
                "latestPeriod": ind_latest_period,
                "primary": ind_all_items,
                "alternative": ind_priv_items,
            },
            "industryLci": {
                "latestPeriod": lci_latest_period,
                "items": lci_items,
            },
        }
    else:
        # Preserve previously fetched BOT wage series if BOT_API_KEY is absent
        for sid in [
            "wage_real_nominal_lci_q",
            "wage_avg_monthly_q",
            *[p["lci_id"] for p in INDUSTRY_WAGE_PAIRS],
            *[p["wage_id"] for p in INDUSTRY_WAGE_PAIRS],
        ]:
            if sid in previous_map:
                wage_series_output.append(dict(previous_map[sid]))
        if wage_analytics_data and household_ses_data:
            wage_analytics_data = dict(wage_analytics_data)
            wage_analytics_data["householdSes"] = household_ses_data

    # 5b-5. Core Card 3: NSO Household SES Income (always loaded from local CSV so cloud runs preserve it)
    if household_ses_data and household_ses_data.get("rows"):
        ses_pts = [
            {"date": r["year"], "value": r["incomeWholeKingdom"]}
            for r in household_ses_data["rows"]
        ]
        c_ses = _build_wage_card(
            sid="wage_household_income_ses_a",
            industry="wages_income",
            title="Average Monthly Household Income (NSO SES)",
            subtitle="Official biennial Whole Kingdom average monthly household income in Thai Baht (vs. prior SES cycle)",
            unit="THB/mo",
            frequency="annual",
            source_name="National Statistical Office (NSO Thailand)",
            origin="Local ETL",
            polarity="higher_better",
            weight=1.3,
            chart_type="bar",
            primary_pts=ses_pts,
            structural_annual=True,
            biennial_yoy=True,
        )
        if c_ses:
            wage_series_output.append(c_ses)
            print(f"  [LOCAL]{'wage_household_income_ses_a':28s} | {len(c_ses['observations']):3d} pts | latest={c_ses['latestDate']} ({c_ses['latestValue']})")

    all_series_output.extend(wage_series_output)

    # 6. Compute Industry Scorecards
    series_by_industry: dict[str, list[dict[str, Any]]] = {ind["id"]: [] for ind in INDUSTRIES}
    for s in all_series_output:
        series_by_industry.setdefault(s["industry"], []).append(s)

    scorecards = [
        compute_industry_scorecard(ind, series_by_industry.get(ind["id"], []))
        for ind in INDUSTRIES
    ]

    # Overall Thailand Business Prospect Pulse
    avg_score = round(
        sum(sc["prospectScore"] for sc in scorecards) / max(1, len(scorecards)), 2
    )
    expanding_cnt = sum(1 for sc in scorecards if sc["status"] == "Expanding")
    stable_cnt = sum(1 for sc in scorecards if sc["status"] == "Stable")
    contracting_cnt = sum(1 for sc in scorecards if sc["status"] == "Contracting")
    overall_status = (
        "Expanding" if avg_score >= 2.0 else ("Contracting" if avg_score <= -2.0 else "Stable")
    )

    # 5c. Fetch Official MOTS Tourism Analytics (Nationality, Region, Receipts + optional Port/Demographics CSVs)
    #     & Load Optional NSO Restaurant Receipts / Establishments by Type (local_drop)
    print("[ETL] Fetching Official MOTS Tourism Analytics (2026P Arrivals + 2025 Receipts)...")
    prev_full_payload: dict[str, Any] = {}
    if DASHBOARD_JSON.exists():
        try:
            prev_full_payload = json.loads(DASHBOARD_JSON.read_text(encoding="utf-8"))
        except Exception:
            prev_full_payload = {}

    tourism_analytics_data = fetch_mots_tourism_analytics(LOCAL_DROP_DIR)
    if tourism_analytics_data:
        nat_cnt = len(tourism_analytics_data.get("byNationality", []))
        sp = tourism_analytics_data.get("spending") or {}
        print(
            f"  [MOTS] tourismAnalytics | period={tourism_analytics_data['arrivalsPeriod']} "
            f"| total={tourism_analytics_data['totalArrivals']:,} | nationalities={nat_cnt} "
            f"| receipts={sp.get('totalReceiptsThbBn', 'N/A')} THB Bn"
        )
    elif prev_full_payload.get("tourismAnalytics"):
        tourism_analytics_data = prev_full_payload["tourismAnalytics"]

    restaurant_analytics_data = load_nso_restaurant_analytics(LOCAL_DROP_DIR)
    if restaurant_analytics_data:
        print(
            f"  [NSO]  restaurantAnalytics | period={restaurant_analytics_data['latestPeriod']} "
            f"| types={len(restaurant_analytics_data['byType'])}"
        )
    elif prev_full_payload.get("restaurantAnalytics"):
        restaurant_analytics_data = prev_full_payload["restaurantAnalytics"]

    # 7. Rolling 50-Refresh Update Log Persistence
    prev_update_log: list[dict[str, Any]] = []
    if DASHBOARD_JSON.exists():
        try:
            prev_payload = json.loads(DASHBOARD_JSON.read_text(encoding="utf-8"))
            prev_update_log = list(prev_payload.get("updateLog") or [])
        except Exception:
            prev_update_log = []

    structured_updates: list[dict[str, Any]] = []
    for s in all_series_output:
        if s.get("hidden") or not s.get("latestDate"):
            continue
        prev_s = previous_map.get(s["id"])
        prev_date = prev_s.get("latestDate") if prev_s else None
        if prev_date is None or s["latestDate"] > prev_date:
            structured_updates.append(
                {
                    "id": s["id"],
                    "title": s["title"],
                    "industry": s["industry"],
                    "previousDate": prev_date,
                    "latestDate": s["latestDate"],
                    "latestValue": s.get("latestValue"),
                    "unit": s.get("unit", ""),
                    "latestYoy": s.get("latestYoy"),
                    "isRate": bool(s.get("isRate", False)),
                    "origin": s.get("origin", "Cloud API"),
                }
            )

    if structured_updates:
        log_entry = {
            "generatedAt": now_iso,
            "etlMode": args.mode,
            "overallStatus": overall_status,
            "overallScore": avg_score,
            "updatesCount": len(structured_updates),
            "updates": structured_updates,
        }
        update_log = [log_entry, *prev_update_log][:50]
    elif not prev_update_log:
        # Seed initial changelog snapshot on first run so Update Log tab is populated immediately
        seeded = [
            {
                "id": s["id"],
                "title": s["title"],
                "industry": s["industry"],
                "previousDate": None,
                "latestDate": s["latestDate"],
                "latestValue": s.get("latestValue"),
                "unit": s.get("unit", ""),
                "latestYoy": s.get("latestYoy"),
                "isRate": bool(s.get("isRate", False)),
                "origin": s.get("origin", "Cloud API"),
            }
            for s in all_series_output
            if not s.get("hidden") and s.get("latestDate")
        ]
        update_log = (
            [
                {
                    "generatedAt": now_iso,
                    "etlMode": args.mode,
                    "overallStatus": overall_status,
                    "overallScore": avg_score,
                    "updatesCount": len(seeded),
                    "updates": seeded,
                }
            ]
            if seeded
            else []
        )
    else:
        update_log = prev_update_log[:50]

    dashboard_payload = {
        "meta": {
            "title": "Thailand Economy & Industry Business Prospects",
            "generatedAt": now_iso,
            "runMode": args.mode,
            "botApiEnabled": bool(bot_api_key),
            "totalSeries": len(all_series_output),
            "totalIndustries": len(INDUSTRIES),
            "overallScore": avg_score,
            "overallStatus": overall_status,
            "statusCounts": {
                "expanding": expanding_cnt,
                "stable": stable_cnt,
                "contracting": contracting_cnt,
            },
            "newDataUpdates": structured_updates,
            "failedSourcesCount": len(failed_sources),
            "localPendingCount": len(local_action_items),
        },
        "industries": INDUSTRIES,
        "scorecards": scorecards,
        "series": all_series_output,
        "updateLog": update_log,
        "wageAnalytics": wage_analytics_data,
        "restaurantAnalytics": restaurant_analytics_data,
        "tourismAnalytics": tourism_analytics_data,
        "populationPyramid": pyramid_data,
        "vitalStats": vital_stats_data,
        "localConnectors": [
            {
                "id": spec["id"],
                "title": spec["title"],
                "industry": spec["industry"],
                "filename": f"data/local_drop/{spec['filename']}",
                "portalUrl": spec["portal_url"],
                "active": any(s["id"] == spec["id"] or s["id"] == bot_equivalent.get(spec["id"]) for s in all_series_output),
            }
            for spec in LOCAL_DROP_SERIES
        ] + [
            {
                "id": "local_nso_household_ses",
                "title": "Household Income & Regional SES (NSO Biennial)",
                "industry": "wages_income",
                "filename": "data/local_drop/nso_household_income_ses.csv",
                "portalUrl": "https://www.nso.go.th/nsoweb/nso/survey_detail/iM",
                "active": bool(household_ses_data),
            }
        ],
    }

    DASHBOARD_JSON.write_text(json.dumps(dashboard_payload, indent=2), encoding="utf-8")

    # Determine whether GitHub Actions should open/update a notification Issue:
    # 1) Any cloud source failed/was bot-blocked
    # 2) Any populated local-drop series is stale (>45 days)
    # 3) Monthly Thai economic data release window (days 1-5 of each month) when local drops are pending
    day_of_month = datetime.now(timezone.utc).day
    stale_local = [item for item in local_action_items if "days old" in item["reason"]]
    monthly_window_reminder = day_of_month <= 5 and len(local_action_items) > 0
    needs_local_attention = bool(failed_sources or stale_local or monthly_window_reminder)

    status_payload = {
        "generatedAt": now_iso,
        "runMode": args.mode,
        "botApiEnabled": bool(bot_api_key),
        "overallStatus": overall_status,
        "overallScore": avg_score,
        "seriesCount": len(all_series_output),
        "newDataUpdates": structured_updates,
        "failedSources": failed_sources,
        "localActionItems": local_action_items,
        "needsLocalAttention": needs_local_attention,
        "attentionReason": (
            "Cloud source fetch failure / bot block detected"
            if failed_sources
            else (
                "Local Thai agency series is stale and ready for monthly refresh"
                if stale_local
                else (
                    "Monthly Thailand economic data release window (1st–5th of month)"
                    if monthly_window_reminder
                    else "All automated sources up to date"
                )
            )
        ),
    }
    STATUS_JSON.write_text(json.dumps(status_payload, indent=2), encoding="utf-8")

    print(
        f"[ETL] Done! {len(all_series_output)} series written to {DASHBOARD_JSON.relative_to(ROOT_DIR)} "
        f"| failed={len(failed_sources)} | local_reminders={len(local_action_items)}"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
