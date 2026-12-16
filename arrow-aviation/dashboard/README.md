# Arrow Operations Dashboard

A single-file dashboard for Arrow Aviation Services that runs on its CSV exports. It covers spare parts sales, the Kolkata propeller shop, the exchange pool, Kolkata and Sharjah stock, monthly P&L, compliance gates and the Month-6 test.

It ships with a **synthetic demo dataset**, clearly marked in the interface. Loading Arrow's CSV exports switches it to real data. The files are read in the browser and nothing is uploaded.

## Open it

Open `dist/arrow-dashboard.html` in any modern browser: from disk, a shared drive or a static host. It needs no server, installation or internet connection.

## Pages

| Page | Answers |
| --- | --- |
| Overview | Revenue, margin, open RFQs, win rate, AOG SLA, alerts, Month-6 scorecard |
| Sales & RFQs | Pipeline, time to quote, win rate by region, lost reasons, most requested part numbers (feeds the top-50 list), open RFQ queue |
| Customers | Revenue by region and type, concentration, repeat customers, customer table |
| Propeller shop | Work in progress, turnaround by model, BER rate, late jobs |
| Exchange pool | Unit board, utilisation against the pricing model's planned cycle, overdue cores, incremental margin |
| Inventory | Stock value by location and age, slow movers, stock that matches live demand |
| Finance | Monthly P&L from Tally (INR converted to USD), revenue mix, gross margin, operating result |
| Compliance & gates | Traceability coverage, human approval of quotes, margin-floor breaches, export-control queue, milestones |
| Data & settings | Load files, check validation, download templates, set FX rates, targets and thresholds |

Alerts flag only what needs a person: an AOG past its SLA, an overdue core, a shipped part with no traceability document, a quote that hasn't been approved, a quote below the margin floor, a late propeller job, stock older than a year.

## Plugging in Arrow data

1. Export the files described in **`DATA_CONTRACT.md`**. Empty templates are in `templates/`.
2. Click **Load Arrow data**, or drag the files onto the Data tab.
3. Check the Datasets table for missing columns or unreadable dates.
4. Set the INR rate, as-of date and targets under Settings.

Start with `customers.csv`, `rfq_lines.csv` and `order_lines.csv`. Add the other files as they become available. Each page shows what it can from whatever is loaded.

## Design choices

- **Arrow Space alignment.** Entities and enums match Arrow Space's `packages/schema`, so this dashboard can later become a page inside Arrow Space's console with the same data.
- **Arrow Space non-negotiables are surfaced, not bypassed.** The dashboard checks the margin floor, human approval of prices, traceability on every part and export-control flags. It never prices, quotes or writes to Tally.
- **Zero dependencies.** Plain HTML, CSS and JavaScript with charts drawn in SVG. It works offline and on locked-down office machines.
- **Charts** follow a validated colour-blind-safe palette, include hover tooltips, and each has a Table view.

## Development

```bash
python tools/generate_demo.py   # regenerate synthetic demo data (deterministic)
```

```bash
python tools/build.py           # rebuild src/demo-data.js and dist/arrow-dashboard.html
```

```bash
node tests/smoke.js             # headless check: every tab, live load, bad-file handling, reset
```

Source is in `src/` (`index.html`, `styles.css`, `app.js`). `dist/` is generated: edit `src/`, then rebuild.

## Not yet built

- Direct connections to Tally, email or WhatsApp. CSV is the interface until Arrow Space's console holds the data.
- User logins and roles. Anyone with the file and the data can view it.
- Targets by month and budget-versus-actual comparison.
