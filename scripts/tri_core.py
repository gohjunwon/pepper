import numpy as np
import pandas as pd

# ================= 판별 기준(필요하면 숫자만 바꾸세요) =================
PIVOT_K          = 3      # 고점/저점(꼭짓점) 판정: 좌우 3봉보다 높/낮으면 꼭짓점
MIN_TOUCHES      = 2      # 윗선·아랫선 각각 최소 꼭짓점 수
MAX_WIDTH_RATIO  = 0.50   # 삼각형 끝 폭 ÷ 시작 폭 (작을수록 더 뾰족하게 수렴)
MAX_RANGE_RATIO  = 0.60   # 실제 가격 범위: 마지막 1/3 ÷ 처음 1/3
MIN_INSIDE       = 0.95   # 종가가 삼각형 안에 있는 비율
MAX_VOL_RATIO    = 0.75   # 거래량: 마지막 1/3 중앙값 ÷ 처음 1/3 중앙값
FLAT_TOL         = 0.15   # 선이 '수평'으로 보는 기울기 한계(시작 폭 대비)
ALLOW_TYPES      = {"대칭삼각형", "상승삼각형", "하락삼각형"}
EXCLUDE_BREAKOUT = True   # 이미 삼각형을 뚫고 나간 종목은 제외
USE_BODY         = True   # 꼬리(위·아래 튀어나온 부분) 대신 몸통으로 선을 그음
OUTLIER_MAD      = 2.5    # 선에서 크게 벗어난 꼭짓점(튀는 봉)은 빼고 다시 그음
INNER_TOL        = 0.30   # 선에서 (그 자리 폭의) 30%보다 안쪽에 있는 꼭짓점은 '닿은 점'이 아님
MIN_TOTAL_TOUCHES = 4     # 윗선+아랫선에 실제로 닿은 꼭짓점 합계
VOL_NEED         = 1      # 거래량 감소 신호 3가지(중앙값·처음 최대치·봉우리 선) 중 몇 개 이상
APEX_TOL         = 0.10   # 끝에서 두 선이 살짝(시작 폭의 10%까지) 겹쳐도 '꼭지점 도달'로 인정
MAX_PEAK_RATIO   = 0.95   # 거래량: 처음 1/3의 최대치가 이후 최대치보다 크면 줄어든 것으로 봄


def _pivots(a, k, mode):
    idx = []
    for i in range(k, len(a) - k):
        w = a[i - k:i + k + 1]
        if (mode == "high" and a[i] == w.max()) or (mode == "low" and a[i] == w.min()):
            if not idx or i - idx[-1] > 1:        # 붙어 있는 같은 꼭짓점은 하나로
                idx.append(i)
    return np.array(idx, dtype=int)


def _theil_sen(xs, ys):
    i, j = np.triu_indices(len(xs), 1)
    dx = xs[j] - xs[i]
    ok = dx != 0
    b = np.median((ys[j] - ys[i])[ok] / dx[ok]) if ok.any() else 0.0
    return b, np.median(ys - b * xs)


def _robust_fit(xs, ys):
    """꼭짓점으로 직선을 긋되(튀는 점에 강한 중앙값 기울기), 혼자 크게 벗어난 꼭짓점은 빼고 다시 긋기"""
    xs, ys = np.asarray(xs, float), np.asarray(ys, float)
    keep = np.ones(len(xs), bool)
    for _ in range(3):
        b, a = _theil_sen(xs[keep], ys[keep])
        res = ys - (a + b * xs)
        mad = np.median(np.abs(res[keep] - np.median(res[keep]))) + 1e-12
        new = np.abs(res) <= OUTLIER_MAD * 1.4826 * mad + 1e-12
        if new.sum() < MIN_TOUCHES or (new == keep).all():
            break
        keep = new
    return b, a, keep


def analyze(df):
    """df: 1분봉(Open, High, Low, Close, Volume). 결과 dict(통과 여부·이유 포함)."""
    n = len(df)
    o, c = df["Open"].values, df["Close"].values
    if USE_BODY:   # 몸통 위·아래 = 꼬리 무시
        h, l = np.maximum(o, c), np.minimum(o, c)
    else:
        h, l = df["High"].values, df["Low"].values
    v = df["Volume"].values.astype(float)
    r = {"bars": n, "pass": False, "reason": ""}

    ph, pl = _pivots(h, PIVOT_K, "high"), _pivots(l, PIVOT_K, "low")
    r["touch_hi"], r["touch_lo"] = len(ph), len(pl)
    if len(ph) < MIN_TOUCHES or len(pl) < MIN_TOUCHES:
        r["reason"] = "꼭짓점 부족"; return r
    if (ph[-1] - ph[0]) < 0.5 * n or (pl[-1] - pl[0]) < 0.5 * n:
        r["reason"] = "꼭짓점이 구간 전체에 퍼져 있지 않음"; return r

    bu, au, ku = _robust_fit(ph, h[ph])     # 윗선
    bl, al, kl = _robust_fit(pl, l[pl])     # 아랫선
    # 삼각형 안쪽의 작은 굴곡(선에서 먼 꼭짓점)은 빼고 다시 긋기 — 선에 실제로 닿은 꼭짓점만 남김
    for _ in range(3):
        wu = (au - al) + (bu - bl) * ph
        wl = (au - al) + (bu - bl) * pl
        su_ = (h[ph] >= au + bu * ph - INNER_TOL * np.abs(wu))
        sl_ = (l[pl] <= al + bl * pl + INNER_TOL * np.abs(wl))
        if su_.sum() < MIN_TOUCHES or sl_.sum() < MIN_TOUCHES:
            break
        if (np.ptp(ph[su_]) < 0.4 * n) or (np.ptp(pl[sl_]) < 0.4 * n):
            break
        bu2, au2, ku2 = _robust_fit(ph[su_], h[ph][su_])
        bl2, al2, kl2 = _robust_fit(pl[sl_], l[pl][sl_])
        if np.isclose(bu2, bu) and np.isclose(au2, au) and np.isclose(bl2, bl) and np.isclose(al2, al):
            break
        bu, au, bl, al = bu2, au2, bl2, al2
        ku = np.zeros(len(ph), bool); ku[np.where(su_)[0][ku2]] = True
        kl = np.zeros(len(pl), bool); kl[np.where(sl_)[0][kl2]] = True
    r["spikes_ignored"] = int((~ku).sum() + (~kl).sum())
    if ku.sum() + kl.sum() < MIN_TOTAL_TOUCHES:
        r["reason"] = "선에 닿은 꼭짓점이 적음"; return r
    x = np.arange(n)
    up, lo = au + bu * x, al + bl * x
    w0, wN = up[0] - lo[0], up[-1] - lo[-1]
    r.update(upper=up, lower=lo)
    if w0 <= 0 or wN < -APEX_TOL * w0:
        r["reason"] = "선이 이미 교차(꼭지점 지남)"; return r
    wN = max(wN, 0.0)

    wr = wN / w0
    su, sl = bu * (n - 1) / w0, bl * (n - 1) / w0   # 시작 폭 대비 기울기
    if su < -FLAT_TOL and sl > FLAT_TOL:   typ = "대칭삼각형"
    elif abs(su) <= FLAT_TOL and sl > FLAT_TOL:  typ = "상승삼각형"
    elif su < -FLAT_TOL and abs(sl) <= FLAT_TOL: typ = "하락삼각형"
    else:                                         typ = "쐐기/기타"
    r.update(type=typ, width_ratio=wr)
    if typ not in ALLOW_TYPES:
        r["reason"] = f"모양이 {typ}"; return r
    if wr > MAX_WIDTH_RATIO:
        r["reason"] = f"수렴 약함(폭비 {wr:.2f})"; return r

    t = n // 3
    rng = lambda s: np.percentile(h[s], 90) - np.percentile(l[s], 10)   # 튀는 봉 10%는 무시
    rr = rng(slice(n - t, n)) / max(rng(slice(0, t)), 1e-9)
    r["range_ratio"] = rr
    if rr > MAX_RANGE_RATIO:
        r["reason"] = f"실제 변동폭이 안 줄어듦({rr:.2f})"; return r

    tol = 0.10 * w0
    inside = np.mean((c >= lo - tol) & (c <= up + tol))
    r["inside"] = inside
    if inside < MIN_INSIDE:
        r["reason"] = f"삼각형 밖 봉이 많음({inside:.0%})"; return r

    if c[-1] > up[-1] + tol:   pos = "위로 돌파"
    elif c[-1] < lo[-1] - tol: pos = "아래로 이탈"
    else:                      pos = "삼각형 안"
    r["position"] = pos
    if EXCLUDE_BREAKOUT and pos != "삼각형 안":
        r["reason"] = f"이미 {pos}"; return r

    vf, vl = np.median(v[:t]), np.median(v[n - t:])   # 중앙값: 급증 몇 번에 안 흔들림
    vr = vl / max(vf, 1e-9)
    pr = v[t:].max() / max(v[:t].max(), 1e-9)        # 처음 1/3의 최대 거래량이 가장 큰가
    vp = _pivots(np.log1p(v), PIVOT_K, "high")       # 거래량 봉우리를 이은 선의 기울기
    pslope = _theil_sen(vp, np.log1p(v)[vp])[0] if len(vp) >= 3 else 0.0
    vslope = np.polyfit(x, np.log1p(v), 1)[0]
    r.update(vol_ratio=vr, peak_ratio=pr, vol_slope=vslope, vol_peak_slope=pslope)
    vol_votes = int(vr <= MAX_VOL_RATIO and vslope < 0) + int(pr <= MAX_PEAK_RATIO) + int(pslope < 0)
    vol_ok = vol_votes >= VOL_NEED
    if not vol_ok:
        r["reason"] = f"거래량 안 줄어듦(중앙값 {vr:.2f}, 봉우리 {pr:.2f})"; return r

    apex = (au - al) / (bl - bu)              # 두 선이 만나는 봉 위치
    r["bars_to_apex"] = apex - (n - 1)
    touches = min(int(ku.sum() + kl.sum()), 8) / 8
    vol_score = max(1 - min(vr, 1), 1 - min(pr, 1), min(max(-pslope * n, 0), 1))
    r["score"] = round(40 * (1 - wr) + 30 * vol_score + 15 * inside + 15 * touches, 1)
    r["pass"], r["reason"] = True, "통과"
    return r
