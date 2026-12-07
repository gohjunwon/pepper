"""Pepper 야간거래 검색 — 키움증권 REST API로 노트북에서 실행

평일 야간거래(키움 '주간거래') 시간 동안 계속 반복해서
  1) 키움 REST 미국주식 분 차트(usa06011)로 미국 전체 상장 주식 1분봉을 받고
  2) 삼각수렴 + 거래량 감소 종목을 찾아
  3) GitHub 사이트(data/overnight.json)에 올립니다.

처음 한 번: 같은 폴더의 kiwoom_config.json 에 키움 앱키·시크릿, GitHub 토큰을 넣으세요.
실행: 'Pepper 야간거래 검색.bat' 더블클릭 (창을 닫으면 멈춥니다)
점검만: python kiwoom_overnight.py check RBLX
"""
import json, os, sys, time, base64, threading
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, time as dtime
from io import StringIO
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
UA = {"User-Agent": "Mozilla/5.0"}

TEMPLATE = {"kiwoom_appkey": "", "kiwoom_secretkey": "", "github_token": "",
            "time_zone_of_kiwoom_chart": "auto"}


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


def minute_bars(sym, stex, tok=None):
    """키움 usa06011 미국주식 분 차트(1분). stex: ND 나스닥 / NY 뉴욕 / NA 아멕스"""
    h = {"Content-Type": "application/json;charset=UTF-8", "authorization": "Bearer " + (tok or token()),
         "api-id": "usa06011", "cont-yn": "N", "next-key": ""}
    body = {"stex_tp": stex, "stk_cd": sym, "tic_scope": "1", "upd_stkpc_tp": "0", "exrt_appl_tp": "0"}
    for attempt in range(3):
        try:
            _wait_turn()
            r = requests.post(BASE + "/api/us/chart", headers=h, json=body, timeout=15)
            if r.status_code == 429:
                time.sleep(1.5); continue
            j = r.json()
            break
        except Exception:
            time.sleep(1)
    else:
        return None
    rows = j.get("result_list") or []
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


def localize(df):
    """키움 차트 시각을 한국시간으로. 설정이 auto면 마지막 봉이 지금과 가까운 쪽(한국/뉴욕)으로 판단"""
    global _TZ
    if _TZ is None:
        mode = CFG.get("time_zone_of_kiwoom_chart", "auto")
        if mode in ("KST", "ET"):
            _TZ = KST if mode == "KST" else ET
        else:
            last = df.index[-1]
            dk = abs((datetime.now(KST).replace(tzinfo=None) - last).total_seconds())
            de = abs((datetime.now(ET).replace(tzinfo=None) - last).total_seconds())
            if min(dk, de) > 45 * 60:          # 거래 중인 종목이 아니면 판단 보류(이번 종목만 한국시간으로 봄)
                tz = KST
            else:
                _TZ = KST if dk <= de else ET
                log(f"키움 차트 시각을 {'한국' if _TZ is KST else '뉴욕'} 시간으로 판단")
    tz = _TZ or KST
    d = df.copy()
    d.index = d.index.tz_localize(tz, ambiguous="NaT", nonexistent="NaT").tz_convert(KST)
    return d[d.index.notna()]


def session_kst(now=None):
    """야간거래(키움 주간거래) 한국시간: 겨울 10:00~17:45, 서머타임 09:00~16:45"""
    now = now or datetime.now(ET)
    dst = bool(now.astimezone(ET).dst())
    return (dtime(9, 0), dtime(16, 50)) if dst else (dtime(10, 0), dtime(17, 50))


def overnight_part(d):
    """가장 최근 야간거래 세션 봉만 (프리마켓 봉이 섞이지 않게 계절별 시간으로 자름)"""
    st, en = session_kst()
    on = d[(d.index.time >= st) & (d.index.time <= en)]
    return on if on.empty else on[on.index.date == on.index.date[-1]]


def fetch(sym, cache, hint="", tok=None):
    order = [cache[sym]] if sym in cache else []
    order += [e for e in ([hint] if hint else []) + ["ND", "NY", "NA"] if e not in order]
    for ex in order:
        d = minute_bars(sym, ex, tok)
        if d is not None:
            cache[sym] = ex
            return localize(d)
    return None


# ---------------- 종목 목록: 미국 전체 상장 주식 ----------------
def universe():
    from universe import all_us
    return all_us()          # {종목: 거래소 힌트}


# ---------------- 판별 ----------------
def best_hit(s):
    best = None
    for w in sorted(set(WINDOWS + ([len(s)] if 45 <= len(s) <= 300 else []))):   # 세션 전체 구간도 검사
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


def scan_once(tickers):
    cache = json.load(open(EXCD_FILE)) if os.path.exists(EXCD_FILE) else {}
    tok = token()
    hits, last, nbars, got, done = [], None, [], 0, 0
    names = list(tickers)

    def work(t):
        d = fetch(t, cache, tickers.get(t, ""), tok)
        if d is None:
            return t, None, None
        s = overnight_part(d)
        return t, s, (best_hit(s) if len(s) else None)

    with ThreadPoolExecutor(WORKERS) as ex:
        for t, s, r in ex.map(work, names):
            done += 1
            if done % 500 == 0:
                log(f"{done} / {len(names)} 종목 확인")
            if s is None:
                continue
            got += 1
            if s.empty:
                continue
            nbars.append(len(s))
            last = s.index[-1] if last is None or s.index[-1] > last else last
            if r:
                hits.append((t, r))
    json.dump(cache, open(EXCD_FILE, "w"), indent=0)
    out = {"session": "야간거래", "source": "키움증권",
           "updatedAt": datetime.now(KST).strftime("%Y-%m-%d %H:%M"),
           "lastBar": last.strftime("%Y-%m-%d %H:%M") if last is not None else None,
           "scanned": got, "medianBars": int(np.median(nbars)) if nbars else 0, "hits": to_rows(hits)}
    log(f"받은 종목 {got}개, 야간거래 봉 있는 종목 {len(nbars)}개(중앙값 {out['medianBars']}봉), 포착 {len(out['hits'])}개")
    return out


# ---------------- GitHub에 올리기 ----------------
def upload(obj):
    tok = CFG.get("github_token")
    local = os.path.join(HERE, "overnight.json")
    json.dump(obj, open(local, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    if not tok:
        log(f"GitHub 토큰이 없어 내 컴퓨터에만 저장: {local}"); return
    url = f"https://api.github.com/repos/{REPO}/contents/data/overnight.json"
    h = {"Authorization": "Bearer " + tok, "Accept": "application/vnd.github+json"}
    content = base64.b64encode(json.dumps(obj, ensure_ascii=False, separators=(",", ":")).encode()).decode()
    for _ in range(3):
        sha = requests.get(url, headers=h, timeout=20).json().get("sha")
        r = requests.put(url, headers=h, timeout=30, json={
            "message": f"야간거래 갱신(키움) {obj['updatedAt'][5:]}", "content": content, "sha": sha,
            "committer": {"name": "pepper-kiwoom", "email": "pepper-bot@users.noreply.github.com"}})
        if r.status_code in (200, 201):
            log("사이트에 올렸습니다."); return
        time.sleep(3)
    log("사이트 올리기 실패:", r.status_code, r.text[:200])


# ---------------- 실행 ----------------
def in_session(now):
    st, en = session_kst()
    return now.weekday() < 5 and st <= now.time() <= (datetime.combine(now.date(), en) + timedelta(minutes=15)).time()


def check(sym):
    cache = json.load(open(EXCD_FILE)) if os.path.exists(EXCD_FILE) else {}
    d = fetch(sym, cache)
    if d is not None:
        print(f"{sym}: 거래소구분 {cache.get(sym)}")
    if d is None:
        print(f"{sym}: 키움에서 1분봉을 받지 못했습니다."); return
    print(f"{sym}: 받은 1분봉 {len(d)}개, {d.index[0]:%m-%d %H:%M} ~ {d.index[-1]:%m-%d %H:%M} (한국시간)")
    s = overnight_part(d)
    print(f"  야간거래 구간 봉 {len(s)}개" + (f", {s.index[0]:%H:%M}~{s.index[-1]:%H:%M}" if len(s) else ""))
    for w in WINDOWS:
        if len(s) < w:
            print(f"  {w}분: 데이터 부족"); continue
        r = analyze(s.iloc[-w:])
        print(f"  {w}분: {r['reason']}" + (f" 점수 {r['score']}" if r["pass"] else ""))


def main():
    global CFG
    CFG = load_cfg()
    if len(sys.argv) > 2 and sys.argv[1] == "check":
        check(sys.argv[2].upper()); return
    once = len(sys.argv) > 1 and sys.argv[1] == "once"
    tickers = universe()
    st, en = session_kst()
    log(f"검사 종목 {len(tickers)}개(미국 전체). 평일 한국 {st:%H:%M}~{en:%H:%M} 야간거래 동안 반복 검색합니다. 창을 닫으면 멈춥니다.")
    while True:
        now = datetime.now(KST)
        if once or in_session(now):
            t0 = time.time()
            try:
                upload(scan_once(tickers))
            except Exception as e:
                log("오류:", e)
            if once:
                return
            time.sleep(max(30, EVERY_MIN * 60 - (time.time() - t0)))
        else:
            log("야간거래 시간이 아니라 기다리는 중…")
            time.sleep(300)
            if not in_session(datetime.now(KST)):
                continue
            tickers = universe()             # 새 날이 시작되면 종목 목록도 새로


if __name__ == "__main__":
    main()
