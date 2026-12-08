# Month totals: the code snippet

Claude never adds money in its head. For a month total, run this in the code tool.

How to use:

1. Read the book (Drive connector, read file content).
2. Put the whole text into the `BOOK` string (a raw string, so backslashes stay).
3. Run `month_total(BOOK, "2026-12")`. Pass `main="USD"` only if the book has no `profile` line.
4. Quote the printed numbers. Do not change them.

What it does: strips Markdown escapes (`\#`, `\_`), splits glued lines, applies `fix` and `del`, merges a bank line with its manual twin, counts only `op` lines of that month (skips `transfer`, `trade`, `pnl`), converts other currencies with the latest `rate` line on or before the op's date (it also tries the inverse), and lists the rates it could not find. Ops with a missing rate are not counted: say which rates are missing and ask the person for them.

Plus = income, minus = spent. A refund is income here.

```python
import re
from datetime import date
from decimal import Decimal, ROUND_HALF_EVEN
from collections import defaultdict

def decs(c):
    return 0 if c in ("JPY", "KRW", "VND") else 8 if c in ("BTC", "ETH", "USDT", "USDC", "SOL") else 2

def minor(s):
    m = re.fullmatch(r"([+-]?)(\d+(?:\.\d+)?) ([A-Z0-9]+)", s.strip())
    if not m: return None
    c = m.group(3)
    v = int((Decimal(m.group(2)) * 10 ** decs(c)).quantize(Decimal(1), ROUND_HALF_EVEN))
    return (-v if m.group(1) == "-" else v), c

TYPES = "op|transfer|trade|pnl|rate|fix|del|balance|summary|profile|account|category|budget|rule|goal"

def read(text):
    text = text.lstrip("\ufeff")
    text = re.sub(r"\\([!-/:-@\[-`{-~])", r"\1", text)                       # markdown escapes
    text = re.sub(r"(id=[a-z0-9]{6})(?=(?:%s) \| )" % TYPES, r"\1\n", text)  # glued lines
    out = []
    for raw in text.splitlines():
        l = raw.strip()
        if not l or l.startswith("#"): continue
        p = l.split(" | ")
        kv = dict(x.split("=", 1) for x in p[1:] if re.match(r"[a-z_.]+=", x))
        pos = [x for x in p[1:] if not re.match(r"[a-z_.]+=", x)]
        out.append((p[0], pos, kv))
    return out

def month_total(text, month, main=None):
    ops, dels, fixes, rates = {}, set(), [], {}
    for t, pos, kv in read(text):
        if t == "profile" and "currency" in kv and main is None: main = kv["currency"]
        if t == "op" and len(pos) >= 2 and "id" in kv:
            ops[kv["id"]] = {"date": pos[0], "amount": pos[1], "desc": pos[2] if len(pos) > 2 else "", **kv}
        elif t == "fix": fixes.append(kv)
        elif t == "del": dels.add(kv.get("id"))
        elif t == "rate" and len(pos) >= 2:
            m = re.fullmatch(r"([A-Z0-9]+)/([A-Z0-9]+)=(\d+(?:\.\d+)?)", pos[1])
            if m: rates.setdefault((m[1], m[2]), []).append((pos[0][:10], Decimal(m[3])))
    for f in fixes:                                    # last fix wins
        o = ops.get(f.get("id"))
        if o: o.update({k: v for k, v in f.items() if k != "id"})
    def rate(a, b, d):
        if a == b: return Decimal(1)
        best = None
        for (x, y), lst in rates.items():
            if {x, y} != {a, b}: continue
            for rd, r in lst:
                if rd <= d[:10] and (best is None or rd >= best[0]):
                    best = (rd, r if (x, y) == (a, b) else Decimal(1) / r)
        return best[1] if best else None
    live = {i: o for i, o in ops.items() if i not in dels}
    seen = set()                                       # same bank_id = one op
    for i, o in list(live.items()):
        if o.get("bank_id"):
            if o["bank_id"] in seen: del live[i]
            seen.add(o["bank_id"])
    day = lambda o: date.fromisoformat(o["date"][:10])
    for b in [o for o in live.values() if o.get("src") == "bank"]:   # bank line + manual twin = one op
        for i, m in list(live.items()):
            if m.get("src") in ("app", "claude") and m["amount"].lstrip("+-") == b["amount"].lstrip("+-")                and m["amount"][0] == b["amount"][0] and abs((day(m) - day(b)).days) <= 1                and m.get("acc") in (None, b.get("acc")):
                b.setdefault("cat", m.get("cat", "?")); del live[i]; break
    inc = spent = n = 0; cats = defaultdict(int); missing = set()
    for i, o in live.items():
        if not o["date"].startswith(month): continue
        a = minor(o["amount"])
        if not a: continue
        m, c = a
        if c != main:
            r = rate(c, main, o["date"])
            if r is None: missing.add("%s/%s %s" % (c, main, o["date"][:10])); continue
            m = int((Decimal(m) / 10 ** decs(c) * r * 10 ** decs(main)).quantize(Decimal(1), ROUND_HALF_EVEN))
        n += 1
        if m < 0: spent -= m; cats[o.get("cat", "?")] -= m
        else: inc += m
    d = decs(main)
    f = lambda v: ("-" if v < 0 else "") + (("%d.%0*d" % (abs(v) // 10 ** d, d, abs(v) % 10 ** d)) if d else str(abs(v)))
    print("month", month, "currency", main, "ops counted", n)
    print("income", f(inc), "spent", f(spent), "net", f(inc - spent))
    for k, v in sorted(cats.items(), key=lambda kv: -kv[1]): print("c." + k, f(v))
    if missing: print("MISSING RATES (not counted):", ", ".join(sorted(missing)))

BOOK = r'''
(paste the book text here)
'''
month_total(BOOK, "2026-12")
```

If the code tool is not available: say so, and ask the person to open the dashboard (https://ai-bookkeeping.fullist.dev/app), which computes the same totals. Do not add the numbers yourself.
