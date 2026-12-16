# Exchange Pool Pricing Model

`exchange_pool_model.xlsx` prices a 3 to 5 unit Hartzell propeller exchange pool (King Air 350, King Air B200/C90, PC-12, Beech 1900D, plus one reserve slot). It tests whether the pool earns its capital when Arrow owns the units, and when an investor owns them on consignment. Serves Opportunity 3 and the Month-6 test.

**All input values are placeholders, not Arrow data.** Treat outputs as structure, not as a forecast.

## Files

| File | Purpose |
| --- | --- |
| `build_exchange_pool_model.py` | Generates the workbook. Every output is a live formula. |
| `exchange_pool_model.xlsx` | Generated workbook with placeholder inputs. |

Regenerate it with:

```bash
python build_exchange_pool_model.py
```

## Sheets

| Sheet | Content |
| --- | --- |
| Summary | KPIs for the selected scenario and funding mode; a 5x5 sensitivity grid of demand against exchange fee; a reconciliation check |
| Inputs | Yellow cells only: global assumptions, scenario multipliers, and per-propeller inputs |
| Economics | Capacity, utilisation, margin per exchange, owned and consignment economics for each slot |
| Read me | Mechanics, gates and what the model leaves out |

## Key design choice: incremental margin

Total margin counts overhaul margin that Arrow would often earn anyway if the customer simply sent the propeller in for overhaul. The model judges the pool on **incremental margin**:

> incremental margin = exchange fee − freight − expected BER cost + (share of exchanges that are new business × overhaul margin)

## Placeholder results (for reading the model only)

| Scenario | Mode | Utilisation | Arrow net incremental contribution | Arrow capital | Return before capital charge / investor yield |
| --- | --- | --- | --- | --- | --- |
| Base | Owned | 94% | $109k | $350k | 43% return, 2.3-year payback |
| Base | Consignment | 94% | $109k | $0 | investor 12% |
| Downside | Owned | 62% | $24k | $350k | 19% return, 5.3-year payback |
| Downside | Consignment | 62% | $49k | $0 | investor 4.8% |

What this shows about how the model behaves (not about the market):
1. **Utilisation drives the result.** With a 62-day cycle, one unit can turn about 6 times a year. King Air and PC-12 demand already runs at capacity in the base case, so unmet demand is the signal to add a second unit.
2. **Consignment moves downside risk to the investor.** At these inputs Arrow earns about the same with no capital in the base case, and twice as much as owning in the downside. That supports the order "zero-capital first, SPV second" (AVLOG-18).
3. **Measured on these inputs, investor yield is close to cost of capital.** Do not quote any yield externally until it rests on real data. The superseded 15 to 21% engine-yield claim is the precedent to avoid.

## To make it real

1. Replace the inputs with Arrow's overhaul history by propeller model: overhaul price, internal cost, TAT, BER rate and request volumes.
2. Get acquisition and core-charge quotes for serviceable exchange units.
3. Close gates A1 to A3 (Textron and Hartzell authorisations) before live use. Close L1 (investor structures) before any consignment or SPV conversation.

Keep filled copies with real figures **outside the repository**, or name them `*_actuals.xlsx`; that pattern is git-ignored.

## Not modelled

Tax, VAT and customs duty, FX, US export-control compliance cost, AOG premiums, rental income, and part-number-level differences between propeller configurations.
