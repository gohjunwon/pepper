"""Pepper · 1분봉 삼각수렴 검색기 — 프리마켓 (GitHub Actions)

가장 최근 프리마켓(한국 18:00~23:30 / 서머타임 17:00~22:30) 1분봉에서 삼각수렴 + 거래량 감소 종목을
Yahoo Finance로 찾아 data/premarket.json 에 저장. 프리마켓 시간대가 아니면 직전 결과를 그대로 둡니다.
야간거래(data/overnight.json)는 노트북의 tools/kiwoom_overnight.py(키움증권)가 올립니다.
사용: python scripts/scan.py [auto|premarket]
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
    if mode != "premarket" and not (now.weekday() < 5 and in_window(now, dtime(17, 0), dtime(23, 59))):
        log("지금은 프리마켓 시간이 아니라 직전 결과를 그대로 둡니다."); return
    tickers = universe()
    log(f"검사 종목 {len(tickers)}개")
    save("premarket", "프리마켓", *scan(yahoo_1m(tickers), premarket_part))


if __name__ == "__main__":
    main()
