"""Generate the Arrow propeller exchange pool pricing model (exchange_pool_model.xlsx).

Every output cell is a live Excel formula driven by the Inputs sheet.
All input values shipped here are PLACEHOLDERS, not Arrow data. Replace them with
Arrow's overhaul history in a local copy; do not commit real pricing (see ../README.md).

Usage:
    python build_exchange_pool_model.py [output_path]
"""

import sys
from pathlib import Path

from openpyxl import Workbook
from openpyxl.comments import Comment
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.worksheet.datavalidation import DataValidation

FONT = "Arial"
BLUE = "0000FF"
GREEN = "008000"
BLACK = "000000"
NAVY = "1F3A5F"
YELLOW = PatternFill("solid", fgColor="FFFF00")
HEAD_FILL = PatternFill("solid", fgColor=NAVY)
SUB_FILL = PatternFill("solid", fgColor="DCE6F1")
THIN = Side(style="thin", color="BFBFBF")
BOX = Border(top=THIN, bottom=THIN, left=THIN, right=THIN)

USD = '$#,##0;($#,##0);"-"'
PCT = '0.0%;(0.0%);"-"'
NUM1 = '#,##0.0;(#,##0.0);"-"'
NUM0 = '#,##0;(#,##0);"-"'
MULT = '0.00"x"'
YRS = '0.0" yrs";(0.0" yrs");"-"'

MODEL_COLS = ["C", "D", "E", "F", "G"]
TOTAL_COL = "H"
ECON = "Economics"  # sheet name without spaces: no quoting needed


def f(color=BLACK, bold=False, size=10, italic=False):
    return Font(name=FONT, color=color, bold=bold, size=size, italic=italic)


def style(cell, color=BLACK, fmt=None, bold=False, fill=None):
    cell.font = f(color, bold)
    if fmt:
        cell.number_format = fmt
    if fill:
        cell.fill = fill
    cell.border = BOX


def header(ws, row, labels, start_col=1):
    for i, label in enumerate(labels):
        c = ws.cell(row=row, column=start_col + i, value=label)
        c.font = f("FFFFFF", bold=True)
        c.fill = HEAD_FILL
        c.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
        c.border = BOX


def section(ws, row, text, width=9):
    for col in range(1, width + 1):
        ws.cell(row=row, column=col).fill = SUB_FILL
    ws.cell(row=row, column=1, value=text).font = f(NAVY, bold=True)


# ---------------------------------------------------------------- Inputs
PLACEHOLDER = "PLACEHOLDER: replace with Arrow overhaul history / quotes"

MODELS = [
    # label, units, acq, demand, oh_price, fee, oh_cost, core, ber, freight, ret, tat, restock
    ("King Air 350", 1, 95000, 6, 32000, 6500, 22000, 60000, 0.05, 2500, 30, 25, 7),
    ("King Air B200 / C90", 1, 80000, 8, 28000, 5500, 19000, 50000, 0.05, 2500, 30, 25, 7),
    ("Pilatus PC-12", 1, 90000, 6, 30000, 6000, 21000, 55000, 0.05, 2500, 30, 25, 7),
    ("Beech 1900D", 1, 85000, 4, 30000, 6000, 21000, 55000, 0.05, 3000, 35, 25, 7),
    ("Reserve slot", 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0),
]

INPUT_ROWS = [  # row, label, unit, tuple index, format
    (21, "Pool units held", "count", 1, NUM0),
    (22, "Acquisition cost per serviceable unit", "USD", 2, USD),
    (23, "Exchange requests captured per year (base case)", "per yr", 3, NUM1),
    (24, "Customer flat-rate overhaul price for the returned core", "USD", 4, USD),
    (25, "Exchange fee (premium over overhaul price)", "USD", 5, USD),
    (26, "Arrow internal overhaul cost (parts + labour)", "USD", 6, USD),
    (27, "Core charge (payable if core not returned or BER)", "USD", 7, USD),
    (28, "Beyond-economical-repair (BER) rate", "%", 8, PCT),
    (29, "Freight per exchange borne by Arrow (out + core in)", "USD", 9, USD),
    (30, "Core return time", "days", 10, NUM0),
    (31, "Overhaul turnaround time (Kolkata)", "days", 11, NUM0),
    (32, "Re-certification, restock and dispatch", "days", 12, NUM0),
]


def build_inputs(wb):
    ws = wb.active
    ws.title = "Inputs"
    ws["A1"] = "Arrow propeller exchange pool: inputs"
    ws["A1"].font = f(NAVY, bold=True, size=14)
    ws["A2"] = ("Edit yellow cells only. Blue text = input. All values shipped are PLACEHOLDERS, "
                "not Arrow data.")
    ws["A2"].font = f(italic=True)

    section(ws, 4, "Global assumptions")
    rows = [
        (5, "Scenario applied", "", "Base", None, "Choose Base / Downside / Upside"),
        (6, "Funding mode", "", "Owned", None,
         "Owned = Arrow buys the units. Consignment = investor-owned units (zero-capital route, AVLOG-18)"),
        (7, "Cost of capital", "% / yr", 0.12, PCT, PLACEHOLDER),
        (8, "Holding cost: insurance, storage, admin", "% of pool value / yr", 0.03, PCT, PLACEHOLDER),
        (9, "Share of exchanges that are new business", "%", 0.50, PCT,
         "Exchanges whose overhaul would NOT have come to Arrow without the pool. Drives incremental view."),
        (10, "Investor share of exchange fees (consignment)", "%", 0.50, PCT,
         "Investor bears holding and BER cost; Arrow bears freight and keeps overhaul margin"),
        (11, "Days per year", "days", 365, NUM0, "Fixed"),
    ]
    for r, label, unit, val, fmt, note in rows:
        ws.cell(r, 1, label).font = f()
        ws.cell(r, 2, unit).font = f()
        c = ws.cell(r, 3, val)
        style(c, BLUE, fmt, fill=YELLOW)
        ws.cell(r, 8, note).font = f(italic=True)

    dv1 = DataValidation(type="list", formula1='"Base,Downside,Upside"', allow_blank=False)
    dv2 = DataValidation(type="list", formula1='"Owned,Consignment"', allow_blank=False)
    ws.add_data_validation(dv1)
    ws.add_data_validation(dv2)
    dv1.add("C5")
    dv2.add("C6")

    section(ws, 13, "Scenario multipliers (applied to base-case inputs)")
    header(ws, 14, ["Scenario", "", "Demand", "Exchange fee", "Overhaul cost"])
    scen = [("Base", 1, 1, 1), ("Downside", 0.6, 0.8, 1.1), ("Upside", 1.3, 1.1, 0.95)]
    for i, (name, d, fee, cost) in enumerate(scen):
        r = 15 + i
        style(ws.cell(r, 1, name), BLUE)
        for col, v in zip(("C", "D", "E"), (d, fee, cost)):
            style(ws[f"{col}{r}"], BLUE, MULT, fill=YELLOW)
            ws[f"{col}{r}"] = v
    ws.cell(18, 1, "Active").font = f(bold=True)
    for col in ("C", "D", "E"):
        c = ws[f"{col}18"]
        c.value = f"=INDEX({col}15:{col}17,MATCH($C$5,$A$15:$A$17,0))"
        style(c, BLACK, MULT, bold=True)
    ws["H18"] = "Downside: demand -40%, fee -20%, overhaul cost +10%. Upside: +30%, +10%, -5%."
    ws["H18"].font = f(italic=True)

    section(ws, 20, "Per-propeller inputs (one column per pool slot; part numbers to be confirmed)")
    header(ws, 19, ["Input", "Unit"] + [m[0] for m in MODELS] + ["", "Source / note"])
    for r, label, unit, idx, fmt in INPUT_ROWS:
        ws.cell(r, 1, label).font = f()
        ws.cell(r, 2, unit).font = f()
        for col, m in zip(MODEL_COLS, MODELS):
            c = ws[f"{col}{r}"]
            c.value = m[idx]
            style(c, BLUE, fmt, fill=YELLOW)
        ws.cell(r, 9, PLACEHOLDER).font = f(italic=True)
    ws["I21"] = "Pool sizing: 3 to 5 units for top King Air and PC-12 props (AVLOG-17, AVLOG-18). Do not size from King Air fleet count (AVLOG-8)."
    ws["I28"] = "PLACEHOLDER. Expected BER cost = rate x max(0, acquisition - core charge - overhaul cost avoided)"
    ws["C21"].comment = Comment("Example row: these placeholder values show the expected format.", "Model")

    ws.column_dimensions["A"].width = 52
    ws.column_dimensions["B"].width = 18
    for col in MODEL_COLS:
        ws.column_dimensions[col].width = 17
    ws.column_dimensions["H"].width = 4
    ws.column_dimensions["I"].width = 70
    # global notes sit in column H; widen via wrap instead
    for r in range(5, 12):
        ws.cell(r, 8).alignment = Alignment(wrap_text=False)
    ws.freeze_panes = "C20"
    return ws


# ---------------------------------------------------------------- Economics
def inp(col, row):
    return f"Inputs!{col}{row}"


ECON_ROWS = []  # (row, label, formula_template using {c}, fmt, total_kind)
# total_kind: "sum", "none", or a formula string for column H


def build_economics(wb):
    ws = wb.create_sheet(ECON)
    ws["A1"] = "Unit economics by pool slot"
    ws["A1"].font = f(NAVY, bold=True, size=14)
    ws["A2"] = "All cells are formulas. Green = linked from Inputs. Scenario multipliers applied."
    ws["A2"].font = f(italic=True)
    header(ws, 3, ["Line", "Unit"] + [f"=Inputs!{c}19" for c in MODEL_COLS] + ["Pool total"])

    D = "Inputs!$C$11"
    DM, FM, CM = "Inputs!$C$18", "Inputs!$D$18", "Inputs!$E$18"
    NEW, INV, COC, HOLD = "Inputs!$C$9", "Inputs!$C$10", "Inputs!$C$7", "Inputs!$C$8"
    MODE = "Inputs!$C$6"

    rows = [
        ("Capacity and utilisation", None, None, None, None),
        (5, "Pool units", "count", "=Inputs!{c}21", NUM0, "sum", GREEN),
        (6, "Unit cycle time (core return + TAT + restock)", "days",
         "=Inputs!{c}30+Inputs!{c}31+Inputs!{c}32", NUM0, "none", BLACK),
        (7, "Max exchanges per unit per year", "per yr",
         f"=IF({{c}}6>0,{D}/{{c}}6,0)", NUM1, "none", BLACK),
        (8, "Pool capacity", "exch / yr", "={c}5*{c}7", NUM1, "sum", BLACK),
        (9, "Exchange demand (scenario)", "exch / yr", f"=Inputs!{{c}}23*{DM}", NUM1, "sum", BLACK),
        (10, "Exchanges served", "exch / yr", "=MIN({c}9,{c}8)", NUM1, "sum", BLACK),
        (11, "Utilisation", "%", "=IF({c}8>0,{c}10/{c}8,0)", PCT, "=IF(H8>0,H10/H8,0)", BLACK),
        (12, "Unmet demand (signal to add units)", "exch / yr", "={c}9-{c}10", NUM1, "sum", BLACK),
        ("Per exchange", None, None, None, None),
        (14, "Exchange fee (scenario)", "USD", f"=Inputs!{{c}}25*{FM}", USD, "none", BLACK),
        (15, "Overhaul price billed", "USD", "=Inputs!{c}24", USD, "none", GREEN),
        (16, "Overhaul cost (scenario)", "USD", f"=Inputs!{{c}}26*{CM}", USD, "none", BLACK),
        (17, "Overhaul margin", "USD", "={c}15-{c}16", USD, "none", BLACK),
        (18, "Freight borne by Arrow", "USD", "=Inputs!{c}29", USD, "none", GREEN),
        (19, "Expected BER cost", "USD",
         "=Inputs!{c}28*MAX(0,Inputs!{c}22-Inputs!{c}27-{c}16)", USD, "none", BLACK),
        (20, "Total margin per exchange", "USD", "={c}14+{c}17-{c}18-{c}19", USD, "none", BLACK),
        (21, "Incremental margin per exchange (vs. no pool)", "USD",
         f"={{c}}14-{{c}}18-{{c}}19+{NEW}*{{c}}17", USD, "none", BLACK),
        ("Annual: Arrow owns the pool", None, None, None, None),
        (23, "Pool capital", "USD", "={c}5*Inputs!{c}22", USD, "sum", BLACK),
        (24, "Holding cost", "USD / yr", f"={{c}}23*{HOLD}", USD, "sum", BLACK),
        (25, "Capital charge", "USD / yr", f"={{c}}23*{COC}", USD, "sum", BLACK),
        (26, "Total gross margin (incl. overhaul Arrow may earn anyway)", "USD / yr",
         "={c}10*{c}20", USD, "sum", BLACK),
        (27, "Incremental gross margin", "USD / yr", "={c}10*{c}21", USD, "sum", BLACK),
        (28, "Arrow net incremental contribution after capital charge", "USD / yr",
         "={c}27-{c}24-{c}25", USD, "sum", BLACK),
        (29, "Incremental return on pool capital (before capital charge)", "%",
         "=IF({c}23>0,({c}27-{c}24)/{c}23,0)", PCT, "=IF(H23>0,(H27-H24)/H23,0)", BLACK),
        (30, "Payback", "years",
         "=IF({c}27-{c}24>0,{c}23/({c}27-{c}24),0)", YRS, "=IF(H27-H24>0,H23/(H27-H24),0)", BLACK),
        (31, "Breakeven exchanges per year (covers holding + capital charge)", "exch / yr",
         "=IF({c}21>0,({c}24+{c}25)/{c}21,0)", NUM1, "sum", BLACK),
        ("Annual: consignment (investor owns the units)", None, None, None, None),
        (33, "Investor exchange-fee income", "USD / yr", f"={{c}}10*{{c}}14*{INV}", USD, "sum", BLACK),
        (34, "Investor BER cost", "USD / yr", "={c}10*{c}19", USD, "sum", BLACK),
        (35, "Investor net income after holding cost", "USD / yr", "={c}33-{c}34-{c}24", USD, "sum", BLACK),
        (36, "Investor cash yield on capital", "%", "=IF({c}23>0,{c}35/{c}23,0)", PCT,
         "=IF(H23>0,H35/H23,0)", BLACK),
        (37, "Arrow net incremental contribution", "USD / yr",
         f"={{c}}10*({{c}}14*(1-{INV})-{{c}}18)+{{c}}10*{NEW}*{{c}}17", USD, "sum", BLACK),
        ("Selected funding mode", None, None, None, None),
        (39, "Arrow net incremental contribution", "USD / yr",
         f'=IF({MODE}="Owned",{{c}}28,{{c}}37)', USD, "sum", BLACK),
        (40, "Arrow capital deployed", "USD", f'=IF({MODE}="Owned",{{c}}23,0)', USD, "sum", BLACK),
    ]
    sec_row = {"Capacity and utilisation": 4, "Per exchange": 13,
               "Annual: Arrow owns the pool": 22,
               "Annual: consignment (investor owns the units)": 32,
               "Selected funding mode": 38}
    for item in rows:
        if item[1] is None:
            section(ws, sec_row[item[0]], item[0], width=8)
            continue
        r, label, unit, tmpl, fmt, total, color = item
        ws.cell(r, 1, label).font = f()
        ws.cell(r, 2, unit).font = f()
        for col in MODEL_COLS:
            c = ws[f"{col}{r}"]
            c.value = tmpl.format(c=col)
            style(c, color, fmt)
        t = ws[f"{TOTAL_COL}{r}"]
        if total == "sum":
            t.value = f"=SUM(C{r}:G{r})"
        elif total != "none":
            t.value = total
        style(t, BLACK, fmt, bold=True)
    ws["A42"] = ("Incremental view: exchange fee, less freight and BER, plus overhaul margin only on the "
                 "share of exchanges that are new business (Inputs C9). Use this, not total margin, "
                 "to judge whether the pool earns its capital.")
    ws["A42"].font = f(italic=True)
    ws.column_dimensions["A"].width = 58
    ws.column_dimensions["B"].width = 12
    for col in MODEL_COLS + [TOTAL_COL]:
        ws.column_dimensions[col].width = 17
    ws.freeze_panes = "C4"
    return ws


# ---------------------------------------------------------------- Summary
def build_summary(wb):
    ws = wb.create_sheet("Summary", 0)
    ws["A1"] = "Arrow propeller exchange pool: summary"
    ws["A1"].font = f(NAVY, bold=True, size=14)
    ws["A2"] = "PLACEHOLDER INPUTS: illustrative only until replaced with Arrow overhaul history."
    ws["A2"].font = f("C00000", bold=True)

    header(ws, 4, ["Metric", "Value", "Note"])
    E = ECON
    kpis = [
        ("Scenario", "=Inputs!C5", None, GREEN, ""),
        ("Funding mode", "=Inputs!C6", None, GREEN, ""),
        ("Pool units", f"={E}!H5", NUM0, GREEN, "Target 3 to 5 (AVLOG-17/18)"),
        ("Exchanges served per year", f"={E}!H10", NUM1, GREEN, ""),
        ("Pool utilisation", f"={E}!H11", PCT, GREEN, ""),
        ("Unmet demand per year", f"={E}!H12", NUM1, GREEN, "Above zero means demand exceeds capacity"),
        ("Total gross margin", f"={E}!H26", USD, GREEN, "Includes overhaul margin Arrow may earn anyway"),
        ("Incremental gross margin", f"={E}!H27", USD, GREEN, "What the pool adds"),
        ("Arrow capital deployed", f"={E}!H40", USD, GREEN, "Selected funding mode"),
        ("Arrow net incremental contribution", f"={E}!H39", USD, GREEN, "Selected funding mode, after capital charge if owned"),
        ("Owned: incremental return on capital", f"={E}!H29", PCT, GREEN, "Before capital charge"),
        ("Owned: payback", f"={E}!H30", YRS, GREEN, "Dash = never pays back"),
        ("Consignment: investor cash yield", f"={E}!H36", PCT, GREEN, "Before investor's own cost of capital"),
    ]
    for i, (label, formula, fmt, color, note) in enumerate(kpis):
        r = 5 + i
        ws.cell(r, 1, label).font = f()
        c = ws.cell(r, 2, formula)
        style(c, color, fmt, bold=True)
        ws.cell(r, 3, note).font = f(italic=True)

    # Sensitivity grid: owned-mode Arrow net incremental contribution
    top = 20
    ws.cell(top, 1, "Sensitivity: owned mode, Arrow net incremental contribution (USD / yr)").font = f(NAVY, bold=True)
    ws.cell(top + 1, 1, ("Rows = demand multiplier, columns = exchange-fee multiplier, both on base-case inputs. "
                         "Overhaul cost uses the active scenario.")).font = f(italic=True)
    dms = [0.5, 0.75, 1.0, 1.25, 1.5]
    fms = [0.8, 0.9, 1.0, 1.1, 1.2]
    hr = top + 2
    ws.cell(hr, 2, "Demand \\ Fee").font = f(bold=True)
    for j, fm in enumerate(fms):
        c = ws.cell(hr, 3 + j, fm)
        style(c, BLUE, MULT, bold=True, fill=YELLOW)
    for i, dm in enumerate(dms):
        r = hr + 1 + i
        c = ws.cell(r, 2, dm)
        style(c, BLUE, MULT, bold=True, fill=YELLOW)
        for j in range(len(fms)):
            col = chr(ord("C") + j)
            dem = f"(Inputs!$C$23:$G$23*$B{r})"
            cap = f"{E}!$C$8:$G$8"
            served = f"(({dem}+{cap}-ABS({dem}-{cap}))/2)"
            margin = (f"(Inputs!$C$25:$G$25*{col}${hr}-{E}!$C$18:$G$18-{E}!$C$19:$G$19"
                      f"+Inputs!$C$9*{E}!$C$17:$G$17)")
            cell = ws[f"{col}{r}"]
            cell.value = f"=SUMPRODUCT({served},{margin})-{E}!$H$24-{E}!$H$25"
            style(cell, BLACK, USD)
    chk = hr + 7
    ws.cell(chk, 1, "Check: grid centre equals model (Base scenario only)").font = f(italic=True)
    c = ws.cell(chk, 2, f'=IF(Inputs!$C$5="Base",IF(ABS(E{hr + 3}-{E}!H28)<1,"OK","MISMATCH"),"n/a")')
    style(c, BLACK, None, bold=True)

    ws.column_dimensions["A"].width = 44
    ws.column_dimensions["B"].width = 16
    for col in "CDEFG":
        ws.column_dimensions[col].width = 16
    ws.column_dimensions["C"].width = 16
    return ws


def build_readme(wb):
    ws = wb.create_sheet("Read me")
    lines = [
        ("Arrow propeller exchange pool pricing model", True),
        ("", False),
        ("Purpose", True),
        ("Prices a 3 to 5 unit Hartzell propeller exchange pool (King Air, PC-12, 1900D) and tests whether it "
         "earns its capital, under owned and consignment funding. Serves Opportunity 3 and the Month-6 test "
         "(pool running for 3 months by July 2027).", False),
        ("", False),
        ("How to use", True),
        ("1. Edit only yellow cells on Inputs. Blue text = input, black = formula, green = link from another sheet.", False),
        ("2. Pick scenario (Inputs C5) and funding mode (Inputs C6).", False),
        ("3. Read Summary. Judge the pool on INCREMENTAL margin, not total margin.", False),
        ("", False),
        ("Mechanics", True),
        ("Customer receives a serviceable unit at once, returns the core, pays flat overhaul price + exchange fee.", False),
        ("Arrow overhauls the core in Kolkata and it re-enters the pool. Cycle = core return + TAT + restock.", False),
        ("If the core is BER, the customer pays the core charge and Arrow replaces the unit.", False),
        ("Consignment: investor owns units, earns a share of exchange fees, bears holding and BER cost.", False),
        ("", False),
        ("Status and gates", True),
        ("All inputs are PLACEHOLDERS, not Arrow data. Replace with Arrow overhaul history by model.", False),
        ("Do not commit real pricing to the repository until a data policy is agreed.", False),
        ("Blocked for live use by: Textron scope (A1), Hartzell exchange and export authorisation (A2, A3).", False),
        ("Consignment / SPV use also needs UAE and India legal advice on outside investors (L1).", False),
        ("Not modelled: tax, VAT/customs duty, FX, US export-control costs, AOG premiums, rental income.", False),
    ]
    for i, (text, bold) in enumerate(lines, start=1):
        c = ws.cell(i, 1, text)
        c.font = f(NAVY if bold else BLACK, bold=bold, size=12 if i == 1 else 10)
        c.alignment = Alignment(wrap_text=True, vertical="top")
    ws.column_dimensions["A"].width = 120


def main():
    out = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).with_name("exchange_pool_model.xlsx")
    wb = Workbook()
    build_inputs(wb)
    build_economics(wb)
    build_summary(wb)
    build_readme(wb)
    wb.active = 0
    wb.save(out)
    print(out)


if __name__ == "__main__":
    main()
