"""Generate the SYNTHETIC demo dataset for the Arrow operations dashboard.

Deterministic (fixed seed). Every file follows DATA_CONTRACT.md exactly, so the same
code path that reads this demo reads Arrow's real exports.

Nothing here is Arrow data. Customer names are invented labels; part numbers carry a
SYN- prefix; every customer row has synthetic=true.

Usage:
    python tools/generate_demo.py            # writes ../demo/*.csv
"""

import csv
import random
from datetime import date, datetime, timedelta
from pathlib import Path

SEED = 20261216
AS_OF = date(2026, 12, 15)
START = date(2026, 1, 1)
FX_INR = 85.0  # demo only; must match demo settings in app.js
OUT = Path(__file__).resolve().parent.parent / "demo"

rng = random.Random(SEED)


def iso(d):
    return d.isoformat() if isinstance(d, date) and not isinstance(d, datetime) else d.strftime("%Y-%m-%dT%H:%M")


def rand_dt(d0, d1):
    span = (d1 - d0).days
    d = d0 + timedelta(days=rng.randint(0, max(span, 0)))
    return datetime(d.year, d.month, d.day, rng.randint(6, 20), rng.choice([0, 15, 30, 45]))


def write(name, rows, cols):
    OUT.mkdir(parents=True, exist_ok=True)
    with open(OUT / name, "w", newline="") as fh:
        w = csv.DictWriter(fh, fieldnames=cols)
        w.writeheader()
        for r in rows:
            w.writerow({c: r.get(c, "") for c in cols})


# ------------------------------------------------------------------ customers
COUNTRIES = [
    ("India", "IN", 16, ["operator", "ga", "defense", "govt", "mro", "airline"]),
    ("United Arab Emirates", "AE", 5, ["operator", "mro", "defense", "ga"]),
    ("Saudi Arabia", "SA", 2, ["operator", "mro"]),
    ("Oman", "OM", 1, ["operator"]),
    ("Kenya", "KE", 5, ["operator", "mro", "ga"]),
    ("Tanzania", "TZ", 3, ["operator", "ga"]),
    ("Uganda", "UG", 2, ["operator"]),
    ("Ethiopia", "ET", 1, ["mro"]),
    ("South Africa", "ZA", 3, ["mro", "operator"]),
    ("Botswana", "BW", 1, ["operator"]),
    ("Zambia", "ZM", 1, ["operator"]),
    ("Nigeria", "NG", 2, ["operator"]),
]
LABEL = {"operator": "Operator", "ga": "Flight School", "defense": "Defence Unit",
         "govt": "Govt Flight", "mro": "MRO", "airline": "Regional Airline"}

customers = []
for country, code, n, types in COUNTRIES:
    for i in range(1, n + 1):
        t = rng.choice(types)
        customers.append({
            "id": f"cust_{code.lower()}{i:02d}",
            "name": f"{LABEL[t]} {code}-{i:02d} (synthetic)",
            "type": t,
            "country": country,
            "region": "",
            "synthetic": "true",
        })
cust_weight = {c["id"]: (3.0 if c["country"] == "India" else 1.6 if c["country"] in ("United Arab Emirates", "Kenya") else 1.0) for c in customers}

# ------------------------------------------------------------------ parts
FAMILIES = [
    (61, "Propeller blade / hub component", 1800, 9000, True),
    (61, "Propeller governor / de-ice boot", 2500, 14000, True),
    (72, "PT6A engine component", 900, 22000, True),
    (73, "Fuel control / nozzle", 1200, 9000, True),
    (32, "Landing gear / brake assembly", 600, 7000, True),
    (34, "Navigation unit", 1500, 18000, True),
    (23, "Headset / communications", 250, 1200, True),
    (24, "Starter-generator / electrical", 1500, 12000, True),
    (30, "Ice protection component", 400, 4000, True),
    (21, "Air conditioning component", 500, 6000, True),
    (25, "Cabin equipment", 150, 2500, False),
]
parts = []
for i in range(80):
    ata, desc, lo, hi, us = FAMILIES[i % len(FAMILIES)]
    cost = round(rng.uniform(lo, hi), -1)
    parts.append({"pn": f"SYN-{ata}-{1000 + i}", "ata": ata, "desc": desc, "cost": cost, "us": us})
part_w = [1.0 / (1 + i * 0.08) for i in range(len(parts))]  # long tail of demand

# ------------------------------------------------------------------ RFQs, quotes, orders
rfq_rows, quote_rows, order_rows, aog_rows, trace_rows = [], [], [], [], []
LOST = ["Price", "Lead time", "No stock / no source", "Customer cancelled", "Lost to OEM direct"]
CHANNELS = ["email", "email", "email", "whatsapp", "whatsapp", "phone", "form", "portal"]
cust_ids = [c["id"] for c in customers]
cust_by_id = {c["id"]: c for c in customers}

n_rfq = 420
for k in range(n_rfq):
    rid = f"rfq_{k + 1:05d}"
    cid = rng.choices(cust_ids, weights=[cust_weight[c] for c in cust_ids])[0]
    cust = cust_by_id[cid]
    # demand grows through the year; Africa starts mid-year
    while True:
        received = rand_dt(START, AS_OF)
        africa = cust["country"] not in ("India", "United Arab Emirates", "Saudi Arabia", "Oman")
        if not africa or received.date() >= date(2026, 5, 1) or rng.random() < 0.15:
            break
    urgency = rng.choices(["aog", "critical", "routine"], weights=[0.12, 0.23, 0.65])[0]
    age = (AS_OF - received.date()).days
    nlines = rng.choices([1, 2, 3], weights=[0.6, 0.28, 0.12])[0]
    lines = rng.choices(parts, weights=part_w, k=nlines)
    export_flag = any(p["us"] for p in lines) and cust["type"] in ("defense", "govt")

    if age < 3:
        status = rng.choice(["new", "triaged"])
    elif age < 12:
        status = rng.choices(["triaged", "quoted", "won", "lost"], weights=[0.15, 0.45, 0.25, 0.15])[0]
    else:
        status = rng.choices(["quoted", "won", "lost"], weights=[0.05, 0.42, 0.53])[0]

    for p in lines:
        rfq_rows.append({
            "rfq_id": rid, "received_at": iso(received), "channel": rng.choice(CHANNELS),
            "customer_id": cid, "end_user_type": cust["type"], "urgency": urgency,
            "export_control_review": str(export_flag).lower(), "status": status,
            "part_number": p["pn"], "qty": rng.choices([1, 1, 1, 2, 4], k=1)[0],
            "condition": rng.choice(["NEW", "NEW", "OH", "SV"]), "ata_chapter": p["ata"],
        })

    if urgency == "aog":
        sla = 120
        responded = received + timedelta(minutes=int(rng.lognormvariate(4.1, 0.7)))
        aog_rows.append({
            "id": f"aog_{k + 1:05d}", "rfq_id": rid, "opened_at": iso(received),
            "responded_at": iso(responded) if age >= 1 or rng.random() < 0.5 else "",
            "sla_minutes": sla, "resolved": str(status in ("won", "lost")).lower(),
        })

    if status in ("quoted", "won", "lost"):
        hrs = rng.uniform(1, 6) if urgency == "aog" else rng.uniform(6, 72)
        quoted = received + timedelta(hours=hrs)
        margin = round(rng.uniform(0.10, 0.30), 3)
        cost = sum(p["cost"] for p in lines)
        total = round(cost / (1 - margin), 2)
        approved = rng.random() > (0.25 if status == "quoted" else 0.0)
        outcome = {"quoted": "pending", "won": "won", "lost": "lost"}[status]
        qid = f"quo_{k + 1:05d}"
        quote_rows.append({
            "quote_id": qid, "rfq_id": rid, "quoted_at": iso(quoted), "total": total, "currency": "USD",
            "margin_pct": margin, "margin_floor_ok": str(margin >= 0.12).lower(),
            "approved_by_human": str(approved).lower(), "outcome": outcome,
            "lost_reason": rng.choice(LOST) if status == "lost" else "",
        })
        if status == "won":
            oid = f"ord_{k + 1:05d}"
            placed = quoted + timedelta(days=rng.randint(0, 6))
            if placed.date() > AS_OF:
                placed = datetime.combine(AS_OF, datetime.min.time()) + timedelta(hours=10)
            oage = (AS_OF - placed.date()).days
            ship_from = rng.choices(["Kolkata", "Sharjah", "Supplier direct"], weights=[0.5, 0.25, 0.25])[0]
            lead = rng.randint(1, 4) if urgency == "aog" else rng.randint(3, 25)
            shipped = placed + timedelta(days=lead) if oage > lead else None
            delivered = shipped + timedelta(days=rng.randint(2, 7)) if shipped and oage > lead + 7 else None
            st = "closed" if delivered and oage > 45 else "delivered" if delivered else "shipped" if shipped else rng.choice(["placed", "sourcing"])
            for p in lines:
                qty = 1
                order_rows.append({
                    "order_id": oid, "quote_id": qid, "customer_id": cid, "placed_at": iso(placed),
                    "status": st, "part_number": p["pn"], "qty": qty,
                    "unit_price": round(p["cost"] / (1 - margin), 2), "unit_cost": p["cost"], "currency": "USD",
                    "condition": "NEW", "ship_from": ship_from,
                    "shipped_at": iso(shipped) if shipped else "", "delivered_at": iso(delivered) if delivered else "",
                })
            if shipped and rng.random() > 0.025:
                trace_rows.append({"id": f"trc_{k + 1:05d}", "order_id": oid,
                                   "type": rng.choice(["8130-3", "8130-3", "easa_form_1", "coc"]),
                                   "issued_by": "Supplier QA (synthetic)", "file_ref": f"vault://demo/{oid}.pdf"})

write("customers.csv", customers, ["id", "name", "type", "country", "region", "synthetic"])
write("rfq_lines.csv", rfq_rows, ["rfq_id", "received_at", "channel", "customer_id", "end_user_type", "urgency",
                                  "export_control_review", "status", "part_number", "qty", "condition", "ata_chapter"])
write("quotes.csv", quote_rows, ["quote_id", "rfq_id", "quoted_at", "total", "currency", "margin_pct",
                                 "margin_floor_ok", "approved_by_human", "outcome", "lost_reason"])
write("order_lines.csv", order_rows, ["order_id", "quote_id", "customer_id", "placed_at", "status", "part_number",
                                      "qty", "unit_price", "unit_cost", "currency", "condition", "ship_from",
                                      "shipped_at", "delivered_at"])
write("aog_events.csv", aog_rows, ["id", "rfq_id", "opened_at", "responded_at", "sla_minutes", "resolved"])
write("trace_docs.csv", trace_rows, ["id", "order_id", "type", "issued_by", "file_ref"])

# ------------------------------------------------------------------ propeller shop
PROPS = [("King Air B200 / C90", 28000, 19000), ("King Air 350", 32000, 22000), ("Pilatus PC-12", 30000, 21000),
         ("Beech 1900D", 30000, 21000), ("Cessna Caravan", 22000, 15000), ("Diamond DA42", 9000, 6000),
         ("Dornier 228", 26000, 18000), ("ATR 72", 45000, 33000)]
wo_rows = []
for k in range(78):
    model, price, cost = rng.choices(PROPS, weights=[5, 2, 3, 2, 3, 2, 2, 1])[0]
    cid = rng.choices(cust_ids, weights=[cust_weight[c] for c in cust_ids])[0]
    received = rand_dt(START, AS_OF)
    tat = int(rng.gauss(26, 7)) + (8 if rng.random() < 0.15 else 0)
    tat = max(tat, 10)
    age = (AS_OF - received.date()).days
    ber = rng.random() < 0.05
    if age > tat:
        completed = received + timedelta(days=tat)
        status = "shipped" if age > tat + 4 else "completed"
    else:
        completed = None
        status = rng.choice(["received", "in_work", "in_work", "awaiting_parts"])
    wtype = rng.choices(["overhaul", "repair", "inspection"], weights=[0.65, 0.25, 0.10])[0]
    mult = {"overhaul": 1, "repair": 0.45, "inspection": 0.15}[wtype]
    wo_rows.append({
        "wo_id": f"wo_{k + 1:04d}", "customer_id": cid, "propeller_model": model,
        "serial_number": f"SYN{rng.randint(10000, 99999)}", "work_type": wtype,
        "received_at": iso(received), "completed_at": iso(completed) if completed else "", "status": status,
        "price": round(price * mult * rng.uniform(0.92, 1.08) * FX_INR, -2), "cost": round(cost * mult * rng.uniform(0.9, 1.15) * FX_INR, -2),
        "currency": "INR", "ber": str(ber).lower(),
    })
write("work_orders.csv", wo_rows, ["wo_id", "customer_id", "propeller_model", "serial_number", "work_type",
                                   "received_at", "completed_at", "status", "price", "cost", "currency", "ber"])

# ------------------------------------------------------------------ exchange pool
units = [("xu_01", "King Air 350", 95000), ("xu_02", "King Air B200 / C90", 80000),
         ("xu_03", "Pilatus PC-12", 90000), ("xu_04", "Beech 1900D", 85000)]
pool_start = date(2026, 6, 15)
unit_rows, ex_rows = [], []
fees = {"King Air 350": (6500, 32000, 22000), "King Air B200 / C90": (5500, 28000, 19000),
        "Pilatus PC-12": (6000, 30000, 21000), "Beech 1900D": (6000, 30000, 21000)}
intl = [c for c in cust_ids if cust_by_id[c]["country"] != "India"]
exn = 0
for uid, model, acq in units:
    t = datetime.combine(pool_start + timedelta(days=rng.randint(0, 20)), datetime.min.time()) + timedelta(hours=9)
    status = "on_shelf"
    while True:
        t += timedelta(days=rng.randint(4, 30))
        if t.date() > AS_OF:
            break
        exn += 1
        fee, ohp, ohc = fees[model]
        due = t + timedelta(days=30)
        ret_days = rng.choice([18, 22, 26, 30, 34, 45])
        core_back = t + timedelta(days=ret_days)
        overhaul_done = core_back + timedelta(days=rng.randint(20, 30))
        received = core_back if core_back.date() <= AS_OF else None
        ex_rows.append({
            "exchange_id": f"ex_{exn:03d}", "unit_id": uid, "customer_id": rng.choice(intl),
            "dispatched_at": iso(t), "core_due_at": iso(due.date()), "core_received_at": iso(received) if received else "",
            "exchange_fee": fee, "overhaul_price": ohp, "overhaul_cost": round(ohc * rng.uniform(0.95, 1.1)),
            "freight": rng.choice([2200, 2500, 2800, 3100]), "currency": "USD", "core_ber": str(rng.random() < 0.05).lower(),
        })
        if received is None:
            status = "with_customer"
            break
        if overhaul_done.date() > AS_OF:
            status = "in_overhaul"
            break
        t = overhaul_done + timedelta(days=5)
    unit_rows.append({"unit_id": uid, "propeller_model": model, "serial_number": f"SYNX{rng.randint(1000, 9999)}",
                      "acquisition_cost": acq, "currency": "USD", "acquired_at": iso(pool_start), "status": status})
write("exchange_units.csv", unit_rows, ["unit_id", "propeller_model", "serial_number", "acquisition_cost",
                                        "currency", "acquired_at", "status"])
write("exchanges.csv", ex_rows, ["exchange_id", "unit_id", "customer_id", "dispatched_at", "core_due_at",
                                 "core_received_at", "exchange_fee", "overhaul_price", "overhaul_cost", "freight",
                                 "currency", "core_ber"])

# ------------------------------------------------------------------ inventory
inv_rows = []
for p in parts:
    for loc in ("Kolkata", "Sharjah"):
        if loc == "Sharjah" and rng.random() < 0.55:
            continue
        if rng.random() < 0.25:
            continue
        last = AS_OF - timedelta(days=int(rng.expovariate(1 / 160)))
        inv_rows.append({"part_number": p["pn"], "description": p["desc"], "location": loc,
                         "condition": rng.choice(["NEW", "NEW", "OH", "SV"]), "qty_on_hand": rng.choice([1, 1, 2, 3, 5]),
                         "unit_cost": p["cost"], "currency": "USD", "last_movement_at": iso(last),
                         "us_origin": str(p["us"]).lower()})
write("inventory.csv", inv_rows, ["part_number", "description", "location", "condition", "qty_on_hand",
                                  "unit_cost", "currency", "last_movement_at", "us_origin"])

# ------------------------------------------------------------------ monthly P&L (Tally-style, INR)
pnl = []
m = date(2026, 1, 1)
while m < date(2026, 12, 1):
    nxt = date(m.year + (m.month == 12), m.month % 12 + 1, 1)
    def inmonth(s):
        return s and m.isoformat() <= s[:10] < nxt.isoformat()
    parts_rev = sum(float(r["unit_price"]) * r["qty"] for r in order_rows if inmonth(r["placed_at"]))
    parts_cogs = sum(float(r["unit_cost"]) * r["qty"] for r in order_rows if inmonth(r["placed_at"]))
    mro_rev = sum(float(r["price"]) for r in wo_rows if inmonth(r["completed_at"])) / FX_INR
    mro_cogs = sum(float(r["cost"]) for r in wo_rows if inmonth(r["completed_at"])) / FX_INR
    ex_rev = sum(float(r["exchange_fee"]) + float(r["overhaul_price"]) for r in ex_rows if inmonth(r["dispatched_at"]))
    ex_cogs = sum(float(r["overhaul_cost"]) + float(r["freight"]) for r in ex_rows if inmonth(r["dispatched_at"]))
    pnl.append({"month": m.strftime("%Y-%m"), "revenue_parts": round(parts_rev * FX_INR, -3),
                "revenue_mro": round(mro_rev * FX_INR, -3), "revenue_exchange": round(ex_rev * FX_INR, -3),
                "cogs": round((parts_cogs + mro_cogs + ex_cogs) * FX_INR, -3),
                "opex": round(rng.uniform(5.2, 6.4) * 1e6, -3), "currency": "INR"})
    m = nxt
write("pnl_monthly.csv", pnl, ["month", "revenue_parts", "revenue_mro", "revenue_exchange", "cogs", "opex", "currency"])

# ------------------------------------------------------------------ milestones (from VERIFICATION_TRACKER + Month-6)
ms = [
    ("A1", "Textron authorisation scope confirmed", "authorisation", "2027-01-31", "open"),
    ("A2", "Hartzell exchange and export authorisation", "authorisation", "2027-01-31", "in_progress"),
    ("A3", "Hartzell exchange programme scope", "authorisation", "2027-01-31", "open"),
    ("A5", "UAE armed forces registration filed", "month6", "2027-07-31", "open"),
    ("L1", "UAE / India investor structure advice", "legal", "2027-03-31", "open"),
    ("L2", "US export controls on re-exports", "legal", "2027-02-28", "in_progress"),
    ("L3", "Cape Town Convention applicability", "legal", "2027-04-30", "open"),
    ("C1", "Hartzell Middle East facility conflict", "verification", "2026-12-31", "verified"),
    ("M6-1", "Written scope, title, pay, profit share", "month6", "2027-01-31", "open"),
    ("M6-2", "Monthly P&L review with principal", "month6", "2027-03-05", "open"),
]
write("milestones.csv", [{"id": a, "item": b, "category": c, "owner": "Sambhav", "due_date": d, "status": e,
                          "evidence": "" if e != "verified" else "Demo evidence note"} for a, b, c, d, e in ms],
      ["id", "item", "category", "owner", "due_date", "status", "evidence"])

print(f"wrote demo to {OUT}: {len(customers)} customers, {n_rfq} RFQs, {len(order_rows)} order lines, "
      f"{len(wo_rows)} work orders, {len(ex_rows)} exchanges, {len(inv_rows)} stock lines")
