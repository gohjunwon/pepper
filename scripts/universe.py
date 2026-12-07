"""미국 전체 상장 주식 목록 (나스닥 트레이더 공개 파일)

all_us() → {종목코드: 키움 거래소구분(ND 나스닥 / NY 뉴욕 / NA 아멕스·기타)}
ETF, 시험 종목, 워런트·유닛·권리·우선주·채권형은 뺍니다. 실패하면 S&P500+나스닥100으로 대신합니다.
"""
import re
from io import StringIO

import pandas as pd
import requests

UA = {"User-Agent": "Mozilla/5.0"}
NASDAQ_URL = "https://www.nasdaqtrader.com/dynamic/SymDir/nasdaqlisted.txt"
OTHER_URL = "https://www.nasdaqtrader.com/dynamic/SymDir/otherlisted.txt"
BAD = re.compile(r"warrant|\bunits?\b|\brights?\b|preferred|preference|\bnotes?\b|debenture|each representing|"
                 r"% |subordinated|\bwts?\b", re.I)
EX = {"N": "NY", "A": "NA", "P": "NA", "Z": "NA", "V": "NA"}


def _read(url):
    df = pd.read_csv(StringIO(requests.get(url, headers=UA, timeout=40).text), sep="|", dtype=str, on_bad_lines="skip")
    return df[~df.iloc[:, 0].fillna("").str.startswith("File Creation")]


def all_us():
    out = {}
    try:
        a = _read(NASDAQ_URL)
        a = a[(a["ETF"] == "N") & (a["Test Issue"] == "N")]
        for s, nm in zip(a["Symbol"], a["Security Name"]):
            if isinstance(s, str) and s.isalpha() and not BAD.search(str(nm)):
                out[s] = "ND"
        b = _read(OTHER_URL)
        b = b[(b["ETF"] == "N") & (b["Test Issue"] == "N")]
        for s, nm, ex in zip(b["ACT Symbol"], b["Security Name"], b["Exchange"]):
            if isinstance(s, str) and "$" not in s and not BAD.search(str(nm)):
                out[s] = EX.get(ex, "NA")
    except Exception as e:
        print("전체 종목 목록 실패, S&P500+나스닥100으로 대신:", e, flush=True)
    if len(out) < 1000:
        out.update(_fallback())
    return out


def _fallback():
    out = {}
    def wiki(url):
        return pd.read_html(StringIO(requests.get(url, headers=UA, timeout=30).text))
    try:
        for s in wiki("https://en.wikipedia.org/wiki/List_of_S%26P_500_companies")[0]["Symbol"]:
            out.setdefault(str(s), "")
        for tb in wiki("https://en.wikipedia.org/wiki/Nasdaq-100"):
            if "Ticker" in tb.columns:
                for s in tb["Ticker"]:
                    out[str(s)] = "ND"
                break
    except Exception as e:
        print("S&P500·나스닥100 목록도 실패:", e, flush=True)
    return out


def yahoo_symbol(s):
    return s.replace(".", "-")
