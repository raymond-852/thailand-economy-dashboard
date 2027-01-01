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
import re
import ssl
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
import zipfile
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

_OIE_LOCK = threading.Lock()
_OIE_BOOK_CACHE: dict[str, dict[str, list[dict[str, Any]]]] = {}
_BIS_BULK_LOCK = threading.Lock()
_BIS_BULK_CACHE: dict[str, bytes] = {}
_OIE_MONTH_MAP = {
    "JAN": 1, "FEB": 2, "MAR": 3, "APR": 4, "MAY": 5, "JUN": 6,
    "JUL": 7, "AUG": 8, "SEP": 9, "OCT": 10, "NOV": 11, "DEC": 12,
}


def _xlsx_col_idx(cell_ref: str) -> int:
    letters = "".join(ch for ch in cell_ref if ch.isalpha())
    idx = 0
    for ch in letters:
        idx = idx * 26 + (ord(ch.upper()) - ord("A") + 1)
    return idx - 1


def _load_oie_workbook(filename: str) -> dict[str, list[dict[str, Any]]]:
    """
    Download and parse an official Office of Industrial Economics (OIE) monthly Excel workbook
    using Python stdlib zipfile + ElementTree (zero external dependencies).
    Caches parsed rows per workbook for the current ETL run.
    """
    with _OIE_LOCK:
        if filename in _OIE_BOOK_CACHE:
            return _OIE_BOOK_CACHE[filename]

    url = (
        "https://www.oie.go.th/assets/portals/1/fileups/2/files/"
        f"Industrial%20index/indexes_eng/month/{filename}"
    )
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    raw_bytes: bytes | None = None
    last_err: Exception | None = None
    for attempt in range(2):
        try:
            with urllib.request.urlopen(req, context=SSL_CONTEXT, timeout=25) as resp:
                raw_bytes = resp.read()
                break
        except Exception as exc:
            last_err = exc
            time.sleep(1.5)
    if raw_bytes is None:
        raise RuntimeError(f"OIE workbook {filename} failed: {last_err}")

    extracted: dict[str, list[dict[str, Any]]] = {}
    with zipfile.ZipFile(io.BytesIO(raw_bytes)) as zf:
        ss: list[str] = []
        if "xl/sharedStrings.xml" in zf.namelist():
            sroot = ET.fromstring(zf.read("xl/sharedStrings.xml"))
            ns = {"s": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
            for si in sroot.findall("s:si", ns):
                ss.append("".join(t.text or "" for t in si.findall(".//s:t", ns)))

        root = ET.fromstring(zf.read("xl/worksheets/sheet1.xml"))
        ns = {"s": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
        rows_by_num: dict[int, dict[int, str]] = {}
        for r in root.findall(".//s:sheetData/s:row", ns):
            rnum = int(r.attrib["r"])
            row_cells: dict[int, str] = {}
            for c in r.findall("s:c", ns):
                ci = _xlsx_col_idx(c.attrib["r"])
                t = c.attrib.get("t")
                v = c.find("s:v", ns)
                if v is None or v.text is None:
                    continue
                row_cells[ci] = ss[int(v.text)] if t == "s" else v.text
            rows_by_num[rnum] = row_cells

        r4 = rows_by_num.get(4, {})
        r5 = rows_by_num.get(5, {})
        col_to_ym: dict[int, str] = {}
        cur_year: int | None = None
        max_col = max(list(r4.keys()) + list(r5.keys()) + [0])
        for ci in range(max_col + 1):
            y_txt = str(r4.get(ci, "")).strip()
            m_yr = re.search(r"(20\d{2})", y_txt)
            if m_yr:
                cur_year = int(m_yr.group(1))
            m_txt = str(r5.get(ci, "")).strip().upper().replace(".", "")[:3]
            if cur_year and m_txt in _OIE_MONTH_MAP:
                col_to_ym[ci] = f"{cur_year}-{_OIE_MONTH_MAP[m_txt]:02d}"

        first_date_col = min(col_to_ym.keys()) if col_to_ym else 4

        for rnum, cells in rows_by_num.items():
            if rnum < 6:
                continue
            label_parts = [
                str(cells.get(c, "")).strip()
                for c in range(first_date_col)
                if str(cells.get(c, "")).strip()
            ]
            label = " ".join(label_parts)
            if not label:
                continue
            if label.startswith("Integrated Index") or re.match(r"^TSIC\s*:\s*\d{2}\s+", label):
                pts: list[dict[str, Any]] = []
                for ci, ym in sorted(col_to_ym.items(), key=lambda x: x[1]):
                    v_str = str(cells.get(ci, "")).strip()
                    try:
                        pts.append({"date": ym, "value": float(v_str)})
                    except ValueError:
                        continue
                if pts:
                    extracted[label] = pts

    with _OIE_LOCK:
        _OIE_BOOK_CACHE[filename] = extracted
    return extracted


def fetch_oie_series(filename: str, row_prefix: str) -> list[dict[str, Any]]:
    """Fetch a specific official series row from an OIE monthly Excel workbook."""
    book = _load_oie_workbook(filename)
    for label, pts in book.items():
        if label.lower().startswith(row_prefix.lower()):
            return pts
    return []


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


def http_get_bytes(
    url: str,
    headers: dict[str, str] | None = None,
    timeout: int = 35,
    retries: int = 2,
) -> bytes:
    req_headers = {"User-Agent": USER_AGENT, "Accept": "*/*"}
    if headers:
        req_headers.update(headers)

    last_err: Exception | None = None
    for attempt in range(retries):
        try:
            req = urllib.request.Request(url, headers=req_headers)
            with urllib.request.urlopen(req, context=SSL_CONTEXT, timeout=timeout) as resp:
                return resp.read()
        except urllib.error.HTTPError as exc:
            last_err = exc
            if exc.code in (400, 401, 403, 404):
                raise
            time.sleep(1.5 * (attempt + 1))
        except urllib.error.URLError as exc:
            last_err = exc
            if "nodename nor servname" in str(exc) or "Temporary failure in name resolution" in str(exc):
                raise
            time.sleep(1.5 * (attempt + 1))
        except Exception as exc:
            last_err = exc
            time.sleep(1.5 * (attempt + 1))

    raise RuntimeError(f"GET {url} failed after {retries} attempts: {last_err}")


def _fetch_bis_bulk_zip(dataflow: str) -> bytes:
    with _BIS_BULK_LOCK:
        if dataflow in _BIS_BULK_CACHE:
            return _BIS_BULK_CACHE[dataflow]
    bulk_url = f"https://data.bis.org/static/bulk/{dataflow}_csv_col.zip"
    raw_zip = http_get_bytes(bulk_url, timeout=45, retries=2)
    with _BIS_BULK_LOCK:
        _BIS_BULK_CACHE[dataflow] = raw_zip
    return raw_zip


def fetch_bis_series(source_code: str, start_period: str = "2015") -> list[dict[str, Any]]:
    """
    Fetch official time series from BIS SDMX v2 REST API as CSV, falling back
    automatically to the official BIS Data Portal Bulk CSV zip when stats.bis.org
    is in HTTP 503 maintenance.
    """
    url = (
        f"https://stats.bis.org/api/v2/data/dataflow/BIS/{source_code}"
        f"?format=csv&startPeriod={start_period}"
    )
    sdmx_err: Exception | None = None
    try:
        raw = http_get(url, timeout=15, retries=1)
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
        if points:
            return [{"date": k, "value": points[k]} for k in sorted(points.keys())]
    except Exception as exc:
        sdmx_err = exc

    # Official BIS Data Portal Bulk CSV fallback (pure stdlib zipfile + csv)
    parts = source_code.split("/", 2)
    if len(parts) == 3:
        dataflow, _version, series_key = parts
        colon_key = series_key.replace(".", ":")
        raw_zip = _fetch_bis_bulk_zip(dataflow)
        with zipfile.ZipFile(io.BytesIO(raw_zip)) as zf:
            csv_names = [n for n in zf.namelist() if n.lower().endswith(".csv")]
            target_name = csv_names[0] if csv_names else zf.namelist()[0]
            with zf.open(target_name) as fh:
                reader = csv.DictReader(io.TextIOWrapper(fh, encoding="utf-8-sig"))
                period_cols = [
                    c for c in (reader.fieldnames or [])
                    if len(c) >= 4 and c[:4].isdigit()
                ]
                for row in reader:
                    row_key = (row.get("Series") or row.get("KEY") or "").strip()
                    if row_key == colon_key:
                        out: list[dict[str, Any]] = []
                        for p in sorted(period_cols):
                            if p[:4] < start_period[:4]:
                                continue
                            val_str = (row.get(p) or "").strip()
                            if not val_str:
                                continue
                            try:
                                out.append({"date": p, "value": float(val_str)})
                            except ValueError:
                                continue
                        if out:
                            return out

    if sdmx_err:
        raise sdmx_err
    return []




def fetch_imf_datamapper_series(
    indicator_code: str,
    country_code: str = "THA",
    min_year: int = 2015,
) -> list[dict[str, Any]]:
    """
    Fetch official IMF World Economic Outlook (WEO) series directly from IMF DataMapper API v1.
    Falls back to DBnomics only if the direct IMF endpoint is unreachable.
    """
    url = f"https://www.imf.org/external/datamapper/api/v1/{indicator_code}/{country_code}"
    try:
        raw = http_get(url, headers={"Accept": "application/json"}, timeout=20, retries=2)
        payload = json.loads(raw)
        country_vals = payload.get("values", {}).get(indicator_code, {}).get(country_code, {})
        points: dict[str, float] = {}
        for yr_str, val in country_vals.items():
            if val is None:
                continue
            try:
                yr = int(str(yr_str).strip()[:4])
                if yr < min_year:
                    continue
                points[str(yr)] = float(val)
            except (TypeError, ValueError):
                continue
        if points:
            return [{"date": k, "value": points[k]} for k in sorted(points.keys())]
    except Exception:
        pass

    return fetch_dbnomics_series(f"IMF/WEO:latest/{country_code}.{indicator_code}", min_year=min_year)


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




def _fetch_yahoo_monthly_closes(ticker: str, range_str: str = "15y") -> dict[str, float]:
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


def _sanitize_monthly_series(monthly: dict[str, float]) -> dict[str, float]:
    """
    Reject corrupt placeholder/outlier ticks (<= 0, or >5x / <0.2x jump vs prior month)
    so bad exchange tail-month bars never plot a false crash to zero.
    """
    cleaned: dict[str, float] = {}
    prev_val: float | None = None
    for ym in sorted(monthly.keys()):
        val = monthly[ym]
        if val is None or val <= 0:
            continue
        if prev_val is not None and (val < prev_val * 0.2 or val > prev_val * 5.0):
            continue
        cleaned[ym] = val
        prev_val = val
    return cleaned


def fetch_yahoo_single(ticker: str, min_ym: str = "2015-01") -> tuple[list[dict[str, Any]], dict[str, Any]]:
    monthly = _sanitize_monthly_series(_fetch_yahoo_monthly_closes(ticker))
    pts = [{"date": k, "value": round(monthly[k], 2)} for k in sorted(monthly.keys()) if k >= min_ym]
    return pts, {"constituents": []}


def _rebase_monthly_map(
    monthly: dict[str, float],
    base_period: str = "2019-01",
    min_ym: str = "2015-01",
) -> list[dict[str, Any]]:
    if not monthly:
        return []
    months = sorted(m for m in monthly.keys() if m >= min_ym and monthly[m] > 0)
    if not months:
        return []
    base_val = monthly.get(base_period)
    if not base_val or base_val <= 0:
        candidates = [m for m in months if m >= base_period]
        base_key = candidates[0] if candidates else months[0]
        base_val = monthly[base_key]
    return [
        {
            "date": m,
            "value": round((monthly[m] / base_val) * 100.0, 2),
            "rawValue": round(monthly[m], 2),
        }
        for m in months
    ]


def fetch_yahoo_dual_rebased(
    primary_ticker: str,
    secondary_ticker: str,
    primary_label: str,
    secondary_label: str,
    secondary_id: str,
    secondary_color: str = "#0ea5e9",
    base_period: str = "2019-01",
    min_ym: str = "2015-01",
) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    """Fetch two equity benchmarks from Yahoo Finance and rebase both to 2019=100."""
    m1 = _sanitize_monthly_series(_fetch_yahoo_monthly_closes(primary_ticker))
    m2 = _sanitize_monthly_series(_fetch_yahoo_monthly_closes(secondary_ticker))
    pts1 = _rebase_monthly_map(m1, base_period=base_period, min_ym=min_ym)
    pts2 = _rebase_monthly_map(m2, base_period=base_period, min_ym=min_ym)
    extra = {
        "primaryLabel": primary_label,
        "constituents": [],
        "overlaySeries": [
            {
                "id": secondary_id,
                "name": secondary_label,
                "color": secondary_color,
                "unit": "Index (2019=100)",
                "isRate": False,
                "rawPoints": pts2,
            }
        ]
        if pts2
        else [],
    }
    return pts1, extra


def fetch_us_treasury_yields(start_year: int = 2015) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    """
    Fetch official U.S. Treasury Daily Par Yield Curve CSVs directly from home.treasury.gov
    and aggregate to month-end 10-Year (primary) and 2-Year (overlay) yields (%).
    """
    current_year = datetime.now(timezone.utc).year
    monthly_10y: dict[str, tuple[str, float]] = {}
    monthly_2y: dict[str, tuple[str, float]] = {}

    for yr in range(start_year, current_year + 1):
        url = (
            "https://home.treasury.gov/resource-center/data-chart-center/interest-rates/"
            f"daily-treasury-rates.csv/{yr}/all"
            f"?type=daily_treasury_yield_curve&field_tdr_date_value={yr}&page&_format=csv"
        )
        try:
            raw = http_get(url, timeout=20, retries=2)
        except Exception:
            continue
        reader = csv.DictReader(io.StringIO(raw))
        for row in reader:
            date_str = (row.get("Date") or "").strip()
            if not date_str:
                continue
            try:
                dt = datetime.strptime(date_str, "%m/%d/%Y")
            except ValueError:
                continue
            iso_day = dt.strftime("%Y-%m-%d")
            ym = dt.strftime("%Y-%m")
            y10_str = (row.get("10 Yr") or "").strip()
            y2_str = (row.get("2 Yr") or "").strip()
            if y10_str:
                try:
                    v10 = float(y10_str)
                    if ym not in monthly_10y or iso_day > monthly_10y[ym][0]:
                        monthly_10y[ym] = (iso_day, v10)
                except ValueError:
                    pass
            if y2_str:
                try:
                    v2 = float(y2_str)
                    if ym not in monthly_2y or iso_day > monthly_2y[ym][0]:
                        monthly_2y[ym] = (iso_day, v2)
                except ValueError:
                    pass

    pts_10y = [{"date": ym, "value": round(monthly_10y[ym][1], 2)} for ym in sorted(monthly_10y.keys())]
    pts_2y = [{"date": ym, "value": round(monthly_2y[ym][1], 2)} for ym in sorted(monthly_2y.keys())]

    extra = {
        "primaryLabel": "US 10Y Treasury",
        "constituents": [],
        "overlaySeries": [
            {
                "id": "global_us_2y_yield",
                "name": "US 2Y Treasury",
                "color": "#f59e0b",
                "unit": "%",
                "isRate": True,
                "rawPoints": pts_2y,
            }
        ]
        if pts_2y
        else [],
    }
    return pts_10y, extra


def _fetch_ecb_monthly_fx(symbols: str = "THB,CNY,JPY", start_date: str = "2015-01-01") -> dict[str, dict[str, float]]:
    """
    Fetch official European Central Bank (ECB) daily reference rates via Frankfurter API
    and aggregate to monthly averages for each currency per USD.
    """
    today_str = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    url = f"https://api.frankfurter.dev/v1/{start_date}..{today_str}?base=USD&symbols={symbols}"
    raw = http_get(url, headers={"Accept": "application/json"}, timeout=25, retries=2)
    rates_by_day = json.loads(raw).get("rates", {})
    sums: dict[str, dict[str, float]] = {}
    counts: dict[str, dict[str, int]] = {}
    for day_str, cur_map in rates_by_day.items():
        ym = str(day_str)[:7]
        for cur, val in cur_map.items():
            if val is None or val <= 0:
                continue
            sums.setdefault(cur, {})[ym] = sums.get(cur, {}).get(ym, 0.0) + float(val)
            counts.setdefault(cur, {})[ym] = counts.get(cur, {}).get(ym, 0) + 1
    out: dict[str, dict[str, float]] = {}
    for cur, ym_map in sums.items():
        out[cur] = {ym: ym_map[ym] / counts[cur][ym] for ym in ym_map}
    return out


def fetch_bis_cross_fx_pair(
    base_bis_code: str,
    pair1_bis_code: str,
    pair2_bis_code: str,
    pair1_label: str,
    pair2_label: str,
    pair2_id: str,
    pair1_mult: float = 1.0,
    pair2_mult: float = 100.0,
    secondary_color: str = "#f59e0b",
    base_period: str = "2019-01",
) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    """
    Derive two cross-border FX pairs from direct official BIS SDMX v2 WS_XRU monthly USD rates
    (falling back to official ECB reference rates via Frankfurter when BIS is in maintenance),
    rebase both to 2019=100 for single-axis comparison, and preserve exact raw Baht rates in rawValue.
    """
    try:
        base_pts = {p["date"]: p["value"] for p in fetch_bis_series(base_bis_code, start_period="2015")}
        p1_pts = {p["date"]: p["value"] for p in fetch_bis_series(pair1_bis_code, start_period="2015")}
        p2_pts = {p["date"]: p["value"] for p in fetch_bis_series(pair2_bis_code, start_period="2015")}
    except Exception:
        ecb = _fetch_ecb_monthly_fx("THB,CNY,JPY", start_date="2015-01-01")
        base_pts = ecb.get("THB", {})
        p1_pts = ecb.get("CNY", {})
        p2_pts = ecb.get("JPY", {})

    cross1: dict[str, float] = {}
    for ym, thb_usd in base_pts.items():
        denom = p1_pts.get(ym)
        if denom and denom > 0 and thb_usd > 0:
            cross1[ym] = (thb_usd / denom) * pair1_mult

    cross2: dict[str, float] = {}
    for ym, thb_usd in base_pts.items():
        denom = p2_pts.get(ym)
        if denom and denom > 0 and thb_usd > 0:
            cross2[ym] = (thb_usd / denom) * pair2_mult

    pts1 = _rebase_monthly_map(cross1, base_period=base_period, min_ym="2015-01")
    pts2 = _rebase_monthly_map(cross2, base_period=base_period, min_ym="2015-01")
    extra = {
        "primaryLabel": pair1_label,
        "constituents": [],
        "overlaySeries": [
            {
                "id": pair2_id,
                "name": pair2_label,
                "color": secondary_color,
                "unit": "Index (2019=100)",
                "isRate": False,
                "rawPoints": pts2,
            }
        ]
        if pts2
        else [],
    }
    return pts1, extra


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

    # Collect all months from 2015-01 onward
    all_months = sorted({m for s in all_series.values() for m in s.keys() if m >= "2015-01"})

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
    Fetch official monthly/quarterly series from Bank of Thailand Open API
    (https://gateway.api.bot.or.th/observations).
    BOT caps each response at 120 observations, so we query in 8-year chunks
    to preserve full history through the latest 2026+ release with zero truncation.
    """
    headers = {
        "Authorization": api_key,
        "Accept": "application/json",
    }
    now = datetime.now(timezone.utc)
    now_ymd = now.strftime("%Y-%m-%d")
    series_code = spec.get("series_code") or spec.get("fallback_series_id", "")
    if not series_code:
        return []

    frequency = spec.get("frequency", "monthly")
    chunks: list[tuple[str, str]] = []
    start_yr = 2015
    while start_yr <= now.year:
        end_yr = min(start_yr + 7, now.year)
        c_start = f"{start_yr}-01-01"
        c_end = now_ymd if end_yr == now.year else f"{end_yr}-12-31"
        chunks.append((c_start, c_end))
        start_yr = end_yr + 1

    points: dict[str, float] = {}
    for c_start, c_end in chunks:
        params = urllib.parse.urlencode(
            {
                "series_code": series_code,
                "start_period": c_start,
                "end_period": c_end,
            }
        )
        url = f"https://gateway.api.bot.or.th/observations?{params}"
        raw = http_get(url, headers=headers, timeout=20, retries=2)
        data = json.loads(raw)

        series_arr = data.get("result", {}).get("series", [])
        if not series_arr:
            continue

        obs_list = series_arr[0].get("observations", [])
        for row in obs_list:
            p = (row.get("period_start") or row.get("period") or "").strip()
            v = row.get("value")
            if not p or v is None or str(v).strip() == "":
                continue
            p_norm = p[:7] if (frequency == "monthly" and len(p) >= 7) else p
            try:
                points[p_norm] = float(v)
            except (TypeError, ValueError):
                continue

    return [{"date": k, "value": points[k]} for k in sorted(points.keys())]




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


def fetch_worldbank_series(indicator_code: str, min_year: int = 2000) -> list[dict[str, Any]]:
    """
    Fetch official Thailand annual series from World Bank Direct REST API v2
    (updated through 2024-2025+), falling back to DBnomics WB/WDI only if World Bank API fails.
    """
    end_year = datetime.now(timezone.utc).year
    try:
        url = (
            f"https://api.worldbank.org/v2/country/THA/indicator/{indicator_code}"
            f"?format=json&date={min_year}:{end_year}&per_page=100"
        )
        raw = http_get(url, headers={"Accept": "application/json"}, timeout=25, retries=3)
        payload = json.loads(raw)
        if isinstance(payload, list) and len(payload) >= 2 and isinstance(payload[1], list):
            points: dict[str, float] = {}
            for row in payload[1]:
                yr = str(row.get("date") or "").strip()
                val = row.get("value")
                if not yr or val is None:
                    continue
                try:
                    points[yr] = float(val)
                except (TypeError, ValueError):
                    continue
            if points:
                return [{"date": k, "value": points[k]} for k in sorted(points.keys())]
    except Exception:
        pass

    # Fallback to DBnomics WB/WDI mirror
    return fetch_dbnomics_series(f"WB/WDI/A-{indicator_code}-THA", min_year=min_year)


def load_vital_stats_csvs(local_drop_dir: Path) -> dict[str, Any] | None:
    """
    Load verified Thailand DOPA/NSO annual Births & Deaths by Sex and Registered Marriages & Divorces
    from data/local_drop/*.csv so users can update bot-protected civil registry data locally.
    """
    bd_path = local_drop_dir / "dopa_births_deaths_by_sex.csv"
    md_path = local_drop_dir / "dopa_marriages_divorces.csv"

    births_deaths: list[dict[str, Any]] = []
    if bd_path.exists():
        lines = [ln for ln in bd_path.read_text(encoding="utf-8-sig").splitlines() if ln.strip() and not ln.lstrip().startswith("#")]
        if len(lines) >= 2:
            for row in csv.DictReader(io.StringIO("\n".join(lines))):
                try:
                    yr = row["year"].strip()
                    bm = int(float(row["births_male"].replace(",", "")))
                    bf = int(float(row["births_female"].replace(",", "")))
                    dm = int(float(row["deaths_male"].replace(",", "")))
                    df = int(float(row["deaths_female"].replace(",", "")))
                    bt = bm + bf
                    dt = dm + df
                    births_deaths.append(
                        {
                            "year": yr,
                            "birthsMale": bm,
                            "birthsFemale": bf,
                            "birthsTotal": bt,
                            "deathsMale": dm,
                            "deathsFemale": df,
                            "deathsTotal": dt,
                            "naturalBalance": bt - dt,
                            "birthSexRatio": round((bm / bf) * 100.0, 1) if bf > 0 else 0.0,
                            "deathMaleSharePct": round((dm / dt) * 100.0, 1) if dt > 0 else 0.0,
                        }
                    )
                except Exception:
                    continue
    births_deaths.sort(key=lambda x: x["year"])

    marriages_divorces: list[dict[str, Any]] = []
    if md_path.exists():
        lines = [ln for ln in md_path.read_text(encoding="utf-8-sig").splitlines() if ln.strip() and not ln.lstrip().startswith("#")]
        if len(lines) >= 2:
            for row in csv.DictReader(io.StringIO("\n".join(lines))):
                try:
                    yr = row["year"].strip()
                    m = int(float(row["marriages"].replace(",", "")))
                    d = int(float(row["divorces"].replace(",", "")))
                    ratio = round((d / m) * 100.0, 1) if m > 0 else 0.0
                    marriages_divorces.append(
                        {
                            "year": yr,
                            "marriages": m,
                            "divorces": d,
                            "divorceToMarriagePct": ratio,
                        }
                    )
                except Exception:
                    continue
    marriages_divorces.sort(key=lambda x: x["year"])

    if not births_deaths and not marriages_divorces:
        return None

    return {
        "sourceName": "DOPA Civil Registry / NSO Statistical Yearbook Thailand",
        "origin": "Local ETL",
        "birthsDeathsLatestYear": births_deaths[-1]["year"] if births_deaths else None,
        "marriagesLatestYear": marriages_divorces[-1]["year"] if marriages_divorces else None,
        "birthsDeaths": births_deaths,
        "marriagesDivorces": marriages_divorces,
    }


def load_household_income_ses_csv(local_drop_dir: Path) -> dict[str, Any] | None:
    """
    Load verified official NSO Thailand Household Socio-Economic Survey (SES)
    biennial nationwide and regional average monthly household income & expenditure
    from data/local_drop/nso_household_income_ses.csv. Blank cells remain None.
    """
    fpath = local_drop_dir / "nso_household_income_ses.csv"
    if not fpath.exists():
        return None

    lines = [
        ln
        for ln in fpath.read_text(encoding="utf-8-sig").splitlines()
        if ln.strip() and not ln.lstrip().startswith("#")
    ]
    if len(lines) < 2:
        return None

    def _opt_float(val: str | None) -> float | None:
        if val is None:
            return None
        s = val.strip().replace(",", "")
        if not s:
            return None
        try:
            return float(s)
        except ValueError:
            return None

    rows: list[dict[str, Any]] = []
    for row in csv.DictReader(io.StringIO("\n".join(lines))):
        yr = (row.get("year") or "").strip()
        inc_wk = _opt_float(row.get("income_whole_kingdom"))
        if not yr or inc_wk is None:
            continue
        rows.append(
            {
                "year": yr,
                "incomeWholeKingdom": round(inc_wk, 0),
                "expenditureWholeKingdom": (
                    round(v, 0) if (v := _opt_float(row.get("expenditure_whole_kingdom"))) is not None else None
                ),
                "incomeGreaterBangkok": (
                    round(v, 0) if (v := _opt_float(row.get("income_greater_bangkok"))) is not None else None
                ),
                "incomeCentral": (
                    round(v, 0) if (v := _opt_float(row.get("income_central"))) is not None else None
                ),
                "incomeNorth": (
                    round(v, 0) if (v := _opt_float(row.get("income_north"))) is not None else None
                ),
                "incomeNortheast": (
                    round(v, 0) if (v := _opt_float(row.get("income_northeast"))) is not None else None
                ),
                "incomeSouth": (
                    round(v, 0) if (v := _opt_float(row.get("income_south"))) is not None else None
                ),
            }
        )

    rows.sort(key=lambda r: r["year"])
    if not rows:
        return None

    return {
        "sourceName": "National Statistical Office (NSO Thailand) — Household SES",
        "origin": "Local ETL",
        "latestYear": rows[-1]["year"],
        "rows": rows,
    }


PYRAMID_AGE_BRACKETS = [
    ("0004", "0–4"),
    ("0509", "5–9"),
    ("1014", "10–14"),
    ("1519", "15–19"),
    ("2024", "20–24"),
    ("2529", "25–29"),
    ("3034", "30–34"),
    ("3539", "35–39"),
    ("4044", "40–44"),
    ("4549", "45–49"),
    ("5054", "50–54"),
    ("5559", "55–59"),
    ("6064", "60–64"),
    ("6569", "65–69"),
    ("7074", "70–74"),
    ("7579", "75–79"),
    ("80UP", "80+"),
]


def fetch_thailand_population_pyramid(
    snapshot_years: tuple[str, ...] = ("2000", "2005", "2010", "2015", "2020", "2025"),
) -> dict[str, Any] | None:
    """
    Fetch Thailand's population pyramid (17 five-year age brackets x Male/Female)
    plus Male/Female total population from World Bank Direct API (with DBnomics fallback).
    """
    import concurrent.futures

    codes: list[tuple[str, str]] = [
        ("male_total", "SP.POP.TOTL.MA.IN"),
        ("female_total", "SP.POP.TOTL.FE.IN"),
    ]
    for code, _ in PYRAMID_AGE_BRACKETS:
        codes.append((f"MA_{code}", f"SP.POP.{code}.MA.5Y"))
        codes.append((f"FE_{code}", f"SP.POP.{code}.FE.5Y"))

    def _fetch(item: tuple[str, str]) -> tuple[str, dict[str, float]]:
        k, ind = item
        try:
            pts = fetch_worldbank_series(ind, min_year=2000)
            return k, {p["date"]: p["value"] for p in pts}
        except Exception:
            return k, {}

    results: dict[str, dict[str, float]] = {}
    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as ex:
        for k, mapping in ex.map(_fetch, codes):
            results[k] = mapping

    male_tot_map = results.get("male_total", {})
    female_tot_map = results.get("female_total", {})
    if not male_tot_map or not female_tot_map:
        return None

    # Always include latest available year if newer than hardcoded snapshot list
    latest_avail = max(set(male_tot_map.keys()) & set(female_tot_map.keys()))
    years = sorted({y for y in snapshot_years if y in male_tot_map and y in female_tot_map} | {latest_avail})

    by_year: dict[str, Any] = {}
    for yr in years:
        m_tot_m = male_tot_map[yr] / 1_000_000.0
        f_tot_m = female_tot_map[yr] / 1_000_000.0
        tot_m = m_tot_m + f_tot_m
        brackets = []
        youth_m = 0.0
        working_m = 0.0
        senior_m = 0.0

        for idx, (code, label) in enumerate(PYRAMID_AGE_BRACKETS):
            m_pct_of_m = results.get(f"MA_{code}", {}).get(yr)
            f_pct_of_f = results.get(f"FE_{code}", {}).get(yr)
            if m_pct_of_m is None or f_pct_of_f is None:
                continue
            m_val = round((m_pct_of_m / 100.0) * m_tot_m, 3)
            f_val = round((f_pct_of_f / 100.0) * f_tot_m, 3)
            m_share = round((m_val / tot_m) * 100.0, 2) if tot_m > 0 else 0.0
            f_share = round((f_val / tot_m) * 100.0, 2) if tot_m > 0 else 0.0

            if idx <= 2:  # 0-14
                youth_m += m_val + f_val
            elif idx <= 12:  # 15-64
                working_m += m_val + f_val
            else:  # 65+
                senior_m += m_val + f_val

            brackets.append(
                {
                    "ageGroup": label,
                    "maleM": m_val,
                    "femaleM": f_val,
                    "malePct": m_share,
                    "femalePct": f_share,
                }
            )

        if len(brackets) >= 15:
            by_year[yr] = {
                "year": yr,
                "totalM": round(tot_m, 2),
                "maleTotalM": round(m_tot_m, 2),
                "femaleTotalM": round(f_tot_m, 2),
                "maleSharePct": round((m_tot_m / tot_m) * 100.0, 1) if tot_m > 0 else 50.0,
                "femaleSharePct": round((f_tot_m / tot_m) * 100.0, 1) if tot_m > 0 else 50.0,
                "youthPct": round((youth_m / tot_m) * 100.0, 1) if tot_m > 0 else 0.0,
                "workingAgePct": round((working_m / tot_m) * 100.0, 1) if tot_m > 0 else 0.0,
                "seniorPct": round((senior_m / tot_m) * 100.0, 1) if tot_m > 0 else 0.0,
                "brackets": brackets,
            }

    if not by_year:
        return None

    return {
        "sourceName": "World Bank WDI (UN Population Division)",
        "origin": "Cloud API",
        "latestYear": max(by_year.keys()),
        "years": sorted(by_year.keys()),
        "byYear": by_year,
    }


_NSO_INDUSTRY_KEY_MAP: dict[str, str] = {
    "รวม": "total",
    "ข้อมูลข่าวสารและการสื่อสาร": "ict",
    "กิจกรรมทางการเงินและการประกันภัย": "finance",
    "กิจกรรมทางวิชาชีพ วิทยาศาสตร์ และเทคนิค": "professional",
    "กิจกรรมทางวิชาชีพ วิทยาศาสตร์ และเทคนิ": "professional",
    "การศึกษา": "education",
    "กิจกรรมด้านสุขภาพและงานสังคมสงเคราะห์": "health",
    "การขนส่ง และสถานที่เก็บสินค้า": "transport",
    "กิจกรรมอสังหาริมทรัพย์": "real_estate",
    "การผลิต": "manufacturing",
    "การขายส่ง และการขายปลีก การซ่อมยานยนต์": "wholesale_retail",
    "ที่พักแรมและบริการด้านอาหาร": "accom_food",
    "การก่อสร้าง": "construction",
    "เกษตรกรรม การป่าไม้ และการประมง": "agriculture",
}


def load_nso_lfs_industry_wages(local_drop_dir: Path) -> dict[str, list[dict[str, Any]]]:
    """
    Load official NSO Thailand quarterly Labour Force Survey average monthly wage by industry
    (catalog.nso.go.th table LFS_02_20545_18 saved to data/local_drop/nso_lfs_wage_industry.csv).
    Extracts strictly Whole Kingdom ('ทั่วประเทศ' / 'ทั่วราชอาณาจักร') published rows and converts
    Thai Buddhist Era years (พ.ศ. 2568 -> 2025) to international CE quarterly strings ('2025-Q1').
    Zero interpolation or regional averaging is performed for omitted quarters.
    """
    fpath = local_drop_dir / "nso_lfs_wage_industry.csv"
    if not fpath.exists():
        return {}

    by_key: dict[str, dict[str, float]] = {}
    with fpath.open("r", encoding="utf-8-sig", errors="replace") as fh:
        reader = csv.DictReader(fh)
        for row in reader:
            region = (row.get("REGION") or "").strip()
            if region not in ("ทั่วประเทศ", "ทั่วราชอาณาจักร"):
                continue
            ind_th = (row.get("INDUSTRY") or "").strip()
            key = _NSO_INDUSTRY_KEY_MAP.get(ind_th)
            if not key:
                continue
            yr_str = (row.get("YEAR") or "").strip()
            q_str = (row.get("QUARTER") or "").strip()
            val_str = (row.get("VALUE") or "").strip()
            if not yr_str or not q_str or not val_str:
                continue
            m_q = re.search(r"([1-4])", q_str)
            if not m_q:
                continue
            try:
                yr_int = int(yr_str)
                yr_ce = yr_int - 543 if yr_int > 2400 else yr_int
                val = float(val_str.replace(",", ""))
            except ValueError:
                continue
            if val <= 0:
                continue
            period = f"{yr_ce}-Q{m_q.group(1)}"
            by_key.setdefault(key, {})[period] = round(val, 2)

    return {
        k: [{"date": d, "value": pts[d]} for d in sorted(pts.keys())]
        for k, pts in by_key.items()
        if pts
    }


_NSO_EDUCATION_TIERS: list[tuple[str, str, str]] = [
    ("higher_academic", "Higher Education — Academic", "อุดมศึกษา สายวิชาการ"),
    ("post_secondary", "Higher Education — Vocational / Diploma", "อุดมศึกษา สายวิชาชีพ"),
    ("vocational", "Upper Secondary — Vocational", "มัธยมศึกษาตอนปลาย สายอาชีวศึกษา"),
    ("upper_secondary", "Upper Secondary — General", "มัธยมศึกษาตอนปลาย สายสามัญ"),
    ("lower_secondary", "Lower Secondary", "มัธยมศึกษาตอนต้น"),
    ("primary", "Primary Education", "ประถมศึกษา"),
    ("none", "No Formal Education", "ไม่มีการศึกษา"),
    ("below_primary", "Below Primary", "ต่ำกว่าประถมศึกษา"),
]


def load_nso_lfs_education_wages(local_drop_dir: Path) -> dict[str, Any] | None:
    """
    Load official NSO Thailand quarterly Labour Force Survey average monthly wage by education
    (catalog.nso.go.th table OS_02_0024_02 saved to data/local_drop/nso_lfs_wage_education.csv).
    Extracts strictly Whole Kingdom ('ทั่วประเทศ' / 'ทั่วราชอาณาจักร'), area='รวม', sex='รวม'
    across all 8 complete official NSO education tiers (2018-Q1 through 2026-Q3+).
    """
    fpath = local_drop_dir / "nso_lfs_wage_education.csv"
    if not fpath.exists():
        return None

    th_to_meta = {th: (key, en) for key, en, th in _NSO_EDUCATION_TIERS}
    by_key_period: dict[str, dict[str, float]] = {}

    with fpath.open("r", encoding="utf-8-sig", errors="replace") as fh:
        reader = csv.DictReader(fh)
        if not reader.fieldnames:
            return None
        year_col = reader.fieldnames[0]
        for row in reader:
            region = (row.get("region") or "").strip()
            area = (row.get("area") or "").strip()
            sex = (row.get("sex") or "").strip()
            if region not in ("ทั่วประเทศ", "ทั่วราชอาณาจักร") or area != "รวม" or sex != "รวม":
                continue
            edu_th = (row.get("level_of_edu") or "").strip()
            meta = th_to_meta.get(edu_th)
            if not meta:
                continue
            yr_str = (row.get(year_col) or "").strip()
            q_str = (row.get("quarter") or "").strip()
            val_str = (row.get("value") or "").strip()
            if not yr_str or not q_str or not val_str:
                continue
            m_q = re.search(r"([1-4])", q_str)
            if not m_q:
                continue
            try:
                yr_int = int(yr_str)
                yr_ce = yr_int - 543 if yr_int > 2400 else yr_int
                val = float(val_str.replace(",", ""))
            except ValueError:
                continue
            if val <= 0:
                continue
            period = f"{yr_ce}-Q{m_q.group(1)}"
            by_key_period.setdefault(meta[0], {})[period] = round(val, 2)

    if not by_key_period:
        return None

    all_periods = sorted({p for pmap in by_key_period.values() for p in pmap.keys()})
    latest_period = all_periods[-1]
    prev_yr_period = f"{int(latest_period[:4]) - 1}{latest_period[4:]}"

    levels = []
    for key, en_name, _th_name in _NSO_EDUCATION_TIERS:
        pmap = by_key_period.get(key)
        if not pmap or latest_period not in pmap:
            continue
        cur_val = pmap[latest_period]
        prev_val = pmap.get(prev_yr_period)
        yoy_pct = round(((cur_val - prev_val) / prev_val) * 100.0, 2) if (prev_val and prev_val > 0) else None
        levels.append({"code": key, "name": en_name, "value": cur_val, "yoyPct": yoy_pct})

    if not levels:
        return None
    levels.sort(key=lambda x: x["value"], reverse=True)

    return {
        "latestPeriod": latest_period,
        "levels": levels,
        "trendPeriods": all_periods,
        "byLevelPeriod": by_key_period,
    }


def _parse_xlsx_sheets(raw_bytes: bytes) -> dict[str, list[dict[str, str]]]:
    """Parse all sheets of an XLSX workbook into {sheet_name: [{col_letter: value}]} using stdlib only."""
    out: dict[str, list[dict[str, str]]] = {}
    ns = {
        "s": "http://schemas.openxmlformats.org/spreadsheetml/2006/main",
        "r": "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
    }
    with zipfile.ZipFile(io.BytesIO(raw_bytes)) as zf:
        wb = ET.fromstring(zf.read("xl/workbook.xml"))
        rels = ET.fromstring(zf.read("xl/_rels/workbook.xml.rels"))
        rid_to_target = {rel.attrib["Id"]: rel.attrib["Target"] for rel in rels}
        ss: list[str] = []
        if "xl/sharedStrings.xml" in zf.namelist():
            sroot = ET.fromstring(zf.read("xl/sharedStrings.xml"))
            for si in sroot.findall("s:si", ns):
                ss.append("".join(t.text or "" for t in si.findall(".//s:t", ns)))
        for sh in wb.findall(".//s:sheet", ns):
            name = sh.attrib["name"]
            rid = sh.attrib["{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id"]
            target = "xl/" + rid_to_target[rid].lstrip("/")
            if target.startswith("xl/xl/"):
                target = target[3:]
            if target not in zf.namelist():
                continue
            sxml = ET.fromstring(zf.read(target))
            rows_out: list[dict[str, str]] = []
            for r in sxml.findall(".//s:sheetData/s:row", ns):
                row_map: dict[str, str] = {}
                for c in r.findall("s:c", ns):
                    t = c.attrib.get("t")
                    v = c.find("s:v", ns)
                    if v is None or v.text is None:
                        continue
                    txt = ss[int(v.text)] if t == "s" else v.text
                    col = "".join(ch for ch in c.attrib["r"] if ch.isalpha())
                    if txt.strip():
                        row_map[col] = txt.strip()
                if row_map:
                    rows_out.append(row_map)
            out[name] = rows_out
    return out


_MOTS_REGION_HEADERS = {
    "South-East Asia": "South-East Asia",
    "North-East Asia": "East Asia",
    "East Asia": "East Asia",
    "South Asia": "South Asia",
    "Oceania": "Oceania",
    "Europe": "Europe",
    "America": "The Americas",
    "Americas": "The Americas",
    "The Americas": "The Americas",
    "Middle East": "Middle East",
    "Africa": "Africa",
}
_MOTS_SKIP_LABELS = {
    "Asia and the Pacific",
    "North-East Asia",
    "Central/Eastern Europe",
    "Western Europe",
    "Northern Europe",
    "Southern/Mediterranean Europe",
    "Southern/Medit. Europe",
    "Southern Europe",
    "East/Mediterranean Europe",
    "North America",
    "Central/South America",
    "Central America",
    "South America",
    "Caribbean",
    "Grand Total",
    "Total",
    "Country of",
    "Nationality",
    "Country",
    "of Nationality",
    "East Asia (incl. ASEAN)",
}


def _normalize_mots_country(label: str) -> str:
    clean_map = {
        "Hong Kong": "Hong Kong (China)",
        "Taiwan Province of China": "Taiwan",
        "Taiwan (China)": "Taiwan",
        "Korea": "South Korea",
        "Korea (Republic of)": "South Korea",
        "Russian Federation": "Russia",
        "USA": "United States",
        "The United States of America": "United States",
        "United States of America": "United States",
        "United State of America": "United States",
    }
    return clean_map.get(label, label)


def _discover_latest_mots_xlsx(category_url: str, fallback_url: str, keyword: str = "") -> str:
    """Discover the newest .xlsx link on a MOTS category page, falling back to a known verified URL."""
    try:
        html = http_get(category_url, timeout=15, retries=1)
        matches = re.findall(r'<a[^>]+href="([^"]+\.xlsx[^"]*)"[^>]*>(.*?)</a>', html, re.S | re.I)
        for u, txt in matches:
            clean = re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", txt)).strip()
            if not keyword or keyword.lower() in clean.lower():
                return u if u.startswith("http") else f"https://www.mots.go.th/{u.lstrip('/')}"
    except Exception:
        pass
    return fallback_url


def fetch_mots_tourism_analytics(local_drop_dir: Path) -> dict[str, Any] | None:
    """
    Fetch official Ministry of Tourism and Sports (MOTS) Thailand live Excel workbooks:
      1. 2026P International Tourist Arrivals by Nationality & Region (category/817)
      2. 2025 Tourism Receipts, Spend/Day, & Length of Stay by Nationality (category/836)
    Optionally merges local_drop CSVs for Port of Entry (mots_port_of_entry.csv) and
    Age/Gender Profile (mots_demographics.csv) when dropped by the user — zero estimates.
    """
    arrivals_url = _discover_latest_mots_xlsx(
        "https://www.mots.go.th/news/category/817",
        "https://www.mots.go.th/images/v2022_7f223ebc-5de1-4670-ba1e-f90f494bf43c.xlsx",
    )
    receipts_url = _discover_latest_mots_xlsx(
        "https://www.mots.go.th/news/category/836",
        "https://www.mots.go.th/images/v2022_5a7fbad7-1fcf-4410-a387-f29bb17486e2.xlsx",
        keyword="TOURISM RECEIPTS FROM INTERNATIONAL TOURIST ARRIVALS Q1",
    )

    arrivals_period = "Jan–Nov 2026P"
    total_arrivals = 0
    total_arrivals_yoy: float | None = None
    nationalities: list[dict[str, Any]] = []
    regions: list[dict[str, Any]] = []
    annual_arrivals_payload: dict[str, Any] | None = None
    quarterly_arrivals_payload: dict[str, Any] | None = None
    monthly_trend_payload: dict[str, Any] | None = None

    try:
        raw_arr = http_get_bytes(arrivals_url, timeout=25, retries=2)
        sheets = _parse_xlsx_sheets(raw_arr)
        first_rows = next(iter(sheets.values()), [])

        # Detect YTD and monthly column letters dynamically from header rows
        ytd_cur_col = "M"
        ytd_prev_col = "Y"
        cur_m_cols: list[tuple[str, str]] = []   # [(col_letter, '2026-01'), ...]
        prev_m_cols: list[tuple[str, str]] = []  # [(col_letter, '2025-01'), ...]
        month_abbr_to_num = {
            "JAN": "01", "FEB": "02", "MAR": "03", "APR": "04", "MAY": "05", "JUN": "06",
            "JUL": "07", "AUG": "08", "SEP": "09", "OCT": "10", "NOV": "11", "DEC": "12",
        }
        for r in first_rows[:8]:
            ytd_cols = [c for c, v in r.items() if "YTD" in v.upper()]
            if len(ytd_cols) >= 2:
                ytd_cur_col, ytd_prev_col = ytd_cols[0], ytd_cols[1]
                m_rng = re.search(r"\(([^)]+)\)", r[ytd_cur_col])
                if m_rng:
                    arrivals_period = f"{m_rng.group(1)} 2026P"
                # Collect monthly columns in sheet order before ytd_cur_col (2026) and between ytd_cur_col..ytd_prev_col (2025)
                def _col_idx(c: str) -> int:
                    n = 0
                    for ch in c:
                        n = n * 26 + (ord(ch.upper()) - 64)
                    return n
                cur_ytd_i = _col_idx(ytd_cur_col)
                prev_ytd_i = _col_idx(ytd_prev_col)
                for c, v in sorted(r.items(), key=lambda kv: _col_idx(kv[0])):
                    ci = _col_idx(c)
                    m_num = month_abbr_to_num.get(v.strip()[:3].upper())
                    if not m_num:
                        continue
                    if 1 < ci < cur_ytd_i:
                        cur_m_cols.append((c, f"2026-{m_num}"))
                    elif cur_ytd_i < ci < prev_ytd_i:
                        prev_m_cols.append((c, f"2025-{m_num}"))
                break

        # Build chronological monthly timeline (2025-01..2025-11, 2025-12=null if absent, 2026-01..2026-11)
        m_periods: list[str] = [p for _, p in prev_m_cols]
        has_dec_2025 = "2025-12" in m_periods
        if prev_m_cols and cur_m_cols and not has_dec_2025:
            m_periods.append("2025-12")
        m_periods.extend(p for _, p in cur_m_cols)

        def _extract_monthly_series(row_d: dict[str, str]) -> list[int | None]:
            out_m: list[int | None] = []
            for c, _ in prev_m_cols:
                try:
                    v = int(round(float(row_d.get(c, ""))))
                    out_m.append(v if v > 0 else None)
                except ValueError:
                    out_m.append(None)
            if prev_m_cols and cur_m_cols and not has_dec_2025:
                out_m.append(None)
            for c, _ in cur_m_cols:
                try:
                    v = int(round(float(row_d.get(c, ""))))
                    out_m.append(v if v > 0 else None)
                except ValueError:
                    out_m.append(None)
            return out_m

        cur_region = "East Asia"
        east_asia_sum = 0.0
        east_asia_prev = 0.0
        east_asia_monthly: list[int] = [0] * len(m_periods)
        east_asia_monthly_has: list[bool] = [False] * len(m_periods)
        region_rows: dict[str, tuple[float, float]] = {}
        monthly_total: list[int | None] = [None] * len(m_periods)
        monthly_by_nat: dict[str, list[int | None]] = {}
        monthly_by_reg: dict[str, list[int | None]] = {}

        for r in first_rows:
            label = re.sub(r"\s+", " ", r.get("A", "")).strip()
            if not label:
                continue
            if label == "Grand Total":
                try:
                    total_arrivals = int(round(float(r.get(ytd_cur_col, "0"))))
                    prev_tot = float(r.get(ytd_prev_col, "0"))
                    if prev_tot > 0:
                        total_arrivals_yoy = round(((total_arrivals - prev_tot) / prev_tot) * 100.0, 2)
                except ValueError:
                    pass
                if m_periods:
                    monthly_total = _extract_monthly_series(r)
                continue
            if label in _MOTS_REGION_HEADERS:
                cur_region = _MOTS_REGION_HEADERS[label]
                try:
                    val_cur = float(r.get(ytd_cur_col, "0"))
                    val_prev = float(r.get(ytd_prev_col, "0"))
                    if val_cur > 0:
                        region_rows[cur_region] = (val_cur, val_prev)
                        if m_periods:
                            monthly_by_reg[cur_region] = _extract_monthly_series(r)
                except ValueError:
                    pass
                continue
            if label in _MOTS_SKIP_LABELS or label.startswith("หมายเหตุ") or label.startswith("ที่มา") or label.startswith("จำนวน"):
                continue

            # MOTS lists East Asia countries (China, Japan, Korea, Hong Kong, Taiwan) directly after South-East Asia
            if label in ("China", "Hong Kong", "Japan", "Korea", "South Korea", "Taiwan", "Mongolia", "Macau"):
                cur_region = "East Asia"

            try:
                val_cur = float(r.get(ytd_cur_col, "0"))
                val_prev = float(r.get(ytd_prev_col, "0"))
            except ValueError:
                continue
            if val_cur <= 0:
                continue

            row_m = _extract_monthly_series(r) if m_periods else []
            if cur_region == "East Asia":
                east_asia_sum += val_cur
                east_asia_prev += val_prev
                for mi, mv in enumerate(row_m):
                    if mv is not None:
                        east_asia_monthly[mi] += mv
                        east_asia_monthly_has[mi] = True

            if not label.lower().startswith("other"):
                yoy = round(((val_cur - val_prev) / val_prev) * 100.0, 2) if val_prev > 0 else None
                norm_name = _normalize_mots_country(label)
                nationalities.append(
                    {
                        "code": re.sub(r"[^a-z0-9]+", "_", label.lower()).strip("_"),
                        "name": norm_name,
                        "region": cur_region,
                        "arrivals": int(round(val_cur)),
                        "sharePct": 0.0,
                        "yoyPct": yoy,
                    }
                )
                if row_m:
                    monthly_by_nat[norm_name] = row_m

        if east_asia_sum > 0 and "East Asia" not in region_rows:
            region_rows["East Asia"] = (east_asia_sum, east_asia_prev)
            if m_periods:
                monthly_by_reg["East Asia"] = [
                    east_asia_monthly[i] if east_asia_monthly_has[i] else None
                    for i in range(len(m_periods))
                ]

        # Backfill 2025-12 from MOTS full-year 2025P Arrivals workbook (cat/806) when missing from 2026P YTD sheet
        if "2025-12" in m_periods and not has_dec_2025:
            dec_idx = m_periods.index("2025-12")
            try:
                raw_2025 = http_get_bytes(
                    "https://www.mots.go.th/images/v2022_875a5789-3bcc-4700-bf55-b86fa7f1053c.xlsx",
                    timeout=20,
                    retries=1,
                )
                rows_2025 = next(iter(_parse_xlsx_sheets(raw_2025).values()), [])
                dec_col = "M"
                for r25 in rows_2025[:8]:
                    for c25, v25 in r25.items():
                        if v25.strip().upper().startswith("DEC"):
                            dec_col = c25
                            break
                cur_r25 = "East Asia"
                ea_dec = 0
                ea_dec_has = False
                for r25 in rows_2025:
                    lbl25 = re.sub(r"\s+", " ", r25.get("A", "")).strip()
                    if not lbl25:
                        continue
                    try:
                        dv = int(round(float(r25.get(dec_col, ""))))
                    except ValueError:
                        dv = 0
                    if lbl25 == "Grand Total":
                        if dv > 0:
                            monthly_total[dec_idx] = dv
                        continue
                    if lbl25 in _MOTS_REGION_HEADERS:
                        cur_r25 = _MOTS_REGION_HEADERS[lbl25]
                        if dv > 0 and cur_r25 in monthly_by_reg:
                            monthly_by_reg[cur_r25][dec_idx] = dv
                        continue
                    if lbl25 in _MOTS_SKIP_LABELS or lbl25.startswith("หมายเหตุ") or lbl25.startswith("ที่มา") or lbl25.startswith("จำนวน"):
                        continue
                    if lbl25 in ("China", "Hong Kong", "Japan", "Korea", "South Korea", "Taiwan", "Mongolia", "Macau"):
                        cur_r25 = "East Asia"
                    if dv <= 0:
                        continue
                    if cur_r25 == "East Asia":
                        ea_dec += dv
                        ea_dec_has = True
                    if not lbl25.lower().startswith("other"):
                        nm25 = _normalize_mots_country(lbl25)
                        if nm25 in monthly_by_nat:
                            monthly_by_nat[nm25][dec_idx] = dv
                if ea_dec_has and "East Asia" in monthly_by_reg:
                    monthly_by_reg["East Asia"][dec_idx] = ea_dec
            except Exception as exc_d:
                print(f"  [WARN] MOTS 2025-12 backfill failed: {exc_d}")

        denom = float(total_arrivals or sum(n["arrivals"] for n in nationalities) or 1)
        for n in nationalities:
            n["sharePct"] = round((n["arrivals"] / denom) * 100.0, 2)
        nationalities.sort(key=lambda x: x["arrivals"], reverse=True)
        nationalities = nationalities[:18]
        monthly_trend_payload = (
            {
                "periods": m_periods,
                "total": monthly_total,
                "byNationality": {
                    n["name"]: monthly_by_nat[n["name"]]
                    for n in nationalities
                    if n["name"] in monthly_by_nat
                },
                "byRegion": monthly_by_reg,
            }
            if m_periods
            else None
        )

        for reg_name, (vc, vp) in region_rows.items():
            regions.append(
                {
                    "region": reg_name,
                    "arrivals": int(round(vc)),
                    "sharePct": round((vc / denom) * 100.0, 2),
                    "yoyPct": round(((vc - vp) / vp) * 100.0, 2) if vp > 0 else None,
                }
            )
        regions.sort(key=lambda x: x["arrivals"], reverse=True)
    except Exception as exc:
        print(f"  [WARN] MOTS 2026P Arrivals XLSX fetch failed: {exc}")

    # 2. Fetch MOTS 2022–2025 Tourism Receipts by Nationality (Q1–Q4 summary + 16-quarter trend)
    spending_payload: dict[str, Any] | None = None
    try:
        raw_rec = http_get_bytes(receipts_url, timeout=25, retries=2)
        rec_sheets = _parse_xlsx_sheets(raw_rec)
        q14_rows = rec_sheets.get("Q1-Q4") or rec_sheets.get("Q1_Q4") or list(rec_sheets.values())[-1]

        def _parse_mots_receipts_sheet(rows: list[dict[str, str]]) -> tuple[dict[str, Any], dict[str, dict[str, Any]]]:
            cur_reg = "East Asia"
            gt: dict[str, Any] = {"receiptsBn": None, "spendTrip": None, "spendDay": None, "los": None}
            by_nat: dict[str, dict[str, Any]] = {}
            for r in rows:
                label = re.sub(r"\s+", " ", r.get("A", "")).strip()
                if not label:
                    continue
                if label.lower() == "grand total":
                    try:
                        arr_gt = float(r.get("B", "0"))
                        los_gt = round(float(r.get("C", "0")), 2)
                        day_gt = round(float(r.get("D", "0")), 0)
                        rec_mn_gt = float(r.get("F", "0"))
                        gt = {
                            "receiptsBn": round(rec_mn_gt / 1000.0, 2) if rec_mn_gt > 0 else None,
                            "spendTrip": round((rec_mn_gt * 1_000_000.0) / arr_gt, 0) if (arr_gt > 0 and rec_mn_gt > 0) else None,
                            "spendDay": day_gt if day_gt > 0 else None,
                            "los": los_gt if los_gt > 0 else None,
                        }
                    except ValueError:
                        pass
                    continue
                if label in _MOTS_REGION_HEADERS:
                    cur_reg = _MOTS_REGION_HEADERS[label]
                    continue
                if label in _MOTS_SKIP_LABELS or label.startswith("Note") or label.startswith("TOURISM") or label.startswith("JANUARY") or label.startswith("January"):
                    continue
                if label in ("China", "Hong Kong", "Japan", "Korea", "South Korea", "Taiwan"):
                    cur_reg = "East Asia"
                if label.lower().startswith("other"):
                    continue
                try:
                    arr_v = int(round(float(r.get("B", "0"))))
                    los_v = round(float(r.get("C", "0")), 2)
                    day_v = round(float(r.get("D", "0")), 0)
                    rec_mn = float(r.get("F", "0"))
                except ValueError:
                    continue
                if arr_v <= 0 or rec_mn <= 0:
                    continue
                nat = _normalize_mots_country(label)
                by_nat[nat] = {
                    "nationality": nat,
                    "region": cur_reg,
                    "arrivals": arr_v,
                    "totalReceiptsThbBn": round(rec_mn / 1000.0, 2),
                    "sharePct": 0.0,
                    "avgSpendPerTripThb": round((rec_mn * 1_000_000.0) / arr_v, 0),
                    "avgSpendPerDayThb": day_v,
                    "avgLengthOfStayDays": los_v,
                }
            return gt, by_nat

        gt_2025, by_nat_2025 = _parse_mots_receipts_sheet(q14_rows)
        spend_items = list(by_nat_2025.values())

        if spend_items:
            tot_receipts_bn = gt_2025["receiptsBn"] or sum(x["totalReceiptsThbBn"] for x in spend_items)
            for it in spend_items:
                it["sharePct"] = round((it["totalReceiptsThbBn"] / tot_receipts_bn) * 100.0, 2) if tot_receipts_bn > 0 else 0.0
            spend_items.sort(key=lambda x: x["totalReceiptsThbBn"], reverse=True)
            top18_items = spend_items[:18]
            tracked_nats = [x["nationality"] for x in top18_items]

            # Load archived 2015-2024 official MOTS cache if present, then append live 2025
            hist_cache_path = local_drop_dir / "mots_historical_cache.json"
            hist_cache: dict[str, Any] = {}
            if hist_cache_path.exists():
                try:
                    hist_cache = json.loads(hist_cache_path.read_text(encoding="utf-8"))
                except Exception:
                    hist_cache = {}

            # Parse 2025 annual & quarterly from live rec_sheets
            def _parse_2025_with_reg(rows_25: list[dict[str, str]]) -> tuple[dict[str, Any], dict[str, Any], dict[str, int]]:
                g25, n25 = _parse_mots_receipts_sheet(rows_25)
                r25: dict[str, int] = {}
                ea_sum = 0
                ea_set = {"China", "Hong Kong (China)", "Japan", "South Korea", "Taiwan", "Mongolia", "Macau"}
                for rr in rows_25:
                    l = re.sub(r"\s+", " ", rr.get("A", "")).strip()
                    if l in _MOTS_REGION_HEADERS:
                        try:
                            rv = int(round(float(rr.get("B", "0"))))
                            if rv > 0:
                                r25[_MOTS_REGION_HEADERS[l]] = rv
                        except ValueError:
                            pass
                for nk, nv in n25.items():
                    if nk in ea_set:
                        ea_sum += nv["arrivals"]
                if ea_sum > 0:
                    r25["East Asia"] = ea_sum
                # Add arrivals to grand total
                for rr in rows_25:
                    if re.sub(r"\s+", " ", rr.get("A", "")).strip().lower() == "grand total":
                        try:
                            g25["arrivals"] = int(round(float(rr.get("B", "0"))))
                        except ValueError:
                            pass
                        break
                # Convert n25 entries to compact cache shape
                n25_compact = {
                    k: {
                        "arrivals": v["arrivals"],
                        "receiptsBn": v["totalReceiptsThbBn"],
                        "spendTrip": v["avgSpendPerTripThb"],
                        "spendDay": v["avgSpendPerDayThb"],
                        "los": v["avgLengthOfStayDays"],
                    }
                    for k, v in n25.items()
                }
                return g25, n25_compact, r25

            annual_map: dict[str, Any] = dict(hist_cache.get("annual", {}))
            g25_a, n25_a, r25_a = _parse_2025_with_reg(q14_rows)
            annual_map["2025"] = {"gt": g25_a, "byNat": n25_a, "byReg": r25_a}

            quarterly_map: dict[str, Any] = dict(hist_cache.get("quarterly", {}))
            for q_name in ("Q1", "Q2", "Q3", "Q4"):
                q_rows = rec_sheets.get(q_name)
                if q_rows:
                    qg, qn, qr = _parse_2025_with_reg(q_rows)
                    if qn:
                        quarterly_map[f"2025-{q_name}"] = {"gt": qg, "byNat": qn, "byReg": qr}

            def _build_spend_trend(period_map: dict[str, Any]) -> dict[str, Any] | None:
                pers = sorted(period_map.keys())
                if not pers:
                    return None
                af = {"receiptsThbBn": [], "avgSpendPerTripThb": [], "avgSpendPerDayThb": [], "avgLengthOfStayDays": []}
                bn = {
                    nat: {"receiptsThbBn": [], "avgSpendPerTripThb": [], "avgSpendPerDayThb": [], "avgLengthOfStayDays": []}
                    for nat in tracked_nats
                }
                for per in pers:
                    gt_p = period_map[per].get("gt", {})
                    af["receiptsThbBn"].append(gt_p.get("receiptsBn"))
                    af["avgSpendPerTripThb"].append(gt_p.get("spendTrip"))
                    af["avgSpendPerDayThb"].append(gt_p.get("spendDay"))
                    af["avgLengthOfStayDays"].append(gt_p.get("los"))
                    nats_p = period_map[per].get("byNat", {})
                    for nat in tracked_nats:
                        e = nats_p.get(nat)
                        bn[nat]["receiptsThbBn"].append(e.get("receiptsBn") if e else None)
                        bn[nat]["avgSpendPerTripThb"].append(e.get("spendTrip") if e else None)
                        bn[nat]["avgSpendPerDayThb"].append(e.get("spendDay") if e else None)
                        bn[nat]["avgLengthOfStayDays"].append(e.get("los") if e else None)
                return {"periods": pers, "allForeigners": af, "byNationality": bn}

            spending_annual_trend = _build_spend_trend(annual_map)
            spending_quarterly_trend = _build_spend_trend(quarterly_map)

            spending_payload = {
                "latestPeriod": "2025 (Q1–Q4)",
                "sourceName": "Ministry of Tourism and Sports (MOTS Thailand)",
                "totalReceiptsThbBn": round(tot_receipts_bn, 2),
                "avgSpendPerDayThb": gt_2025["spendDay"] or 0.0,
                "avgLengthOfStayDays": gt_2025["los"] or 0.0,
                "items": top18_items,
                "annualTrend": spending_annual_trend,
                "quarterlyTrend": spending_quarterly_trend,
            }

            # Also build Arrivals Annual (2015-2025), Quarterly (2020-Q1-2026-Q3), and prepend 2024 Monthly (2024-01-2026-11)
            arr_nats = [n["name"] for n in nationalities]
            arr_regs = [r["region"] for r in regions]
            a_pers = sorted(annual_map.keys())
            if a_pers:
                annual_arrivals_payload = {
                    "periods": a_pers,
                    "total": [annual_map[p].get("gt", {}).get("arrivals") for p in a_pers],
                    "byNationality": {
                        nat: [annual_map[p].get("byNat", {}).get(nat, {}).get("arrivals") for p in a_pers]
                        for nat in arr_nats
                    },
                    "byRegion": {
                        reg: [annual_map[p].get("byReg", {}).get(reg) for p in a_pers]
                        for reg in arr_regs
                    },
                }

            # Build Quarterly Arrivals: 2020-Q1..2025-Q4 + 2026-Q1/Q2/Q3 summed from official monthly_trend_payload
            q_arr_map = dict(quarterly_map)
            if monthly_trend_payload:
                mp_list = monthly_trend_payload["periods"]
                for q_i, q_months in [(1, ["2026-01", "2026-02", "2026-03"]), (2, ["2026-04", "2026-05", "2026-06"]), (3, ["2026-07", "2026-08", "2026-09"]), (4, ["2026-10", "2026-11", "2026-12"])]:
                    if all(m in mp_list for m in q_months):
                        idxs = [mp_list.index(m) for m in q_months]
                        tot_vals = [monthly_trend_payload["total"][i] for i in idxs]
                        q_tot = sum(tot_vals) if all(v is not None for v in tot_vals) else None
                        q_bn = {}
                        for nat in arr_nats:
                            s_arr = monthly_trend_payload["byNationality"].get(nat)
                            if s_arr:
                                vs = [s_arr[i] for i in idxs]
                                if all(v is not None for v in vs):
                                    q_bn[nat] = {"arrivals": sum(vs)}
                        q_br = {}
                        for reg in arr_regs:
                            s_reg = monthly_trend_payload["byRegion"].get(reg)
                            if s_reg:
                                vs = [s_reg[i] for i in idxs]
                                if all(v is not None for v in vs):
                                    q_br[reg] = sum(vs)
                        q_arr_map[f"2026-Q{q_i}"] = {"gt": {"arrivals": q_tot}, "byNat": q_bn, "byReg": q_br}

            q_pers = sorted(q_arr_map.keys())
            if q_pers:
                quarterly_arrivals_payload = {
                    "periods": q_pers,
                    "total": [q_arr_map[p].get("gt", {}).get("arrivals") for p in q_pers],
                    "byNationality": {
                        nat: [q_arr_map[p].get("byNat", {}).get(nat, {}).get("arrivals") for p in q_pers]
                        for nat in arr_nats
                    },
                    "byRegion": {
                        reg: [q_arr_map[p].get("byReg", {}).get(reg) for p in q_pers]
                        for reg in arr_regs
                    },
                }

            # Prepend 2024-01..2024-12 from cache to monthly_trend_payload -> 35 consecutive months (2024-01..2026-11)
            m24 = hist_cache.get("monthly2024")
            if m24 and monthly_trend_payload and not monthly_trend_payload["periods"][0].startswith("2024-"):
                m24_pers = sorted(m24.keys())
                monthly_trend_payload = {
                    "periods": m24_pers + monthly_trend_payload["periods"],
                    "total": [m24[m].get("total") for m in m24_pers] + monthly_trend_payload["total"],
                    "byNationality": {
                        nat: [m24[m].get("byNat", {}).get(nat) for m in m24_pers] + monthly_trend_payload["byNationality"][nat]
                        for nat in monthly_trend_payload["byNationality"]
                    },
                    "byRegion": {
                        reg: [m24[m].get("byReg", {}).get(reg) for m in m24_pers] + monthly_trend_payload["byRegion"][reg]
                        for reg in monthly_trend_payload["byRegion"]
                    },
                }
    except Exception as exc:
        print(f"  [WARN] MOTS 2025 Receipts XLSX fetch failed: {exc}")

    # 3. Optional local CSV drops for Port of Entry (supports single-year or multi-year AOT trend) & Demographics
    ports_payload: dict[str, Any] | None = None
    ports_path = local_drop_dir / "mots_port_of_entry.csv"
    if ports_path.exists():
        rows_by_period: dict[str, list[dict[str, Any]]] = {}
        with ports_path.open("r", encoding="utf-8-sig", errors="replace") as fh:
            clean_lines = [ln for ln in fh if ln.strip() and not ln.lstrip().startswith("#")]
            if len(clean_lines) >= 2:
                for row in csv.DictReader(io.StringIO("".join(clean_lines))):
                    mode = (row.get("mode") or "").strip().lower()
                    if mode not in ("air", "land", "sea"):
                        continue
                    try:
                        arr = int(round(float((row.get("arrivals") or "0").replace(",", ""))))
                    except ValueError:
                        continue
                    if arr <= 0:
                        continue
                    per = (row.get("period") or arrivals_period).strip()
                    yoy_raw = (row.get("yoy_pct") or "").strip()
                    yoy_v = float(yoy_raw) if yoy_raw else None
                    item: dict[str, Any] = {
                        "code": (row.get("code") or "").strip(),
                        "name": (row.get("name") or "").strip(),
                        "mode": mode,
                        "arrivals": arr,
                        "sharePct": 0.0,
                        "yoyPct": yoy_v,
                    }
                    bc = (row.get("border_country") or "").strip()
                    if bc:
                        item["borderCountry"] = bc
                    rows_by_period.setdefault(per, []).append(item)
        if rows_by_period:
            sorted_periods = sorted(rows_by_period.keys())
            latest_p = sorted_periods[-1]
            airports, lands, seas = [], [], []
            mode_totals = {"air": 0.0, "land": 0.0, "sea": 0.0}
            for it in rows_by_period[latest_p]:
                mode_totals[it["mode"]] += it["arrivals"]
                if it["mode"] == "air":
                    airports.append(it)
                elif it["mode"] == "land":
                    lands.append(it)
                else:
                    seas.append(it)
            tot_p = sum(mode_totals.values())
            if tot_p > 0:
                for lst in (airports, lands, seas):
                    for it in lst:
                        it["sharePct"] = round((it["arrivals"] / tot_p) * 100.0, 2)
                    lst.sort(key=lambda x: x["arrivals"], reverse=True)
                annual_trend = None
                if len(sorted_periods) >= 2:
                    ap_codes = [a["code"] for a in airports]
                    by_ap: dict[str, list[int | None]] = {c: [] for c in ap_codes}
                    tot_ap: list[int | None] = []
                    for per in sorted_periods:
                        ap_map = {r["code"]: r["arrivals"] for r in rows_by_period[per] if r["mode"] == "air"}
                        tot_ap.append(sum(ap_map.values()) if ap_map else None)
                        for c in ap_codes:
                            by_ap[c].append(ap_map.get(c))
                    annual_trend = {
                        "periods": sorted_periods,
                        "total": tot_ap,
                        "byAirport": by_ap,
                    }

                monthly_trend = None
                quarterly_trend = None
                aot_monthly_path = local_drop_dir / "aot_monthly_international.csv"
                if aot_monthly_path.exists():
                    ap_codes = [a["code"] for a in airports]
                    m_periods: list[str] = []
                    m_tot: list[int | None] = []
                    m_by_ap: dict[str, list[int | None]] = {c: [] for c in ap_codes}
                    q_acc: dict[str, dict[str, int]] = {}
                    with aot_monthly_path.open("r", encoding="utf-8-sig", errors="replace") as mfh:
                        m_lines = [ln for ln in mfh if ln.strip() and not ln.lstrip().startswith("#")]
                        if len(m_lines) >= 2:
                            for mrow in csv.DictReader(io.StringIO("".join(m_lines))):
                                ym = (mrow.get("month") or "").strip()
                                if not re.match(r"^\d{4}-\d{2}$", ym):
                                    continue
                                m_periods.append(ym)
                                yr_s, mm_s = ym.split("-")
                                q_key = f"{yr_s}-Q{(int(mm_s) - 1) // 3 + 1}"
                                q_acc.setdefault(q_key, {c: 0 for c in ap_codes})
                                row_sum = 0
                                for c in ap_codes:
                                    try:
                                        v = int(round(float((mrow.get(c) or "0").replace(",", ""))))
                                    except ValueError:
                                        v = 0
                                    m_by_ap[c].append(v)
                                    q_acc[q_key][c] += v
                                    row_sum += v
                                m_tot.append(row_sum)
                    if m_periods:
                        monthly_trend = {
                            "periods": m_periods,
                            "total": m_tot,
                            "byAirport": m_by_ap,
                        }
                        q_periods = sorted(q_acc.keys())
                        quarterly_trend = {
                            "periods": q_periods,
                            "total": [sum(q_acc[q].values()) for q in q_periods],
                            "byAirport": {c: [q_acc[q][c] for q in q_periods] for c in ap_codes},
                        }

                ports_payload = {
                    "latestPeriod": latest_p,
                    "sourceName": "Airports of Thailand (AOT) — Air Transport Statistics",
                    "modeSummary": [
                        {"mode": m, "arrivals": int(round(v)), "sharePct": round((v / tot_p) * 100.0, 2), "yoyPct": None}
                        for m, v in mode_totals.items()
                    ],
                    "airports": airports,
                    "landBorders": lands,
                    "seaports": seas,
                    "annualTrend": annual_trend,
                    "quarterlyTrend": quarterly_trend,
                    "monthlyTrend": monthly_trend,
                }

    demo_payload: dict[str, Any] | None = None
    demo_path = local_drop_dir / "mots_demographics.csv"
    if demo_path.exists():
        male_pct, female_pct = 0.0, 0.0
        age_groups = []
        latest_d = ""
        with demo_path.open("r", encoding="utf-8-sig", errors="replace") as fh:
            clean_lines = [ln for ln in fh if ln.strip() and not ln.lstrip().startswith("#")]
            if len(clean_lines) >= 2:
                for row in csv.DictReader(io.StringIO("".join(clean_lines))):
                    kind = (row.get("type") or "").strip().lower()
                    lbl = (row.get("label") or "").strip()
                    latest_d = (row.get("period") or latest_d).strip()
                    try:
                        pct = float((row.get("share_pct") or "0").replace(",", ""))
                    except ValueError:
                        continue
                    if kind == "gender":
                        if lbl.lower().startswith("m"):
                            male_pct = pct
                        elif lbl.lower().startswith("f"):
                            female_pct = pct
                    elif kind == "age":
                        arr_s = (row.get("arrivals") or "").strip()
                        age_groups.append(
                            {
                                "group": lbl,
                                "sharePct": pct,
                                **({"arrivals": int(round(float(arr_s.replace(",", ""))))} if arr_s else {}),
                            }
                        )
        if age_groups or (male_pct > 0 and female_pct > 0):
            demo_payload = {
                "latestPeriod": latest_d or "2025",
                "malePct": male_pct,
                "femalePct": female_pct,
                "ageGroups": age_groups,
            }

    if not nationalities and not spending_payload and not ports_payload:
        return None

    return {
        "arrivalsPeriod": arrivals_period,
        "arrivalsSourceName": "Ministry of Tourism and Sports (MOTS Thailand)",
        "origin": "Cloud API",
        "totalArrivals": total_arrivals,
        "totalArrivalsYoyPct": total_arrivals_yoy,
        "byNationality": nationalities,
        "byRegion": regions,
        "annualTrend": annual_arrivals_payload,
        "quarterlyTrend": quarterly_arrivals_payload,
        "monthlyTrend": monthly_trend_payload,
        "demographics": demo_payload,
        "portsOfEntry": ports_payload,
        "spending": spending_payload,
    }


_NSO_QRS_ACTIVITY_MAP: dict[str, tuple[str, str]] = {
    "การบริการอาหารและเครื่องดื่ม": ("food_beverage", "Food & Beverage Services"),
    "การขายปลีก": ("retail_trade", "Retail Trade"),
    "ที่พักแรม": ("accommodation", "Accommodation & Hotels"),
    "การซ่อมของใช้ส่วนบุคคลและของใช้ในครัวเรือน และกิจกรรมการบริการส่วนบุคคลอื่นๆ": ("personal_services", "Personal Services & Repair"),
    "กิจกรรมการสร้างสรรค์ศิลปะและความบันเทิง การพนันและการเสี่ยงโชค การกีฬา และนันทนาการ": ("arts_entertainment", "Arts, Entertainment & Recreation"),
    "การผลิตภาพยนตร์ วีดิทัศน์ และรายการโทรทัศน์ การบันทึกเสียงลงบนสื่อ การออกอากาศทางวิทยุกระจายเสียง การจัดผังรายการและการแพร่ภาพกระจายเสียงทางโทรทัศน์ และกิจกรรมสำนักข่าว": ("media_broadcast", "Film, Media & Broadcasting"),
    "การให้เช่าของใช้ส่วนบุคคลและของใช้ในครัวเรือน และกิจกรรมการคัดเลือกนักแสดงภาพยนตร์ โทรทัศน์ และการแสดงอื่นๆ": ("rental_leasing", "Personal & Household Rental"),
}


def load_nso_restaurant_analytics(local_drop_dir: Path) -> dict[str, Any] | None:
    """
    Load official NSO Thailand Quarterly Sales Survey Receipts & Establishments by service/retail type
    from data/local_drop/QRS_ADD_0504_14_0013_01.csv (or nso_qrs_receipts.csv) and
    data/local_drop/QRS_ADD_0504_14_0012_01.csv (or nso_qrs_establishments.csv).
    Converts TOTAL_RECEIPTS from Thousand THB ('พันบาท') to THB Millions (÷ 1,000).
    Returns None cleanly if neither CSV is present (zero fabricated data).
    """
    rec_path = next(
        (p for p in [local_drop_dir / "QRS_ADD_0504_14_0013_01.csv", local_drop_dir / "nso_qrs_receipts.csv"] if p.exists()),
        None,
    )
    est_path = next(
        (p for p in [local_drop_dir / "QRS_ADD_0504_14_0012_01.csv", local_drop_dir / "nso_qrs_establishments.csv"] if p.exists()),
        None,
    )
    if not rec_path and not est_path:
        return None

    def _parse_qrs_csv(fpath: Path | None, is_receipts: bool) -> dict[str, dict[str, float]]:
        if not fpath or not fpath.exists():
            return {}
        out: dict[str, dict[str, float]] = {}
        with fpath.open("r", encoding="utf-8-sig", errors="replace") as fh:
            reader = csv.DictReader(fh)
            if not reader.fieldnames:
                return {}
            cols = {c.lower().strip(): c for c in reader.fieldnames}
            yr_col = cols.get("year") or reader.fieldnames[0]
            q_col = cols.get("qtr") or cols.get("quarter")
            act_col = cols.get("industry_tsic") or cols.get("activity") or cols.get("industry") or reader.fieldnames[2]
            val_col = cols.get("total_receipts") or cols.get("total") or cols.get("value") or reader.fieldnames[3]
            unit_col = cols.get("unit")
            for row in reader:
                act_th = (row.get(act_col) or "").strip()
                if not act_th or act_th == "รวม":
                    continue
                meta = _NSO_QRS_ACTIVITY_MAP.get(act_th)
                code = meta[0] if meta else f"qrs_{abs(hash(act_th)) % 10000}"
                yr_s = (row.get(yr_col) or "").strip()
                q_s = (row.get(q_col) or "").strip() if q_col else ""
                v_s = (row.get(val_col) or "").strip().replace(",", "")
                unit_s = (row.get(unit_col) or "").strip() if unit_col else ""
                if not yr_s or not v_s:
                    continue
                try:
                    m_yr = re.search(r"\d{4}", yr_s)
                    if not m_yr:
                        continue
                    yr_i = int(m_yr.group(0))
                    yr_ce = yr_i - 543 if yr_i > 2400 else yr_i
                    val = float(v_s)
                except Exception:
                    continue
                if val <= 0:
                    continue
                # Convert Thousand THB ('พันบาท') -> THB Millions
                if is_receipts and "พันบาท" in unit_s:
                    val = val / 1000.0
                m_q = re.search(r"([1-4])", q_s)
                period = f"{yr_ce}-Q{m_q.group(1)}" if m_q else str(yr_ce)
                out.setdefault(code, {})[period] = round(val, 2)
        return out

    code_to_en = {code: en for code, en in _NSO_QRS_ACTIVITY_MAP.values()}
    rec_map = _parse_qrs_csv(rec_path, is_receipts=True)
    est_map = _parse_qrs_csv(est_path, is_receipts=False)
    all_codes = sorted(set(rec_map.keys()) | set(est_map.keys()))
    all_periods = sorted(
        {p for d in list(rec_map.values()) + list(est_map.values()) for p in d.keys()}
    )
    if not all_codes or not all_periods:
        return None

    latest_p = all_periods[-1]
    prev_yr_p = f"{int(latest_p[:4]) - 1}{latest_p[4:]}"

    by_type = []
    for code in all_codes:
        rm = rec_map.get(code, {})
        em = est_map.get(code, {})
        rv = rm.get(latest_p)
        rp = rm.get(prev_yr_p)
        ev = em.get(latest_p)
        ep = em.get(prev_yr_p)
        by_type.append(
            {
                "code": code,
                "name": code_to_en.get(code, code),
                "receiptsThbMn": rv,
                "receiptsYoyPct": round(((rv - rp) / rp) * 100.0, 2) if (rv is not None and rp and rp > 0) else None,
                "establishments": int(round(ev)) if ev is not None else None,
                "establishmentsYoyPct": round(((ev - ep) / ep) * 100.0, 2) if (ev is not None and ep and ep > 0) else None,
            }
        )

    by_type.sort(key=lambda x: (x["receiptsThbMn"] or 0.0, x["establishments"] or 0), reverse=True)
    fb_row = next((x for x in by_type if x["code"] == "food_beverage"), None)
    tot_rec = fb_row["receiptsThbMn"] if (fb_row and fb_row["receiptsThbMn"] is not None) else sum(x["receiptsThbMn"] for x in by_type if x["receiptsThbMn"] is not None)
    tot_est = fb_row["establishments"] if (fb_row and fb_row["establishments"] is not None) else sum(x["establishments"] for x in by_type if x["establishments"] is not None)
    fb_sub = _load_nso_fb_subcategories(local_drop_dir)
    return {
        "latestPeriod": latest_p,
        "sourceName": "National Statistical Office (NSO Thailand) — Quarterly Sales Survey",
        "origin": "Local ETL",
        "totalReceiptsThbMn": round(tot_rec, 2) if tot_rec is not None else None,
        "totalEstablishments": int(tot_est) if tot_est is not None else None,
        "byType": by_type,
        "trendPeriods": all_periods,
        "receiptsByTypePeriod": rec_map,
        "establishmentsByTypePeriod": est_map,
        "fbSubCategories": fb_sub,
    }


_TSIC_56_LABELS: dict[str, tuple[str, str]] = {
    "56101": ("Restaurants & Eateries", "ภัตตาคารและร้านอาหาร"),
    "56102": ("Street & Market Food Stalls", "แผงลอยและตลาดอาหาร"),
    "56103": ("Mobile Food Services", "ร้านอาหารแบบเคลื่อนที่"),
    "56210": ("Event Catering", "บริการจัดเลี้ยงนอกสถานที่"),
    "56291": ("Transport & Airline Catering", "บริการอาหารสำหรับธุรกิจขนส่ง"),
    "56292": ("Canteens", "การดำเนินงานของโรงอาหาร"),
    "56299": ("Other Food Services n.e.c.", "บริการอาหารประเภทอื่นๆ"),
    "56301": ("Bars & Pubs (Alcoholic)", "บาร์และร้านเครื่องดื่มแอลกอฮอล์"),
    "56302": ("Cafés & Coffee Shops (Non-Alcoholic)", "คาเฟ่และร้านเครื่องดื่มไม่มีแอลกอฮอล์"),
}


def _load_nso_fb_subcategories(local_drop_dir: Path) -> dict[str, Any] | None:
    """
    Parse official 5-digit TSIC Division 56 F&B sub-categories from:
      - NSO Business Trade & Services Survey (BTSS): NS_14_20737_TSIC.csv (receipts) & NS_14_20733_TSIC.csv (establishments)
      - NSO Business & Industrial Census (2022): BUSS_ADD_0504_14_0007_02.csv (receipts) & BUSS_ADD_0504_14_0003_02.csv (establishments)
    Combines them into a unified multi-year official time series (2014, 2016, 2018, 2020, 2022, 2024).
    Strictly real official data only; returns None if no files exist.
    """
    btss_rec = local_drop_dir / "NS_14_20737_TSIC.csv"
    btss_est = local_drop_dir / "NS_14_20733_TSIC.csv"
    bic_rec = local_drop_dir / "BUSS_ADD_0504_14_0007_02.csv"
    bic_est = local_drop_dir / "BUSS_ADD_0504_14_0003_02.csv"
    if not any(p.exists() for p in [btss_rec, btss_est, bic_rec, bic_est]):
        return None

    # year -> code -> value
    rec_by_yr: dict[str, dict[str, float]] = {}
    est_by_yr: dict[str, dict[str, float]] = {}
    raw_th_desc: dict[str, str] = {}

    def _parse_tsic56_file(fpath: Path, target: dict[str, dict[str, float]], is_receipts: bool, fixed_year: str | None = None) -> None:
        if not fpath.exists():
            return
        with fpath.open("r", encoding="utf-8-sig", errors="replace") as fh:
            reader = csv.DictReader(fh)
            if not reader.fieldnames:
                return
            for row in reader:
                if fixed_year:
                    yr_ce = fixed_year
                    code = (row.get("TSIC_CODE") or "").strip()
                    desc = (row.get("ECONOMIC_TSIC") or "").strip()
                else:
                    yr_s = (row.get("YR") or row.get("YEAR") or "").strip()
                    m_yr = re.search(r"\d{4}", yr_s)
                    if not m_yr:
                        continue
                    yr_i = int(m_yr.group(0))
                    yr_ce = str(yr_i - 543 if yr_i > 2400 else yr_i)
                    tsic_raw = (row.get("ECONOMIC_TSIC") or "").strip()
                    m_code = re.match(r"^(56\d{3})\b\s*(.*)$", tsic_raw)
                    if not m_code:
                        continue
                    code = m_code.group(1)
                    desc = m_code.group(2).strip()
                if not (code.startswith("56") and len(code) == 5):
                    continue
                val_s = (
                    (row.get("TOTAL_RECEIPTS") if is_receipts else row.get("TOTAL"))
                    or ""
                ).strip().replace(",", "")
                unit_s = (row.get("UNIT") or "").strip()
                if not val_s:
                    continue
                try:
                    val = float(val_s)
                except Exception:
                    continue
                if val <= 0:
                    continue
                if is_receipts and "พันบาท" in unit_s:
                    val = val / 1000.0  # Thousand THB -> THB Millions
                elif is_receipts and "บาท" in unit_s and "ล้าน" not in unit_s:
                    val = val / 1_000_000.0
                target.setdefault(yr_ce, {})[code] = round(val, 2)
                if desc and code not in raw_th_desc:
                    raw_th_desc[code] = desc

    _parse_tsic56_file(btss_rec, rec_by_yr, is_receipts=True)
    _parse_tsic56_file(btss_est, est_by_yr, is_receipts=False)
    _parse_tsic56_file(bic_rec, rec_by_yr, is_receipts=True, fixed_year="2022")
    _parse_tsic56_file(bic_est, est_by_yr, is_receipts=False, fixed_year="2022")

    years = sorted(set(rec_by_yr.keys()) | set(est_by_yr.keys()))
    if not years:
        return None

    by_year: dict[str, Any] = {}
    for idx, yr in enumerate(years):
        prev_yr = years[idx - 1] if idx > 0 else None
        rm = rec_by_yr.get(yr, {})
        em = est_by_yr.get(yr, {})
        prm = rec_by_yr.get(prev_yr, {}) if prev_yr else {}
        pem = est_by_yr.get(prev_yr, {}) if prev_yr else {}

        codes = sorted(set(rm.keys()) | set(em.keys()))
        tot_rec = sum(rm.values()) if rm else None
        tot_est = sum(em.values()) if em else None

        items = []
        for code in codes:
            rv = rm.get(code)
            rp = prm.get(code)
            ev = em.get(code)
            ep = pem.get(code)
            en_name, th_name = _TSIC_56_LABELS.get(code, (f"TSIC {code}", raw_th_desc.get(code, f"TSIC {code}")))
            avg_k = round((rv * 1000.0) / ev, 1) if (rv is not None and ev and ev > 0) else None
            items.append(
                {
                    "code": code,
                    "name": en_name,
                    "nameTh": th_name,
                    "receiptsThbMn": round(rv, 2) if rv is not None else None,
                    "receiptsSharePct": round((rv / tot_rec) * 100.0, 2) if (rv is not None and tot_rec and tot_rec > 0) else None,
                    "receiptsGrowthPct": round(((rv - rp) / rp) * 100.0, 2) if (rv is not None and rp and rp > 0) else None,
                    "establishments": int(round(ev)) if ev is not None else None,
                    "establishmentsSharePct": round((ev / tot_est) * 100.0, 2) if (ev is not None and tot_est and tot_est > 0) else None,
                    "establishmentsGrowthPct": round(((ev - ep) / ep) * 100.0, 2) if (ev is not None and ep and ep > 0) else None,
                    "avgReceiptsPerEstThbK": avg_k,
                }
            )
        items.sort(key=lambda x: (x["receiptsThbMn"] or 0.0, x["establishments"] or 0), reverse=True)
        by_year[yr] = {
            "prevYear": prev_yr,
            "totalReceiptsThbMn": round(tot_rec, 2) if tot_rec is not None else None,
            "totalEstablishments": int(round(tot_est)) if tot_est is not None else None,
            "items": items,
        }

    return {
        "sourceName": "National Statistical Office (NSO Thailand) — Business Trade & Services Survey / Census (TSIC 56)",
        "latestYear": years[-1],
        "years": years,
        "byYear": by_year,
    }
