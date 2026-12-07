"""Pepper · 1분봉 삼각수렴 검색기 — 수집·판별

세션별로 '가장 최근 구간'의 1분봉에서 삼각수렴 + 거래량 감소 종목을 찾아 data/<세션>.json 에 저장.
  야간거래(미국 밤 = 한국 낮 10:00~17:45 / 서머타임 09:00~16:45): 한국투자증권 Open API (KIS_APP_KEY, KIS_APP_SECRET)
  프리마켓(한국 18:00~23:30 / 서머타임 17:00~22:30): Yahoo Finance
그 세션 시간대(앞뒤 여유 포함)일 때만 새로 받고, 아니면 직전 결과를 그대로 둡니다.
사용: python scripts/scan.py [auto|overnight|premarket|both]
"""
import json, os, sys, time
from datetime import datetime, time as dtime
from io import StringIO
from zoneinfo import ZoneInfo

import numpy as np
import pandas as pd
import requests

sys.path.insert(0, os.path.dirname(__file__))
from tri_core import analyze  # noqa: E402

KST, ET = ZoneInfo("Asia/Seoul"), ZoneInfo("America/New_York")
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, "data")
UA = {"User-Agent": "Mozilla/5.0"}
WINDOWS = [60, 120, 180, 240]
EXTRA = ["RBLX"]
KEEP_BARS = 40          # 차트용 봉 데이터를 저장할 상위 종목 수

KIS_KEY, KIS_SECRET = os.environ.get("KIS_APP_KEY", ""), os.environ.get("KIS_APP_SECRET", "")
KIS_BASE = "https://openapi.koreainvestment.com:9443"
TOKEN_FILE = os.path.expanduser("~/.kis_token.json")    # 워크플로가 캐시로 다음 실행에 넘김
EXCD_FILE = os.path.join(DATA, "excd.json")


def log(*a):
    print(*a, flush=True)


# ---------------- 종목 목록 ----------------
def universe():
    def wiki(url):
        return pd.read_html(StringIO(requests.get(url, headers=UA, timeout=30).text))
    t = list(EXTRA)
    try:
        t += wiki("https://en.wikipedia.org/wiki/List_of_S%26P_500_companies")[0]["Symbol"].tolist()
    except Exception as e:
        log("S&P500 목록 실패", e)
    try:
        for tb in wiki("https://en.wikipedia.org/wiki/Nasdaq-100"):
            if "Ticker" in tb.columns:
                t += tb["Ticker"].tolist(); break
    except Exception as e:
        log("나스닥100 목록 실패", e)
    return sorted({str(s).replace(".", "-").strip() for s in t if str(s).strip()})


# ---------------- 프리마켓: 야후 ----------------
def yahoo_1m(tickers, batch=80):
    import yfinance as yf
    out = {}
    for i in range(0, len(tickers), batch):
        chunk = tickers[i:i + batch]
        log(f"[프리마켓] {i + 1}~{i + len(chunk)} / {len(tickers)}")
        try:
            data = yf.download(chunk, period="2d", interval="1m", prepost=True, group_by="ticker",
                               threads=True, progress=False, auto_adjust=False)
        except Exception as e:
            log("다운로드 실패", e); continue
        for t in chunk:
            try:
                d = data[t] if isinstance(data.columns, pd.MultiIndex) else data
                d = d.dropna(subset=["Close"])
                if len(d):
                    out[t] = d[["Open", "High", "Low", "Close", "Volume"]].astype(float)
            except KeyError:
                pass
    return out


def premarket_part(d):
    d = d.copy(); d.index = d.index.tz_convert(ET)
    pm = d[(d.index.time >= dtime(4, 0)) & (d.index.time < dtime(9, 30))]
    return pm if pm.empty else pm[pm.index.date == pm.index.date[-1]]


# ---------------- 야간거래: 한국투자증권 ----------------
def kis_token():
    if os.path.exists(TOKEN_FILE):
        try:
            j = json.load(open(TOKEN_FILE))
            if j.get("k") == KIS_KEY[-6:] and j["exp"] > time.time() + 1800:
                return j["token"]
        except Exception:
            pass
    r = requests.post(KIS_BASE + "/oauth2/tokenP", timeout=20,
                      json={"grant_type": "client_credentials", "appkey": KIS_KEY, "appsecret": KIS_SECRET}).json()
    if "access_token" not in r:
        raise RuntimeError(f"한국투자증권 토큰 발급 실패: {r.get('error_description') or r}")
    json.dump({"k": KIS_KEY[-6:], "token": r["access_token"], "exp": time.time() + int(r.get("expires_in", 80000))},
              open(TOKEN_FILE, "w"))
    return r["access_token"]


def kis_minute(sym, excd, token, pages=2):
    h = {"content-type": "application/json; charset=utf-8", "authorization": "Bearer " + token,
         "appkey": KIS_KEY, "appsecret": KIS_SECRET, "tr_id": "HHDFS76950200", "custtype": "P"}
    rows, nxt, keyb = [], "", ""
    for _ in range(pages):
        q = {"AUTH": "", "EXCD": excd, "SYMB": sym, "NMIN": "1", "PINC": "1",
             "NEXT": nxt, "NREC": "120", "FILL": "", "KEYB": keyb}
        try:
            j = requests.get(KIS_BASE + "/uapi/overseas-price/v1/quotations/inquire-time-itemchartprice",
                             headers=h, params=q, timeout=15).json()
        except Exception:
            break
        finally:
            time.sleep(0.07)
        out = [o for o in (j.get("output2") or []) if o.get("last") not in (None, "", "0")]
        if not out:
            break
        rows += out
        nxt, keyb = "1", out[-1]["xymd"] + out[-1]["xhms"]
    if not rows:
        return None
    df = pd.DataFrame(rows)
    idx = pd.DatetimeIndex(pd.to_datetime(df["kymd"] + df["khms"], format="%Y%m%d%H%M%S")).tz_localize(KST)
    df = pd.DataFrame({"Open": df["open"].values, "High": df["high"].values, "Low": df["low"].values,
                       "Close": df["last"].values, "Volume": df["evol"].values}, index=idx).astype(float)
    return df[~df.index.duplicated()].sort_index()


def kis_all(tickers):
    token = kis_token()
    cache = json.load(open(EXCD_FILE)) if os.path.exists(EXCD_FILE) else {}
    out = {}
    for i, t in enumerate(tickers):
        if i % 100 == 0:
            log(f"[야간거래] {i + 1}~{min(i + 100, len(tickers))} / {len(tickers)}")
        for ex in ([cache[t]] if t in cache else ["BAQ", "BAY", "BAA"]):
            d = kis_minute(t, ex, token)
            if d is not None and len(d):
                out[t] = d; cache[t] = ex; break
    json.dump(dict(sorted(cache.items())), open(EXCD_FILE, "w"), indent=0)
    return out


def overnight_part(d):
    d = d.copy(); d.index = d.index.tz_convert(KST)
    on = d[(d.index.time >= dtime(9, 0)) & (d.index.time <= dtime(18, 0))]
    return on if on.empty else on[on.index.date == on.index.date[-1]]


# ---------------- 판별·저장 ----------------
def scan(raw, part):
    hits, last, nbars = [], None, []
    for t, d in raw.items():
        s = part(d)
        if s.empty:
            continue
        nbars.append(len(s))
        last = s.index[-1] if last is None or s.index[-1] > last else last
        best = None
        for w in WINDOWS:
            if len(s) < w:
                continue
            seg = s.iloc[-w:]
            try:
                r = analyze(seg)
            except Exception:
                continue
            if r["pass"] and (best is None or r["score"] > best["score"]):
                r["window"], r["seg"] = w, seg
                best = r
        if best:
            hits.append((t, best))
    hits.sort(key=lambda x: -x[1]["score"])
    rows = []
    for i, (t, r) in enumerate(hits):
        seg = r["seg"]
        row = {
            "t": t, "type": r["type"], "score": float(r["score"]), "win": r["window"],
            "price": round(float(seg["Close"].iloc[-1]), 4),
            "up": round(float(r["upper"][-1]), 4), "lo": round(float(r["lower"][-1]), 4),
            "wr": round(float(r["width_ratio"]), 2), "vr": round(float(r["vol_ratio"]), 2),
            "touch": f'{r["touch_hi"]}/{r["touch_lo"]}', "spk": int(r.get("spikes_ignored", 0)),
            "apex": int(r["bars_to_apex"]),
            "from": seg.index[0].tz_convert(KST).strftime("%m-%d %H:%M"),
            "to": seg.index[-1].tz_convert(KST).strftime("%H:%M"),
        }
        if i < KEEP_BARS:
            row["bars"] = {
                "tm": [x.tz_convert(KST).strftime("%H:%M") for x in seg.index],
                "o": [round(float(v), 4) for v in seg["Open"]], "h": [round(float(v), 4) for v in seg["High"]],
                "l": [round(float(v), 4) for v in seg["Low"]], "c": [round(float(v), 4) for v in seg["Close"]],
                "v": [int(v) for v in seg["Volume"]],
                "u": [round(float(r["upper"][0]), 4), round(float(r["upper"][-1]), 4)],
                "d": [round(float(r["lower"][0]), 4), round(float(r["lower"][-1]), 4)],
            }
        rows.append(row)
    return rows, last, (int(np.median(nbars)) if nbars else 0), len(raw)


def save(name, label, rows, last, med, n):
    now = datetime.now(KST)
    out = {"session": label, "updatedAt": now.strftime("%Y-%m-%d %H:%M"),
           "lastBar": last.tz_convert(KST).strftime("%Y-%m-%d %H:%M") if last is not None else None,
           "scanned": n, "medianBars": med, "hits": rows}
    json.dump(out, open(os.path.join(DATA, f"{name}.json"), "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    log(f"[{label}] 검사 {n}개, 포착 {len(rows)}개, 마지막 봉 {out['lastBar']}")


def in_window(kst_now, start, end):
    t = kst_now.time()
    return start <= t <= end


def main():
    mode = (sys.argv[1] if len(sys.argv) > 1 else "auto").lower()
    now = datetime.now(KST)
    weekday_ok = now.weekday() < 5
    # 야간거래: 한국 09:00~18:30(서머타임·마감 여유), 프리마켓: 한국 17:00~23:59
    do_on = mode in ("overnight", "both") or (mode not in ("premarket",) and weekday_ok and in_window(now, dtime(9, 0), dtime(18, 30)))
    do_pm = mode in ("premarket", "both") or (mode not in ("overnight",) and weekday_ok and in_window(now, dtime(17, 0), dtime(23, 59)))
    if mode == "both":
        do_on = do_pm = True
    if not (do_on or do_pm):
        log("지금은 야간거래·프리마켓 시간이 아니라 직전 결과를 그대로 둡니다."); return
    tickers = universe()
    log(f"검사 종목 {len(tickers)}개 / 야간거래 {do_on} / 프리마켓 {do_pm}")
    if do_on:
        if KIS_KEY and KIS_SECRET:
            try:
                save("overnight", "야간거래", *scan(kis_all(tickers), overnight_part))
            except Exception as e:
                log("야간거래 실패:", e)
        else:
            log("KIS_APP_KEY / KIS_APP_SECRET 비밀값이 없어 야간거래는 건너뜁니다.")
    if do_pm:
        save("premarket", "프리마켓", *scan(yahoo_1m(tickers), premarket_part))


if __name__ == "__main__":
    main()
