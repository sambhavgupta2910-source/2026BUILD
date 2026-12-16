# Build Backlog

Candidate tools and analyses for the Arrow aviation workstream, mapped to the ranked opportunities in `context/2026-12-16-aviation-pool.md`. Order follows the February 2027 start and the Month-6 test.

| Priority | Build | Serves | Inputs needed | Blocked by | Status |
| --- | --- | --- | --- | --- | --- |
| 1 | **Top-50 parts ranking** (the dashboard's most-requested part numbers chart is the first cut) for East and Southern Africa turboprop fleets | Opp. 1 | Arrow sales and quote history by part number; fleet mix | Data policy for this folder | Not started |
| 2 | **Operator target list** (40 to 60 operators) with fleet, base and contact status | Opp. 1, 2 | Registries, AVLOG-1, Africa representation report | C2 (tail-number check) | Not started |
| 3 | **Exchange pool pricing model**: 3 to 5 units for top King Air and PC-12 props; core value, overhaul cost, exchange fee, turn time, utilisation | Opp. 3 | Arrow overhaul history by model | A1, A2, A3 | Built with placeholders: `models/` |
| 4 | **Dispatch route comparison**: Sharjah stock versus India dispatch on one real hard-to-fill request | Opp. 5 | One live request; freight, duty and lead-time quotes | L2 | Not started |
| 5 | **Month-6 scorecard**: customers, reorders, pool utilisation, registration status, monthly P&L | Month-6 test | Monthly figures from February 2027 | Scope agreed in January meeting | Built inside `dashboard/` (Overview). Targets are editable |
| 6 | **Pool funding scenarios**: zero-capital, SPV with 3 to 5 investors, trade-finance line | Opp. 4 | Output of build 3 | L1 | Not started |

## Not in scope

- Engine leasing models (superseded).
- Structured finance layer (warehouse, ABS, club deals): Year 3 at the earliest.
- Charter brokerage: held to a 90-day validation with a £25k to £30k cap; no build until its gates are met.

## Built

- **Operations dashboard** (`dashboard/`): 9 pages, alerts and Month-6 scorecard, reading 12 CSV exports. Demo data is synthetic.
