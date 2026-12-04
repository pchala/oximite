"""JLCPCB parts search ranked like jlcpcb_mcp_rs: Basic first, then price (log), then stock."""
import json
import math
import re
import time
import urllib.request

API = "https://jlcpcb.com/api/overseas-pcb-order/v1/shoppingCart/smtGood/selectSmtComponentList/v2"
PACKAGE_RE = re.compile(r"\b(01005|0201|0402|0603|0805|1206|1210|1812|2010|2512|sot-?23|sma|smb|smc)\b", re.I)


def tiers(item: dict) -> list[tuple[int, float]]:
    t = [(x["startNumber"], x["productPrice"]) for x in item.get("componentPrices") or []
         if x.get("startNumber") is not None and x.get("productPrice") is not None]
    return sorted(t)


def unit_price(item: dict, qty: int):
    t = tiers(item)
    pick = [p for s, p in t if s <= qty]
    return pick[-1] if pick else (t[0][1] if t else None)


def library_kind(item: dict) -> str:
    if item.get("componentLibraryType") == "base":
        return "base"
    return "preferred" if item.get("preferredComponentFlag") else "expand"


def score(item: dict, qty: int, price_weight: float) -> float:
    penalty = {"base": 0.0, "preferred": 1.0}.get(library_kind(item), 3.0)
    p = unit_price(item, qty)
    price_term = 5.0 if p is None else math.log10(max(p, 1e-4) / 1e-3)
    stock = item.get("stockCount") or 0
    if stock <= 0:
        stock_term = 100.0
    elif stock < qty:
        stock_term = 3.0
    else:
        stock_term = -math.log10(stock / qty) * 0.1
    return penalty + price_weight * price_term + stock_term


def normalize(keyword: str) -> str:
    k = re.sub(r"\bohms?\b", "Ω", keyword, flags=re.I)
    k = re.sub(r"(\d)\s*uf\b", r"\1uF", k, flags=re.I)
    return re.sub(r"\s+", " ", k).strip()


def matches_package(item: dict, keyword: str) -> bool:
    wanted = [m.lower().replace("-", "") for m in PACKAGE_RE.findall(keyword)]
    pkg = (item.get("componentSpecificationEn") or "").lower().replace("-", "")
    return not wanted or any(w in pkg for w in wanted)


def search(keyword: str, library: str = "all", in_stock: bool = True, quantity: int = 1000,
           limit: int = 8, price_weight: float = 1.0) -> list[dict]:
    kw = normalize(keyword)
    body = {"currentPage": 1, "pageSize": 100, "keyword": kw, "searchSource": "search",
            "stockFlag": True if in_stock else None}
    if library in ("base", "expand"):
        body["componentLibraryType"] = library
    req = urllib.request.Request(API, data=json.dumps(body).encode(),
                                 headers={"Content-Type": "application/json", "User-Agent": "Mozilla/5.0"})
    last = None
    for _ in range(3):
        try:
            data = json.loads(urllib.request.urlopen(req, timeout=30).read().decode())
            break
        except Exception as e:
            last = e
            time.sleep(1)
    else:
        raise RuntimeError(f"JLCPCB search failed: {last}")
    items = (data.get("data") or {}).get("componentPageInfo", {}).get("list") or []
    items = [i for i in items if (not in_stock or (i.get("stockCount") or 0) > 0) and matches_package(i, kw)]
    items.sort(key=lambda i: score(i, quantity, price_weight))
    return [{"lcsc": i["componentCode"], "mfr_part": i.get("componentModelEn"), "package": i.get("componentSpecificationEn"),
             "library": library_kind(i), "stock": i.get("stockCount"), "unit_price_usd": unit_price(i, quantity),
             "description": i.get("describe"), "datasheet": i.get("dataManualUrl"),
             "score": round(score(i, quantity, price_weight), 3)} for i in items[:limit]]
