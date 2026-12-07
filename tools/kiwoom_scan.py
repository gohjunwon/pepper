"""Pepper 삼각수렴 검색 (야간거래·프리마켓) — 키움증권 REST API로 노트북에서 실행

평일 야간거래(키움 '주간거래')와 프리마켓 시간 동안 계속 반복해서
  1) 키움 REST 미국주식 분 차트(usa06011)로 미국 전체 상장 주식 1분봉을 받고
  2) 삼각수렴 + 거래량 감소 종목을 찾아
  3) GitHub 사이트(data/overnight.json, data/premarket.json)에 올립니다.
  (야후 프리마켓 1분봉은 거래량이 모두 0으로 와서 거래량 추이를 볼 수 없으므로 두 세션 모두 키움으로 봅니다)

처음 한 번: 같은 폴더의 kiwoom_config.json 에 키움 앱키·시크릿, GitHub 토큰을 넣으세요.
실행: 'Pepper 야간거래 검색.bat' 더블클릭 (창을 닫으면 멈춥니다)
점검만: python kiwoom_scan.py check RBLX
한 번만: python kiwoom_scan.py overnight   (또는 premarket)
"""
import json, os, sys, time, base64, threading
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, time as dtime
from zoneinfo import ZoneInfo

import numpy as np
import pandas as pd
import requests

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(os.path.dirname(HERE), "scripts"))
sys.path.insert(0, HERE)
from tri_core import analyze  # noqa: E402

KST, ET = ZoneInfo("Asia/Seoul"), ZoneInfo("America/New_York")
CFG_FILE = os.path.join(HERE, "kiwoom_config.json")
EXCD_FILE = os.path.join(HERE, "kiwoom_exchange.json")
TOKEN_FILE = os.path.join(HERE, ".kiwoom_token.json")
BASE = "https://api.kiwoom.com"
REPO = "gohjunwon/pepper"
WINDOWS = [60, 90, 120, 180, 240]
KEEP_BARS = 40
EVERY_MIN = 10          # 한 바퀴가 이보다 빨리 끝나면 남은 시간만큼 쉼
RATE = 18               # 키움 차트 조회 한도(초당 20회)보다 조금 낮게
WORKERS = 8
MAX_PRICE = 70          # 실행 때 kiwoom_config.json 의 max_price 로 덮어씀
MAX_PAGES = 5           # 한 종목당 최대 쪽 수(1쪽 = 100봉). 세션 시작까지만 받음
UA = {"User-Agent": "Mozilla/5.0"}

TEMPLATE = {"kiwoom_appkey": "", "kiwoom_secretkey": "", "github_token": "",
            "time_zone_of_kiwoom_chart": "auto", "max_price": 70}
DEFAULT_MAX_PRICE = 70      # 이 가격(달러) 미만 종목만 검색. kiwoom_config.json 의 max_price 로 바꿀 수 있음


def log(*a):
    print(datetime.now(KST).strftime("%H:%M:%S"), *a, flush=True)


def load_cfg():
    if not os.path.exists(CFG_FILE):
        json.dump(TEMPLATE, open(CFG_FILE, "w", encoding="utf-8"), ensure_ascii=False, indent=2)
        print(f"설정 파일을 만들었습니다: {CFG_FILE}\n키움 앱키·시크릿과 GitHub 토큰을 넣고 다시 실행하세요.")
        sys.exit(1)
    c = json.load(open(CFG_FILE, encoding="utf-8"))
    if not c.get("kiwoom_appkey") or not c.get("kiwoom_secretkey"):
        print("kiwoom_config.json 에 kiwoom_appkey, kiwoom_secretkey 를 넣어 주세요."); sys.exit(1)
    return c


CFG = None


# ---------------- 키움 ----------------
def token():
    if os.path.exists(TOKEN_FILE):
        j = json.load(open(TOKEN_FILE))
        if j.get("k") == CFG["kiwoom_appkey"][-6:] and j["exp"] > time.time() + 1800:
            return j["token"]
    r = requests.post(BASE + "/oauth2/token", timeout=20,
                      headers={"Content-Type": "application/json;charset=UTF-8"},
                      json={"grant_type": "client_credentials", "appkey": CFG["kiwoom_appkey"],
                            "secretkey": CFG["kiwoom_secretkey"]}).json()
    if not r.get("token"):
        raise RuntimeError(f"키움 토큰 발급 실패: {r.get('return_msg') or r}")
    exp = time.time() + 20 * 3600
    try:
        exp = datetime.strptime(str(r["expires_dt"]), "%Y%m%d%H%M%S").replace(tzinfo=KST).timestamp()
    except Exception:
        pass
    json.dump({"k": CFG["kiwoom_appkey"][-6:], "token": r["token"], "exp": exp}, open(TOKEN_FILE, "w"))
    return r["token"]


def _num(x):
    try:
        return abs(float(str(x).replace(",", "").replace("+", "")))
    except Exception:
        return np.nan


_TZ = None   # 키움 차트 시각의 시간대(자동 판별 결과)


_lock, _next = threading.Lock(), [0.0]


def _wait_turn():
    """여러 줄로 동시에 받되 초당 RATE회를 넘지 않게"""
    with _lock:
        now = time.time()
        t = max(now, _next[0])
        _next[0] = t + 1.0 / RATE
    if t > now:
        time.sleep(t - now)


def _post(h, body):
    for attempt in range(3):
        try:
            _wait_turn()
            r = requests.post(BASE + "/api/us/chart", headers=h, json=body, timeout=15)
            if r.status_code == 429:
                time.sleep(1.5); continue
            return r.json(), r.headers
        except Exception:
            time.sleep(1)
    return None, None


def minute_bars(sym, stex, tok=None, since=None, max_pages=MAX_PAGES):
    """키움 usa06011 미국주식 분 차트(1분). stex: ND 나스닥 / NY 뉴욕 / NA 아멕스
    한 번에 100봉씩 오므로, since(한국시간)보다 옛날 봉이 나올 때까지 다음 쪽을 이어 받음"""
    h = {"Content-Type": "application/json;charset=UTF-8", "authorization": "Bearer " + (tok or token()),
         "api-id": "usa06011", "cont-yn": "N", "next-key": ""}
    body = {"stex_tp": stex, "stk_cd": sym, "tic_scope": "1", "upd_stkpc_tp": "0", "exrt_appl_tp": "0"}
    rows = []
    stop_raw = None
    if since is not None and _TZ is not None:
        stop_raw = since.astimezone(_TZ).replace(tzinfo=None)
    for _ in range(max_pages):
        j, hd = _post(h, body)
        if not j:
            break
        page = j.get("result_list") or []
        rows += page
        if not page or str(hd.get("cont-yn", "N")).upper() != "Y" or not hd.get("next-key"):
            break
        if stop_raw is not None:
            oldest = pd.to_datetime(min(str(x.get("cntr_tm", ""))[:14] for x in page), format="%Y%m%d%H%M%S", errors="coerce")
            if pd.notna(oldest) and oldest <= stop_raw:
                break
        h["cont-yn"], h["next-key"] = "Y", hd.get("next-key")
    if not rows:
        return None
    df = pd.DataFrame(rows)
    if "cntr_tm" not in df:
        return None
    t = pd.to_datetime(df["cntr_tm"].astype(str).str[:14], format="%Y%m%d%H%M%S", errors="coerce")
    out = pd.DataFrame({"Open": df["open_pric"].map(_num), "High": df["high_pric"].map(_num),
                        "Low": df["low_pric"].map(_num), "Close": df["cur_prc"].map(_num),
                        "Volume": df["trde_qty"].map(_num)})
    out.index = t
    out = out[out.index.notna()].dropna()
    out = out[~out.index.duplicated()].sort_index()
    return out if len(out) else None


def detect_tz(tok=None):
    """키움 차트 시각이 한국시간인지 뉴욕시간인지 한 번만 판단 (2026-12-07 점검 결과: 뉴욕시간)
    ① 거래 중이면 가장 최근 봉 시각이 지금의 뉴욕/한국 시각 중 어디에 가까운지
    ② 아니면 여러 쪽을 받아 거래가 가장 많은 시각이 정규장(뉴욕 9~16시)인지"""
    global _TZ
    mode = CFG.get("time_zone_of_kiwoom_chart", "auto")
    if mode in ("KST", "ET"):
        _TZ = KST if mode == "KST" else ET
        return _TZ
    for sym, ex in (("AAPL", "ND"), ("TSLA", "ND"), ("NVDA", "ND"), ("JPM", "NY")):
        d = minute_bars(sym, ex, tok, max_pages=1)
        if d is None:
            continue
        last = d.index[-1]
        dk = abs((datetime.now(KST).replace(tzinfo=None) - last).total_seconds())
        de = abs((datetime.now(ET).replace(tzinfo=None) - last).total_seconds())
        if min(dk, de) <= 20 * 60:
            _TZ = ET if de < dk else KST
            log(f"키움 차트 시각을 {'뉴욕' if _TZ is ET else '한국'} 시간으로 판단 (최근 봉 {last:%m-%d %H:%M}, {sym})")
            return _TZ
    for sym, ex in (("AAPL", "ND"), ("MSFT", "ND")):
        d = minute_bars(sym, ex, tok, max_pages=12)
        if d is None or d["Volume"].sum() <= 0:
            continue
        hour = d.groupby(d.index.hour)["Volume"].sum().idxmax()
        if 9 <= hour <= 15:
            _TZ = ET
        elif hour >= 22 or hour <= 5:
            _TZ = KST
        else:
            continue
        log(f"키움 차트 시각을 {'뉴욕' if _TZ is ET else '한국'} 시간으로 판단 (거래 많은 시각 {hour}시, {sym})")
        return _TZ
    _TZ = ET
    log("키움 차트 시각을 뉴욕시간으로 봅니다(점검 결과 기준). kiwoom_config.json 에서 KST/ET 로 정할 수 있습니다.")
    return _TZ


def localize(df):
    """키움 차트 시각을 한국시간으로"""
    d = df.copy()
    d.index = d.index.tz_localize(_TZ or KST, ambiguous="NaT", nonexistent="NaT").tz_convert(KST)
    return d[d.index.notna()]


SESSIONS = {   # 한국시간 (겨울 / 서머타임)
    "overnight": ("야간거래", (dtime(10, 0), dtime(17, 50)), (dtime(9, 0), dtime(16, 50))),
    "premarket": ("프리마켓", (dtime(18, 0), dtime(23, 30)), (dtime(17, 0), dtime(22, 30))),
}


def session_kst(key="overnight", now=None):
    now = now or datetime.now(ET)
    dst = bool(now.astimezone(ET).dst())
    return SESSIONS[key][2] if dst else SESSIONS[key][1]


def session_start(key, now=None):
    """가장 최근(진행 중이거나 지난) 그 세션의 시작 시각(한국시간)"""
    now = (now or datetime.now(KST)).astimezone(KST)
    for back in range(0, 8):
        day = (now - timedelta(days=back)).date()
        st, _ = session_kst(key, datetime.combine(day, dtime(12, 0), tzinfo=KST))
        start = datetime.combine(day, st, tzinfo=KST)
        if start <= now and start.weekday() < 5:
            return start
    return now - timedelta(days=1)


def current_session(now=None):
    """지금(마감 후 15분까지 포함) 진행 중인 세션 이름, 없으면 None"""
    now = (now or datetime.now(KST)).astimezone(KST)
    if now.weekday() >= 5:
        return None
    for key in SESSIONS:
        st, en = session_kst(key, now)
        end = (datetime.combine(now.date(), en) + timedelta(minutes=15)).time()
        if st <= now.time() <= end:
            return key
    return None


def session_part(d, key):
    """가장 최근 그 세션의 봉만, 거래 없는 봉(거래량 0)은 뺌"""
    st, en = session_kst(key)
    on = d[(d.index.time >= st) & (d.index.time <= en) & (d["Volume"] > 0)]
    return on if on.empty else on[on.index.date == on.index.date[-1]]


def fetch(sym, cache, hint="", tok=None, since=None, max_pages=MAX_PAGES):
    order = [cache[sym]] if sym in cache else []
    order += [e for e in ([hint] if hint else []) + ["ND", "NY", "NA"] if e not in order]
    for ex in order:
        d = minute_bars(sym, ex, tok, since, max_pages)
        if d is not None:
            cache[sym] = ex
            return localize(d)
    return None


# ---------------- 종목 목록: 미국 전체 상장 주식 ----------------
def universe():
    from universe import all_us
    return all_us()          # {종목: 거래소 힌트}


# ---------------- 판별 ----------------
def candidate_windows(s):
    """고정 구간 + 세션 전체 + 최근 300봉 안의 최저점·최고점부터 지금까지(삼각형은 보통 큰 꼭짓점에서 시작)"""
    n = len(s)
    ws = set(WINDOWS)
    if 45 <= n <= 300:
        ws.add(n)
    tail = s.iloc[-300:]
    m = len(tail)
    body_lo = np.minimum(tail["Open"].values, tail["Close"].values)
    body_hi = np.maximum(tail["Open"].values, tail["Close"].values)
    starts = {int(np.argmin(body_lo)), int(np.argmax(body_hi)),
              int(np.argmin(tail["Low"].values)), int(np.argmax(tail["High"].values))}
    for i in starts:
        for back in (0, 5, 10):          # 꼭짓점 몇 봉 앞부터도(처음 거래량 급증 포함)
            w = m - i + back
            if 45 <= w <= min(300, m):
                ws.add(w)
    return sorted(w for w in ws if w <= n)


def best_hit(s):
    best = None
    for w in candidate_windows(s):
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
    return best


def to_rows(hits):
    hits.sort(key=lambda x: -x[1]["score"])
    rows = []
    for i, (t, r) in enumerate(hits):
        seg = r["seg"]
        row = {"t": t.replace(".", "-"), "type": r["type"], "score": float(r["score"]), "win": r["window"],
               "price": round(float(seg["Close"].iloc[-1]), 4),
               "up": round(float(r["upper"][-1]), 4), "lo": round(float(r["lower"][-1]), 4),
               "wr": round(float(r["width_ratio"]), 2), "vr": round(float(r["vol_ratio"]), 2),
               "touch": f'{r["touch_hi"]}/{r["touch_lo"]}', "spk": int(r.get("spikes_ignored", 0)),
               "apex": int(r["bars_to_apex"]),
               "from": seg.index[0].strftime("%m-%d %H:%M"), "to": seg.index[-1].strftime("%H:%M")}
        if i < KEEP_BARS:
            row["bars"] = {"tm": [x.strftime("%H:%M") for x in seg.index],
                           "o": [round(float(v), 4) for v in seg["Open"]], "h": [round(float(v), 4) for v in seg["High"]],
                           "l": [round(float(v), 4) for v in seg["Low"]], "c": [round(float(v), 4) for v in seg["Close"]],
                           "v": [int(v) for v in seg["Volume"]],
                           "u": [round(float(r["upper"][0]), 4), round(float(r["upper"][-1]), 4)],
                           "d": [round(float(r["lower"][0]), 4), round(float(r["lower"][-1]), 4)]}
        rows.append(row)
    return rows


def scan_once(tickers, key="overnight"):
    global MAX_PRICE
    MAX_PRICE = float(CFG.get("max_price") or DEFAULT_MAX_PRICE)
    cache = json.load(open(EXCD_FILE)) if os.path.exists(EXCD_FILE) else {}
    tok = token()
    found, got, done = [], 0, 0
    names = list(tickers)

    since = session_start(key)

    def work(t):
        d = fetch(t, cache, tickers.get(t, ""), tok, since)
        if d is None:
            return t, None, None
        s = session_part(d, key)
        if len(s) and s["Close"].iloc[-1] >= MAX_PRICE:       # 지금 가격이 상한 이상이면 제외
            return t, s.iloc[0:0], None
        return t, s, (best_hit(s) if len(s) else None)

    with ThreadPoolExecutor(WORKERS) as ex:
        for t, s, r in ex.map(work, names):
            done += 1
            if done % 500 == 0:
                log(f"{done} / {len(names)} 종목 확인")
            if s is None:
                continue
            got += 1
            if not s.empty:
                found.append((t, s, r))
    json.dump(cache, open(EXCD_FILE, "w"), indent=0)
    # 오늘 세션이 없는 종목이 예전 날짜 세션으로 섞이지 않도록, 가장 최근 세션 날짜만 남김
    day = max((s.index[-1].date() for _, s, _ in found), default=None)
    found = [(t, s, r) for t, s, r in found if s.index[-1].date() == day]
    nbars = [len(s) for _, s, _ in found]
    last = max((s.index[-1] for _, s, _ in found), default=None)
    hits = [(t, r) for t, _, r in found if r]
    out = {"session": SESSIONS[key][0], "source": "키움증권", "maxPrice": MAX_PRICE,
           "updatedAt": datetime.now(KST).strftime("%Y-%m-%d %H:%M"),
           "lastBar": last.strftime("%Y-%m-%d %H:%M") if last is not None else None,
           "scanned": got, "medianBars": int(np.median(nbars)) if nbars else 0, "hits": to_rows(hits)}
    log(f"[{SESSIONS[key][0]}] 받은 종목 {got}개, 세션 봉 있는 종목 {len(nbars)}개(중앙값 {out['medianBars']}봉), 포착 {len(out['hits'])}개")
    return out


# ---------------- GitHub에 올리기 ----------------
def upload(obj, key="overnight"):
    tok = CFG.get("github_token")
    local = os.path.join(HERE, f"{key}.json")
    json.dump(obj, open(local, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    if not tok:
        log(f"GitHub 토큰이 없어 내 컴퓨터에만 저장: {local}"); return
    url = f"https://api.github.com/repos/{REPO}/contents/data/{key}.json"
    h = {"Authorization": "Bearer " + tok, "Accept": "application/vnd.github+json"}
    content = base64.b64encode(json.dumps(obj, ensure_ascii=False, separators=(",", ":")).encode()).decode()
    for _ in range(3):
        sha = requests.get(url, headers=h, timeout=20).json().get("sha")
        r = requests.put(url, headers=h, timeout=30, json={
            "message": f"{obj['session']} 갱신(키움) {obj['updatedAt'][5:]}", "content": content, "sha": sha,
            "committer": {"name": "pepper-kiwoom", "email": "pepper-bot@users.noreply.github.com"}})
        if r.status_code in (200, 201):
            log("사이트에 올렸습니다."); return
        time.sleep(3)
    log("사이트 올리기 실패:", r.status_code, r.text[:200])


# ---------------- 실행 ----------------
def check(sym):
    detect_tz()
    cache = json.load(open(EXCD_FILE)) if os.path.exists(EXCD_FILE) else {}
    d = fetch(sym, cache, max_pages=12)
    if d is not None:
        print(f"{sym}: 거래소구분 {cache.get(sym)}")
    if d is None:
        print(f"{sym}: 키움에서 1분봉을 받지 못했습니다."); return
    print(f"{sym}: 받은 1분봉 {len(d)}개, {d.index[0]:%m-%d %H:%M} ~ {d.index[-1]:%m-%d %H:%M} (한국시간)")
    print(f"  거래량 0인 봉 {int((d['Volume'] == 0).sum())}개")
    for key in SESSIONS:
        s = session_part(d, key)
        print(f"  [{SESSIONS[key][0]}] 봉 {len(s)}개" + (f", {s.index[0]:%m-%d %H:%M}~{s.index[-1]:%H:%M}" if len(s) else ""))
        for w in candidate_windows(s):
            r = analyze(s.iloc[-w:])
            print(f"     {w}분: {r['reason']}" + (f" 점수 {r['score']}" if r["pass"] else ""))


def main():
    global CFG
    CFG = load_cfg()
    if len(sys.argv) > 2 and sys.argv[1] == "check":
        check(sys.argv[2].upper()); return
    once = sys.argv[1] if len(sys.argv) > 1 and sys.argv[1] in ("overnight", "premarket") else None
    tickers = universe()
    detect_tz()
    o, p = session_kst("overnight"), session_kst("premarket")
    log(f"검사 종목 {len(tickers)}개(미국 전체). 평일 야간거래 {o[0]:%H:%M}~{o[1]:%H:%M}, "
        f"프리마켓 {p[0]:%H:%M}~{p[1]:%H:%M}(한국시간) 동안 반복 검색합니다. 창을 닫으면 멈춥니다.")
    day = datetime.now(KST).date()
    while True:
        key = once or current_session()
        if key:
            if datetime.now(KST).date() != day:
                tickers, day = universe(), datetime.now(KST).date()
            t0 = time.time()
            try:
                upload(scan_once(tickers, key), key)
            except Exception as e:
                log("오류:", e)
            if once:
                return
            time.sleep(max(30, EVERY_MIN * 60 - (time.time() - t0)))
        else:
            log("야간거래·프리마켓 시간이 아니라 기다리는 중…")
            time.sleep(300)


if __name__ == "__main__":
    main()
