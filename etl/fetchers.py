"""
Data fetchers for Thailand Economy & Business Prospects ETL.
Uses Python standard library only (plus optional certifi for macOS SSL) so it runs
reliably on macOS and GitHub Actions without heavy dependency overhead.
"""

from __future__ import annotations

import csv
import io
import json
import os
import ssl
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

try:
    import certifi

    SSL_CONTEXT = ssl.create_default_context(cafile=certifi.where())
except Exception:
    SSL_CONTEXT = ssl.create_default_context()

USER_AGENT = (
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
    "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
)

_YAHOO_LOCK = threading.Lock()
_YAHOO_LAST_TS = 0.0
_YAHOO_CACHE: dict[str, dict[str, float]] = {}
_YAHOO_HOST_IDX = 0


def http_get(
    url: str,
    headers: dict[str, str] | None = None,
    timeout: int = 20,
    retries: int = 3,
) -> str:
    req_headers = {"User-Agent": USER_AGENT, "Accept": "*/*"}
    if headers:
        req_headers.update(headers)

    last_err: Exception | None = None
    for attempt in range(retries):
        try:
            req = urllib.request.Request(url, headers=req_headers)
            with urllib.request.urlopen(req, context=SSL_CONTEXT, timeout=timeout) as resp:
                return resp.read().decode("utf-8", errors="replace")
        except urllib.error.HTTPError as exc:
            last_err = exc
            if exc.code in (400, 401, 403, 404):
                raise
            # Back off longer on 429 rate limits
            wait_s = (3.5 * (attempt + 1)) if exc.code == 429 else (1.5 * (attempt + 1))
            time.sleep(wait_s)
        except urllib.error.URLError as exc:
            last_err = exc
            # Fail fast on DNS / offline errors rather than sleeping repeatedly
            if "nodename nor servname" in str(exc) or "Temporary failure in name resolution" in str(exc):
                raise
            time.sleep(1.5 * (attempt + 1))
        except Exception as exc:
            last_err = exc
            time.sleep(1.5 * (attempt + 1))

    raise RuntimeError(f"GET {url} failed after {retries} attempts: {last_err}")


def fetch_bis_series(source_code: str, start_period: str = "2015") -> list[dict[str, Any]]:
    """Fetch official time series from BIS SDMX v2 REST API as CSV."""
    url = (
        f"https://stats.bis.org/api/v2/data/dataflow/BIS/{source_code}"
        f"?format=csv&startPeriod={start_period}"
    )
    raw = http_get(url)
    reader = csv.DictReader(io.StringIO(raw))
    points: dict[str, float] = {}
    for row in reader:
        period = (row.get("TIME_PERIOD") or "").strip()
        val_str = (row.get("OBS_VALUE") or "").strip()
        if not period or not val_str:
            continue
        try:
            val = float(val_str)
        except ValueError:
            continue
        points[period] = val

    return [{"date": k, "value": points[k]} for k in sorted(points.keys())]


def fetch_dbnomics_series(source_code: str, min_year: int = 2015) -> list[dict[str, Any]]:
    """Fetch official IMF/World Bank time series from DBnomics REST API v22."""
    url = f"https://api.db.nomics.world/v22/series/{source_code}?observations=1"
    raw = http_get(url, headers={"Accept": "application/json"})
    payload = json.loads(raw)
    docs = payload.get("series", {}).get("docs", [])
    if not docs:
        return []
    doc = docs[0]
    periods = doc.get("period", [])
    values = doc.get("value", [])
    points: dict[str, float] = {}
    for p, v in zip(periods, values):
        if v is None or v == "NA":
            continue
        p_str = str(p).strip()
        try:
            yr = int(p_str[:4])
        except ValueError:
            continue
        if yr < min_year:
            continue
        try:
            points[p_str] = float(v)
        except (TypeError, ValueError):
            continue

    return [{"date": k, "value": points[k]} for k in sorted(points.keys())]


def _fetch_yahoo_monthly_closes(ticker: str, range_str: str = "10y") -> dict[str, float]:
    """Fetch monthly adjusted/close prices from Yahoo Finance chart API with polite throttling."""
    global _YAHOO_LAST_TS, _YAHOO_HOST_IDX
    cache_key = f"{ticker}:{range_str}"
    with _YAHOO_LOCK:
        if cache_key in _YAHOO_CACHE:
            return _YAHOO_CACHE[cache_key]
        elapsed = time.monotonic() - _YAHOO_LAST_TS
        if elapsed < 0.35:
            time.sleep(0.35 - elapsed)
        host = "query2.finance.yahoo.com" if _YAHOO_HOST_IDX % 2 == 0 else "query1.finance.yahoo.com"
        _YAHOO_HOST_IDX += 1
        encoded = urllib.parse.quote(ticker, safe="")
        url = f"https://{host}/v8/finance/chart/{encoded}?interval=1mo&range={range_str}"
        raw = http_get(url, headers={"User-Agent": "Mozilla/5.0", "Accept": "application/json"}, retries=2)
        _YAHOO_LAST_TS = time.monotonic()

    payload = json.loads(raw)
    results = payload.get("chart", {}).get("result", [])
    if not results:
        return {}
    res = results[0]
    timestamps = res.get("timestamp", []) or []
    indicators = res.get("indicators", {})
    adj = indicators.get("adjclose", [{}])[0].get("adjclose")
    close = indicators.get("quote", [{}])[0].get("close")
    series = adj if adj else close
    if not series:
        return {}

    monthly: dict[str, float] = {}
    for ts, val in zip(timestamps, series):
        if val is None:
            continue
        dt = datetime.fromtimestamp(ts, tz=timezone.utc)
        ym = dt.strftime("%Y-%m")
        monthly[ym] = float(val)
    with _YAHOO_LOCK:
        _YAHOO_CACHE[cache_key] = monthly
    return monthly


def fetch_yahoo_single(ticker: str) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    monthly = _fetch_yahoo_monthly_closes(ticker)
    pts = [{"date": k, "value": round(monthly[k], 2)} for k in sorted(monthly.keys()) if k >= "2015-01"]
    return pts, {"constituents": []}


def fetch_yahoo_basket(
    tickers: list[str],
    base_period: str = "2019-01",
) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    """
    Build an equal-weighted sector corporate index (Base = 100 at base_period or
    first available month for each constituent) and compute constituent YoY% stats.
    """
    all_series: dict[str, dict[str, float]] = {}
    for ticker in tickers:
        try:
            s = _fetch_yahoo_monthly_closes(ticker)
            if s:
                all_series[ticker] = s
        except Exception:
            continue

    if not all_series:
        return [], {"constituents": []}

    # Collect all months from 2016-01 onward
    all_months = sorted({m for s in all_series.values() for m in s.keys() if m >= "2016-01"})

    # Determine each ticker's base value (closest month >= base_period, else earliest)
    base_vals: dict[str, float] = {}
    for ticker, s in all_series.items():
        if base_period in s and s[base_period] > 0:
            base_vals[ticker] = s[base_period]
        else:
            candidates = [m for m in sorted(s.keys()) if m >= base_period and s[m] > 0]
            if not candidates:
                candidates = [m for m in sorted(s.keys()) if s[m] > 0]
            if candidates:
                base_vals[ticker] = s[candidates[0]]

    index_points: list[dict[str, Any]] = []
    for m in all_months:
        norm_vals = []
        for ticker, s in all_series.items():
            if m in s and ticker in base_vals and base_vals[ticker] > 0:
                norm_vals.append((s[m] / base_vals[ticker]) * 100.0)
        # Require at least half the constituents to avoid distorted early spikes
        if len(norm_vals) >= max(1, len(all_series) // 2):
            avg = sum(norm_vals) / len(norm_vals)
            index_points.append({"date": m, "value": round(avg, 2)})

    # Build constituent summary (latest price & YoY %)
    constituents = []
    for ticker, s in all_series.items():
        months = sorted(s.keys())
        if not months:
            continue
        latest_m = months[-1]
        latest_v = s[latest_m]
        yr, mo = latest_m.split("-")
        prev_yr_m = f"{int(yr) - 1}-{mo}"
        yoy = None
        if prev_yr_m in s and s[prev_yr_m] > 0:
            yoy = round(((latest_v - s[prev_yr_m]) / s[prev_yr_m]) * 100.0, 2)
        constituents.append(
            {
                "ticker": ticker.replace(".BK", ""),
                "symbol": ticker,
                "latestDate": latest_m,
                "latestPrice": round(latest_v, 2),
                "yoyPct": yoy,
            }
        )

    return index_points, {"constituents": constituents}


def fetch_bot_api_series(spec: dict[str, Any], api_key: str) -> list[dict[str, Any]]:
    """
    Fetch monthly official series from Bank of Thailand Open API (gateway.api.bot.or.th).
    Automatically searches series_id by keyword if fallback_series_id returns no observations.
    """
    headers = {
        "Authorization": api_key,
        "Accept": "application/json",
    }
    now_ym = datetime.now(timezone.utc).strftime("%Y-%m")
    series_id = spec.get("fallback_series_id", "")

    def _query_obs(sid: str) -> list[dict[str, Any]]:
        params = urllib.parse.urlencode(
            {
                "series_id": sid,
                "start_period": "2018-01",
                "end_period": now_ym,
            }
        )
        url = f"https://gateway.api.bot.or.th/observations?{params}"
        raw = http_get(url, headers=headers, timeout=20, retries=2)
        data = json.loads(raw)
        # BOT API responses may wrap observations in result.series[0].observations or observations
        obs_list = []
        if isinstance(data, dict):
            if "observations" in data:
                obs_list = data["observations"]
            elif "result" in data and isinstance(data["result"], dict):
                res = data["result"]
                if "series" in res and res["series"]:
                    obs_list = res["series"][0].get("observations", [])
                elif "data" in res and isinstance(res["data"], dict):
                    obs_list = res["data"].get("data_detail", [])
        points: dict[str, float] = {}
        for row in obs_list:
            p = row.get("period") or row.get("period_start") or row.get("date")
            v = row.get("value") or row.get("obs_value")
            if not p or v is None or v == "":
                continue
            try:
                points[str(p)[:7]] = float(v)
            except ValueError:
                continue
        return [{"date": k, "value": points[k]} for k in sorted(points.keys())]

    # Try fallback series_id first; if empty/404, try /search-series
    if series_id:
        try:
            pts = _query_obs(series_id)
            if pts:
                return pts
        except Exception:
            pass

    keyword = spec.get("search_keyword")
    if keyword:
        q = urllib.parse.urlencode({"keyword": keyword})
        search_url = f"https://gateway.api.bot.or.th/search-series?{q}"
        raw = http_get(search_url, headers=headers, timeout=20, retries=2)
        sdata = json.loads(raw)
        candidates = sdata.get("series") or sdata.get("result", {}).get("series", []) or []
        for cand in candidates[:3]:
            cid = cand.get("series_id") or cand.get("id")
            if not cid:
                continue
            try:
                pts = _query_obs(cid)
                if pts:
                    return pts
            except Exception:
                continue

    return []


def load_local_drop_series(spec: dict[str, Any], local_drop_dir: Path) -> list[dict[str, Any]]:
    """
    Read a locally dropped CSV file (columns: date,value) for bot-blocked Thai ministry
    datasets (e.g., BOT/NSO Restaurant Receipts, MOTS Tourist Arrivals, OIE MPI).
    Ignores comment lines starting with '#'.
    """
    fpath = local_drop_dir / spec["filename"]
    if not fpath.exists():
        return []

    points: dict[str, float] = {}
    with fpath.open("r", encoding="utf-8-sig") as fh:
        clean_lines = [ln for ln in fh if ln.strip() and not ln.lstrip().startswith("#")]
    if len(clean_lines) < 2:
        return []

    reader = csv.DictReader(io.StringIO("".join(clean_lines)))
    for row in reader:
        date_val = (row.get("date") or row.get("Date") or row.get("period") or "").strip()
        val_raw = (row.get("value") or row.get("Value") or "").strip()
        if not date_val or not val_raw:
            continue
        try:
            points[date_val] = float(val_raw.replace(",", ""))
        except ValueError:
            continue

    return [{"date": k, "value": points[k]} for k in sorted(points.keys())]
