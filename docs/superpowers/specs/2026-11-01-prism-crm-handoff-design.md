# Prism → CRM lead hand-off: design (DRAFT, not approved)

Status: draft for Sambhav's approval. Nothing is built. Items marked **[my call]** are proposals, not agreed decisions. Items marked **[needs you]** change what gets built.

## Intent and why
One real estate system for Elevate. Prism turns public DLD transaction data into pricing proof and captures leads. A CRM tracks each lead from first contact to commission and feeds outcomes (mandate won/lost, asking vs sold price) back into Prism's evidence. A pilot team uses the workflow first; the templates and processes then move to Elevate. Employer data does not move.

## Goals
- Every lead Prism captures arrives in the CRM with its valuation evidence attached and a dated next action.
- The agent can act on a new lead within minutes (WhatsApp first).
- Outcomes are logged per lead so Prism can show real mandate and price results.
- Daily, weekly and monthly KPI views read from the same records.

## Non-goals (v1)
- No shared or multi-user inventory view of pasted listings (pocket-listing and advertising-rule risk).
- No transaction or commission module, no retention automation (later phases).
- No co-brokerage network features (deprioritised).
- No new framework; stay on Prism's zero-dependency Node.

## Anti-goals (failure even if it "works")
- A funnel that ends at "lead captured" with nobody assigned.
- Personal data in the repo, console logs, or an unbacked-up disk.
- Employer-owned leads, owner databases or CRM exports inside Prism.

## Findings from the repo (as of 2026-11-01)
- `main` is v0.4.0 (off-plan portal). The v3 work (`/sell`, `/crm`, `/api/leads`) lives on branch `v3`. **The build must target `v3`, not `main`.**
- On `main`, `POST /api/inquiry` appends to `leads.csv` on the server disk and also logs the full row (name, WhatsApp) to the console.
- Lead files must never be committed: the repository is **public**, so any lead data file needs a `.gitignore` entry.
- The app deploys on Railway (`Procfile`, `railway.toml`). Railway disks are not durable across redeploys unless a volume is attached, so leads can be lost.

## Constraints
- Zero npm dependencies (Node 18+), per `package.json`.
- UAE data-residency and consent: no unsolicited contact without consent; keep a do-not-contact flag.
- Valuations must show their DLD "as of" date and comparable count. Never present a guess as evidence.

## Approaches considered
| | A. Sheet/Notion first | B. CRM inside Prism | C. Contract first, sheet as pilot view (recommended) |
|---|---|---|---|
| How | Prism posts each lead to a webhook that writes rows to a Google Sheet or Notion DB | Finish `/crm` on `v3` with durable storage and agent logins | Define one lead record; Prism writes it to durable storage; a shared sheet shows it to agents; move agents into `/crm` once fields are proven |
| Speed to team use | Fastest | Slowest | Fast |
| Risk | Personal data in third-party tools; sync breaks silently | Needs auth, storage and UI before anyone can use it | Two surfaces to keep in step for a while |
| Outcome loop | Weak | Strong | Strong once outcomes are logged on the record |

**[my call]** Recommend C, because the lead record is the part that has to be right, and it works in either home. **[needs you]** confirm A, B or C.

## Lead record (the hand-off contract) **[my call]**
`lead_id`, `created_at`, `source` (`prism-sell` | `deal-check` | `inquiry` | `manual`), `name`, `whatsapp`, `consent` (yes/no, timestamp, exact wording shown), `do_not_contact`, `area`, `project`, `unit_type`, `valuation` (fair value, range, comps count, confidence, DLD as-of date), `stage`, `next_action`, `next_action_date`, `owner_agent`, `last_contact`, `outcome` (mandate won/lost, asking price, sold price).

Stages: New → Contacted → Qualified → Meeting/Viewing → Mandate or Offer → Closed → Lost.
Rule: no lead may sit in any stage without a `next_action_date`.

## What is left to the builder
Storage choice (Railway volume with SQLite vs hosted Postgres), agent authentication, the sheet sync mechanism, and the KPI views.

## Open items before approval **[needs you]**
1. Home for the pilot: A, B or C.
2. What the agent should see and do in the first minute after a lead lands (this sets the exact fields and the notification).
3. Where leads should live durably (Railway volume vs hosted database).
4. Whether pilot agents' own leads stay in their employer's systems (my assumption) while only Prism-sourced leads enter this store.

## Next step if approved
Invoke the writing-plans skill, then build in small verified slices per the BUILD skill: (1) fix lead storage and logging on `v3`, (2) the lead record and capture endpoint, (3) sheet sync, (4) KPI views.
