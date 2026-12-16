# Data Contract: Arrow Operations Dashboard

The dashboard reads **12 CSV files**. Field names and enum values follow the Arrow Space data contract (`arrow-space/docs/BUILD_PLAN.md` §3, branch `claude/nice-darwin-9q52dd`), flattened so each export is one row per line. The same files can later feed Arrow Space with no remapping.

Empty templates are in `templates/`, or use the **Template** buttons in the dashboard.

## General rules

| Rule | Detail |
| --- | --- |
| File names | Exactly as listed below (`customers.csv`, …). A prefix also works: `customers_2026-12.csv`. |
| Header row | Required. Column order is free. Extra columns are ignored. |
| Dates | `YYYY-MM-DD`, or `YYYY-MM-DDTHH:MM` for timestamps. Excel's "dd/mm/yyyy" is **not** read. |
| Money | Plain numbers, no symbols (`12500.50`). A `currency` column takes `USD`, `INR` or `AED`. If blank, the amount is read as USD. INR and AED are converted using the rates in Settings. |
| Booleans | `true` / `false` (`yes`, `y` and `1` also work). |
| IDs | Must be stable and must match across files: `customer_id` everywhere must equal an `id` in `customers.csv`. |
| Privacy | Files are read in the browser and kept in that browser's storage. Nothing is uploaded. Do not commit real exports to the repo. |

**Required** columns are marked ✱. If one is missing, the whole file is rejected and the Data tab says which column. Optional columns improve specific metrics.

---

## 1. `customers.csv`: who Arrow sells to

Likely source: customer master (Tally ledger or CRM sheet).

| Column | Type | Notes |
| --- | --- | --- |
| `id` ✱ | text | Stable customer ID |
| `name` ✱ | text | Company name |
| `type` ✱ | enum | `defense` `govt` `airline` `operator` `mro` `ga` |
| `country` ✱ | text | Full English name (`Kenya`, `United Arab Emirates`) |
| `region` | text | Optional override. If blank, it is derived from country: India / Middle East / East Africa / Southern Africa / West Africa / Other |

## 2. `rfq_lines.csv`: every inbound request, one row per part line

Likely source: RFQ log (email, WhatsApp, phone, web form). **This is the single most valuable file.** If Arrow logs nothing else, start here.

| Column | Type | Notes |
| --- | --- | --- |
| `rfq_id` ✱ | text | Same ID on every line of one RFQ |
| `received_at` ✱ | timestamp | When the request arrived |
| `customer_id` ✱ | text | → customers.id |
| `urgency` ✱ | enum | `aog` `critical` `routine` |
| `status` ✱ | enum | `new` `triaged` `quoted` `won` `lost` |
| `part_number` ✱ | text | OEM P/N as requested |
| `channel` | enum | `email` `whatsapp` `form` `phone` `portal` |
| `end_user_type` | enum | As customers.type. Drives export-control logic |
| `export_control_review` | bool | true if any line is US-origin and the end user is defence or government |
| `qty`, `condition`, `ata_chapter` | number / enum / number | `condition`: `NEW` `OH` `SV` `AR` |

## 3. `quotes.csv`: one row per quote sent

Likely source: quote register.

| Column | Type | Notes |
| --- | --- | --- |
| `quote_id` ✱, `rfq_id` ✱ | text | rfq_id → rfq_lines |
| `quoted_at` ✱ | timestamp | Time-to-quote is measured from `received_at` |
| `total` ✱ | money | Quote value |
| `margin_pct` ✱ | fraction | `0.18` = 18%. Checked against the margin floor setting |
| `outcome` ✱ | enum | `pending` `won` `lost` |
| `currency`, `margin_floor_ok`, `approved_by_human`, `lost_reason` | | `approved_by_human=false` on a pending quote raises an alert |

## 4. `order_lines.csv`: won business, one row per part line

Likely source: sales order and invoice register (Tally sales vouchers plus a dispatch log).

| Column | Type | Notes |
| --- | --- | --- |
| `order_id` ✱, `customer_id` ✱ | text | |
| `placed_at` ✱ | timestamp | Revenue is dated here |
| `status` ✱ | enum | `placed` `sourcing` `shipped` `delivered` `closed` |
| `part_number` ✱, `qty` ✱ | text / number | |
| `unit_price` ✱, `unit_cost` ✱ | money | Cost = landed cost to Arrow. Needed for gross margin |
| `quote_id`, `currency`, `condition` | | |
| `ship_from` | text | `Kolkata`, `Sharjah` or `Supplier direct`. Feeds the Sharjah-versus-India test |
| `shipped_at`, `delivered_at` | timestamp | A shipped order with no trace document raises an alert |

## 5. `aog_events.csv`: AOG response clock

| Column | Type | Notes |
| --- | --- | --- |
| `id` ✱, `rfq_id` ✱ | text | |
| `opened_at` ✱ | timestamp | |
| `sla_minutes` ✱ | number | Response target, e.g. `120` |
| `responded_at` | timestamp | Blank means no response yet |
| `resolved` | bool | |

## 6. `trace_docs.csv`: traceability per shipped order

| Column | Type | Notes |
| --- | --- | --- |
| `id` ✱, `order_id` ✱ | text | |
| `type` ✱ | enum | `8130-3` `easa_form_1` `coc` `ata106` |
| `issued_by`, `file_ref` | text | file_ref = path or link in the document vault |

## 7. `work_orders.csv`: Kolkata propeller shop jobs

Likely source: workshop job register.

| Column | Type | Notes |
| --- | --- | --- |
| `wo_id` ✱, `customer_id` ✱ | text | |
| `propeller_model` ✱ | text | Use consistent names (`King Air B200 / C90`, `Pilatus PC-12`) |
| `received_at` ✱ | timestamp | TAT clock starts |
| `status` ✱ | enum | `received` `in_work` `awaiting_parts` `completed` `shipped` |
| `completed_at` | timestamp | Blank means work in progress. Revenue is dated here |
| `serial_number`, `work_type` | text / enum | `overhaul` `repair` `inspection` |
| `price`, `cost`, `currency` | money | INR is fine |
| `ber` | bool | Beyond economical repair |

## 8. `exchange_units.csv` and 9. `exchanges.csv`: the exchange pool

| `exchange_units.csv` | Type | Notes |
| --- | --- | --- |
| `unit_id` ✱, `propeller_model` ✱ | text | |
| `acquisition_cost` ✱ | money | Pool capital |
| `status` ✱ | enum | `on_shelf` `with_customer` `core_in_transit` `in_overhaul` `quarantine` |
| `serial_number`, `currency`, `acquired_at` | | acquired_at starts the utilisation clock |

| `exchanges.csv` | Type | Notes |
| --- | --- | --- |
| `exchange_id` ✱, `unit_id` ✱, `customer_id` ✱ | text | |
| `dispatched_at` ✱ | timestamp | Serviceable unit sent |
| `core_due_at` ✱ | date | Past due with no `core_received_at` raises an alert |
| `core_received_at` | timestamp | |
| `exchange_fee`, `overhaul_price`, `overhaul_cost`, `freight`, `currency` | money | Same definitions as the pricing model (`../models/`) |
| `core_ber` | bool | |

## 10. `inventory.csv`: stock on hand, one row per part × location × condition

Likely source: Tally stock summary or warehouse sheet (Kolkata and Sharjah SAIF Zone).

| Column | Type | Notes |
| --- | --- | --- |
| `part_number` ✱, `location` ✱ | text | Location as used in `ship_from` |
| `qty_on_hand` ✱, `unit_cost` ✱ | number / money | Stock is valued at cost |
| `last_movement_at` | date | Drives the ageing buckets and slow movers |
| `description`, `condition`, `currency`, `us_origin` | | |

## 11. `pnl_monthly.csv`: monthly P&L from Tally

Export the monthly P&L and map the ledger groups to these five lines. **The dashboard reads this file; it never writes to Tally.**

| Column | Type | Notes |
| --- | --- | --- |
| `month` ✱ | `YYYY-MM` | |
| `revenue_parts` ✱, `revenue_mro` ✱, `revenue_exchange` ✱ | money | Revenue by stream |
| `cogs` ✱, `opex` ✱ | money | Operating result = revenue − COGS − opex |
| `currency` | | INR expected |

## 12. `milestones.csv`: gates and the Month-6 test

| Column | Type | Notes |
| --- | --- | --- |
| `id` ✱ | text | Use `A5` for armed forces registration and `M6-2` for the monthly P&L review; the Month-6 scorecard reads these two |
| `item` ✱, `category` ✱ | text | category: `authorisation` `legal` `verification` `month6` |
| `due_date` ✱ | date | |
| `status` ✱ | text | `open` `in_progress` `done` `verified` `refuted` |
| `owner`, `evidence` | text | |

---

## Minimum viable load

If Arrow can only produce three files at first, load these. They power Overview, Sales, Customers and most alerts:

1. `customers.csv`
2. `rfq_lines.csv`
3. `order_lines.csv`

Then add `quotes.csv` and `work_orders.csv`, then `inventory.csv` and `pnl_monthly.csv`. The exchange files are needed once the pool is live.
