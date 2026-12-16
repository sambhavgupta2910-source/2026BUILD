/* Arrow Aviation operations dashboard.
 * Zero dependencies. Reads CSV exports that follow DATA_CONTRACT.md, entirely in the browser.
 * Entity names and enums follow the Arrow Space data contract (packages/schema).
 */
(function () {
  "use strict";

  // ------------------------------------------------------------------ data contract
  const TABLES = {
    customers:      { file: "customers.csv",      required: ["id", "name", "type", "country"], dates: [], nums: [], money: [] },
    rfq_lines:      { file: "rfq_lines.csv",      required: ["rfq_id", "received_at", "customer_id", "urgency", "status", "part_number"], dates: ["received_at"], nums: ["qty", "ata_chapter"], money: [] },
    quotes:         { file: "quotes.csv",         required: ["quote_id", "rfq_id", "quoted_at", "total", "margin_pct", "outcome"], dates: ["quoted_at"], nums: ["margin_pct"], money: ["total"] },
    order_lines:    { file: "order_lines.csv",    required: ["order_id", "customer_id", "placed_at", "status", "part_number", "qty", "unit_price", "unit_cost"], dates: ["placed_at", "shipped_at", "delivered_at"], nums: ["qty"], money: ["unit_price", "unit_cost"] },
    aog_events:     { file: "aog_events.csv",     required: ["id", "rfq_id", "opened_at", "sla_minutes"], dates: ["opened_at", "responded_at"], nums: ["sla_minutes"], money: [] },
    trace_docs:     { file: "trace_docs.csv",     required: ["id", "order_id", "type"], dates: [], nums: [], money: [] },
    work_orders:    { file: "work_orders.csv",    required: ["wo_id", "customer_id", "propeller_model", "received_at", "status"], dates: ["received_at", "completed_at"], nums: [], money: ["price", "cost"] },
    exchange_units: { file: "exchange_units.csv", required: ["unit_id", "propeller_model", "acquisition_cost", "status"], dates: ["acquired_at"], nums: [], money: ["acquisition_cost"] },
    exchanges:      { file: "exchanges.csv",      required: ["exchange_id", "unit_id", "customer_id", "dispatched_at", "core_due_at"], dates: ["dispatched_at", "core_due_at", "core_received_at"], nums: [], money: ["exchange_fee", "overhaul_price", "overhaul_cost", "freight"] },
    inventory:      { file: "inventory.csv",      required: ["part_number", "location", "qty_on_hand", "unit_cost"], dates: ["last_movement_at"], nums: ["qty_on_hand"], money: ["unit_cost"] },
    pnl_monthly:    { file: "pnl_monthly.csv",    required: ["month", "revenue_parts", "revenue_mro", "revenue_exchange", "cogs", "opex"], dates: [], nums: [], money: ["revenue_parts", "revenue_mro", "revenue_exchange", "cogs", "opex"] },
    milestones:     { file: "milestones.csv",     required: ["id", "item", "category", "due_date", "status"], dates: ["due_date"], nums: [], money: [] },
  };
  const BOOLS = ["export_control_review", "margin_floor_ok", "approved_by_human", "resolved", "ber", "core_ber", "us_origin", "synthetic"];

  const REGIONS = {
    "India": ["India"],
    "Middle East": ["United Arab Emirates", "UAE", "Saudi Arabia", "Oman", "Qatar", "Bahrain", "Kuwait", "Jordan", "Iraq"],
    "East Africa": ["Kenya", "Tanzania", "Uganda", "Ethiopia", "Rwanda", "South Sudan", "Somalia", "Burundi", "Djibouti", "Eritrea"],
    "Southern Africa": ["South Africa", "Botswana", "Zambia", "Zimbabwe", "Namibia", "Mozambique", "Malawi", "Angola", "Lesotho", "Eswatini", "Madagascar"],
    "West Africa": ["Nigeria", "Ghana", "Senegal", "Cote d'Ivoire", "Ivory Coast", "Sierra Leone", "Liberia", "Cameroon", "Gambia"],
  };
  const REGION_ORDER = ["India", "Middle East", "East Africa", "Southern Africa", "West Africa", "Other"];
  const REGION_COLOR = { "India": "var(--series-1)", "Middle East": "var(--series-2)", "East Africa": "var(--series-3)",
    "Southern Africa": "var(--series-4)", "West Africa": "var(--series-5)", "Other": "var(--series-6)" };

  const DEMO_SETTINGS = {
    asOf: "2026-12-15", windowStart: "2026-10-15", homeCountry: "India",
    fxINR: 85, fxAED: 3.6725, marginFloor: 0.12, tatTarget: 30, cycleDays: 62, newBusinessShare: 0.5,
    targetIntl: 10, targetReorders: 3, targetPoolMonths: 3,
  };
  const LIVE_DEFAULTS = Object.assign({}, DEMO_SETTINGS, { asOf: "", windowStart: "2027-02-01" });

  // ------------------------------------------------------------------ state
  const LS_DATA = "arrow.dashboard.data.v1";
  const LS_SETTINGS = "arrow.dashboard.settings.v1";
  const state = { mode: "demo", raw: {}, settings: {}, tab: "overview", period: "365", issues: {} };

  function loadState() {
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(LS_DATA) || "null"); } catch (e) { saved = null; }
    if (saved && Object.keys(saved).length) {
      state.mode = "live"; state.raw = saved;
    } else {
      state.mode = "demo"; state.raw = Object.assign({}, window.ARROW_DEMO || {});
    }
    let s = null;
    try { s = JSON.parse(localStorage.getItem(LS_SETTINGS) || "null"); } catch (e) { s = null; }
    const base = state.mode === "demo" ? DEMO_SETTINGS : LIVE_DEFAULTS;
    state.settings = Object.assign({}, base, state.mode === "live" && s ? s : {});
  }
  function saveData() {
    try { localStorage.setItem(LS_DATA, JSON.stringify(state.raw)); }
    catch (e) { alert("Browser storage is full; data is loaded for this session only."); }
  }
  function saveSettings() { if (state.mode === "live") localStorage.setItem(LS_SETTINGS, JSON.stringify(state.settings)); }

  // ------------------------------------------------------------------ parsing
  function parseCSV(text) {
    const rows = []; let row = []; let field = ""; let q = false;
    text = text.replace(/^﻿/, "");
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) {
        if (c === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else q = false; }
        else field += c;
      } else if (c === '"') q = true;
      else if (c === ",") { row.push(field); field = ""; }
      else if (c === "\n" || c === "\r") {
        if (c === "\r" && text[i + 1] === "\n") i++;
        row.push(field); field = ""; if (row.some(v => v !== "")) rows.push(row); row = [];
      } else field += c;
    }
    row.push(field); if (row.some(v => v !== "")) rows.push(row);
    if (!rows.length) return { header: [], records: [] };
    const header = rows[0].map(h => h.trim().toLowerCase());
    const records = rows.slice(1).map(r => { const o = {}; header.forEach((h, i) => { o[h] = (r[i] || "").trim(); }); return o; });
    return { header, records };
  }
  function parseDate(s) {
    if (!s) return null;
    const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/.exec(s);
    if (!m) return undefined;
    return new Date(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0));
  }
  function num(s) { if (s === "" || s == null) return 0; const v = Number(String(s).replace(/[,\s$₹]/g, "")); return isFinite(v) ? v : NaN; }
  function bool(s) { return /^(true|yes|y|1)$/i.test(String(s || "").trim()); }
  function fx(currency) {
    const c = (currency || "USD").toUpperCase();
    if (c === "USD") return 1;
    if (c === "INR") return 1 / (state.settings.fxINR || 1);
    if (c === "AED") return 1 / (state.settings.fxAED || 1);
    return NaN;
  }

  function buildModel() {
    const D = {}; state.issues = {};
    for (const [name, spec] of Object.entries(TABLES)) {
      const text = state.raw[name];
      const iss = { loaded: !!text, rows: 0, missing: [], badDates: 0, badNums: 0, badCurrency: 0 };
      state.issues[name] = iss;
      if (!text) { D[name] = []; continue; }
      const { header, records } = parseCSV(text);
      iss.missing = spec.required.filter(c => !header.includes(c));
      iss.rows = records.length;
      if (iss.missing.length) { D[name] = []; continue; }
      D[name] = records.map(r => {
        for (const c of spec.dates) { const d = parseDate(r[c]); if (d === undefined) { iss.badDates++; r[c] = null; } else r[c] = d; }
        for (const c of spec.nums) { r[c] = num(r[c]); if (isNaN(r[c])) { iss.badNums++; r[c] = 0; } }
        const rate = fx(r.currency);
        if (isNaN(rate)) iss.badCurrency++;
        for (const c of spec.money) { let v = num(r[c]); if (isNaN(v)) { iss.badNums++; v = 0; } r[c] = v * (isNaN(rate) ? 0 : rate); }
        for (const c of BOOLS) if (c in r) r[c] = bool(r[c]);
        return r;
      });
    }
    const cust = {};
    D.customers.forEach(c => { c.region = c.region || regionOf(c.country); cust[c.id] = c; });
    D.custById = cust;
    return D;
  }
  function regionOf(country) {
    for (const [r, list] of Object.entries(REGIONS)) if (list.some(x => x.toLowerCase() === String(country || "").toLowerCase())) return r;
    return "Other";
  }

  // ------------------------------------------------------------------ helpers
  const DAY = 86400000;
  function asOf() { return parseDate(state.settings.asOf) || startOfDay(new Date()); }
  function startOfDay(d) { return new Date(d.getFullYear(), d.getMonth(), d.getDate()); }
  function periodStart() {
    const a = asOf(); const p = state.period;
    if (p === "all") return new Date(1900, 0, 1);
    if (p === "ytd") return new Date(a.getFullYear(), 0, 1);
    return new Date(a.getTime() - (+p) * DAY);
  }
  function inPeriod(d) { return d && d >= periodStart() && d <= new Date(asOf().getTime() + DAY); }
  function days(a, b) { return (b - a) / DAY; }
  function median(arr) { const a = arr.filter(x => isFinite(x)).sort((x, y) => x - y); if (!a.length) return NaN; const m = Math.floor(a.length / 2); return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2; }
  function sum(arr, f) { return arr.reduce((s, x) => s + (f ? f(x) : x), 0); }
  function groupBy(arr, f) { const m = new Map(); arr.forEach(x => { const k = f(x); if (!m.has(k)) m.set(k, []); m.get(k).push(x); }); return m; }
  function uniq(arr) { return [...new Set(arr)]; }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }
  function monthKey(d) { return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0"); }
  function monthLabel(k) { const [y, m] = k.split("-"); return new Date(+y, +m - 1, 1).toLocaleString("en-GB", { month: "short" }) + " " + y.slice(2); }
  function lastMonths(n) { const a = asOf(); const out = []; for (let i = n - 1; i >= 0; i--) out.push(monthKey(new Date(a.getFullYear(), a.getMonth() - i, 1))); return out; }
  function fmtDate(d) { return d ? d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }) : "-"; }

  function usd(v, compact = true) {
    if (!isFinite(v)) return "-";
    const s = v < 0 ? "-" : ""; const a = Math.abs(v);
    if (compact && a >= 1e6) return s + "$" + (a / 1e6).toFixed(a >= 1e7 ? 1 : 2) + "M";
    if (compact && a >= 1e4) return s + "$" + (a / 1e3).toFixed(a >= 1e5 ? 0 : 1) + "K";
    return s + "$" + Math.round(a).toLocaleString("en-US");
  }
  function pct(v, d = 0) { return isFinite(v) ? (v * 100).toFixed(d) + "%" : "-"; }
  function n0(v) { return isFinite(v) ? Math.round(v).toLocaleString("en-US") : "-"; }
  function n1(v) { return isFinite(v) ? v.toFixed(1) : "-"; }

  function chip(level, label) {
    const ico = { good: "✓", warning: "!", serious: "!", critical: "✕", neutral: "–" }[level] || "–";
    return `<span class="chip ${level}"><span class="ico" aria-hidden="true">${ico}</span>${esc(label)}</span>`;
  }

  // ------------------------------------------------------------------ tooltip
  const tip = () => document.getElementById("tooltip");
  function showTip(e, html) { const t = tip(); t.innerHTML = html; t.hidden = false; moveTip(e); }
  function moveTip(e) {
    const t = tip(); const pad = 14; let x = e.clientX + pad, y = e.clientY + pad;
    const r = t.getBoundingClientRect();
    if (x + r.width > window.innerWidth - 8) x = e.clientX - r.width - pad;
    if (y + r.height > window.innerHeight - 8) y = e.clientY - r.height - pad;
    t.style.left = x + "px"; t.style.top = y + "px";
  }
  function hideTip() { tip().hidden = true; }
  function bindTips(root) {
    root.querySelectorAll("[data-tip]").forEach(el => {
      el.addEventListener("mouseenter", e => showTip(e, el.getAttribute("data-tip")));
      el.addEventListener("mousemove", moveTip);
      el.addEventListener("mouseleave", hideTip);
    });
  }
  function ttRow(label, value, color) {
    return `<div class="tt-row"><span>${color ? `<i style="background:${color}"></i>` : ""}${esc(label)}</span><b>${esc(value)}</b></div>`;
  }

  // ------------------------------------------------------------------ charts
  /* Clean axis: round step (1, 2, 2.5, 5 x 10^n; no 2.5 for counts), bounds on whole steps. */
  function scale(lo, hi, fmt) {
    lo = Math.min(lo, 0); hi = Math.max(hi, 0); if (hi === lo) hi = lo + 1;
    const raw = (hi - lo) / 4, p = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / p;
    let step = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 && fmt !== "num" ? 2.5 : f <= 5 ? 5 : 10) * p;
    if (fmt === "num") step = Math.max(1, step);
    const min = Math.floor(lo / step) * step, max = Math.ceil(hi / step) * step;
    const ticks = []; for (let v = min; v <= max + step / 2; v += step) ticks.push(v);
    return { min, max, ticks };
  }
  function labelStep(n, plotW) { return Math.max(1, Math.ceil(n / Math.max(1, Math.floor(plotW / 56)))); }
  function axisFmt(fmt) {
    if (fmt === "usd") return v => usd(v);
    if (fmt === "pct") return v => pct(v);
    return v => (Math.abs(v) >= 1e4 ? (v / 1e3).toFixed(0) + "K" : String(+v.toFixed(2)));
  }
  function valFmt(fmt) { return fmt === "usd" ? (v => usd(v)) : fmt === "pct" ? (v => pct(v, 1)) : fmt === "days" ? (v => n1(v) + " d") : (v => n0(v)); }

  function legend(series) {
    if (series.length < 2) return "";
    return `<div class="legend">${series.map(s => `<span><i style="background:${s.color}"></i>${esc(s.name)}</span>`).join("")}</div>`;
  }

  /* Charts render into a mount point once its width is known, so text never scales. */
  const CHARTS = [];
  function mount(kind, spec) { CHARTS.push({ kind, spec }); return legend(spec.series) + `<div class="chart-mount" data-chart="${CHARTS.length - 1}"></div>`; }
  function drawCharts(root) {
    root.querySelectorAll("[data-chart]").forEach(el => {
      const c = CHARTS[+el.getAttribute("data-chart")]; if (!c) return;
      const W = Math.max(280, Math.floor(el.clientWidth || 640));
      el.innerHTML = c.kind === "line" ? drawLine(c.spec, W) : drawColumns(c.spec, W);
      bindTips(el);
    });
  }
  function columnChart(spec) { return mount("col", spec); }
  function lineChart(spec) { return mount("line", spec); }

  /* Stacked columns over categories. Supports negative totals for single-series. */
  function drawColumns({ categories, series, fmt = "num", height = 240, refLine }, W) {
    const H = height, L = 52, R = 10, T = 10, B = 26;
    const totals = categories.map((_, i) => sum(series, s => Math.max(0, s.values[i] || 0)));
    const negs = categories.map((_, i) => sum(series, s => Math.min(0, s.values[i] || 0)));
    const sc = scale(Math.min(...negs), Math.max(...totals, refLine ? refLine.value : 0), fmt);
    const max = sc.max, min = sc.min;
    const y = v => T + (max - v) / (max - min) * (H - T - B);
    const bw = (W - L - R) / categories.length; const barW = Math.min(24, bw * 0.6);
    const af = axisFmt(fmt), vf = valFmt(fmt);
    let g = "";
    sc.ticks.forEach(v => { g += `<line class="grid-line" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${esc(af(v))}</text>`; });
    g += `<line class="baseline" x1="${L}" x2="${W - R}" y1="${y(0)}" y2="${y(0)}"/>`;
    const step = labelStep(categories.length, W - L - R);
    categories.forEach((c, i) => {
      const cx = L + bw * i + bw / 2;
      if (i % step === 0) g += `<text x="${cx}" y="${H - 8}" text-anchor="middle">${esc(c)}</text>`;
      let up = 0, down = 0;
      const segs = series.map(s => ({ s, v: s.values[i] || 0 })).filter(o => o.v !== 0);
      const posSegs = segs.filter(o => o.v > 0);
      posSegs.forEach((o, k) => {
        const y0 = y(up), y1 = y(up + o.v); up += o.v;
        const top = k === posSegs.length - 1;
        const h = Math.max(0, y0 - y1 - (top ? 0 : 2));
        g += top ? `<path d="${roundTop(cx - barW / 2, y0 - h, barW, h, 4)}" fill="${o.s.color}"/>`
                 : `<rect x="${cx - barW / 2}" y="${y0 - h}" width="${barW}" height="${h}" fill="${o.s.color}"/>`;
      });
      segs.filter(o => o.v < 0).forEach(o => {
        const y0 = y(down), y1 = y(down + o.v); down += o.v;
        g += `<path d="${roundBottom(cx - barW / 2, y0, barW, y1 - y0, 4)}" fill="${o.s.color}"/>`;
      });
      const tt = `<div class="tt-title">${esc(c)}</div>` + series.map(s => ttRow(s.name, vf(s.values[i] || 0), s.color)).join("") +
        (series.length > 1 ? ttRow("Total", vf(sum(series, s => s.values[i] || 0))) : "");
      g += `<rect class="hit" x="${L + bw * i}" y="${T}" width="${bw}" height="${H - T - B}" data-tip="${esc(tt)}"/>`;
    });
    if (refLine) {
      const ry = y(refLine.value);
      g += `<line x1="${L}" x2="${W - R}" y1="${ry}" y2="${ry}" stroke="var(--text-secondary)" stroke-width="1.5" stroke-dasharray="6 4"/>` +
           `<text x="${W - R}" y="${ry - 5}" text-anchor="end">${esc(refLine.label)} ${esc(vf(refLine.value))}</text>`;
    }
    return `<svg class="chart" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img">${g}</svg>`;
  }
  function roundTop(x, y, w, h, r) {
    r = Math.min(r, h, w / 2);
    return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
  }
  function roundBottom(x, y, w, h, r) {
    r = Math.min(r, h, w / 2);
    return `M${x},${y}H${x + w}V${y + h - r}Q${x + w},${y + h} ${x + w - r},${y + h}H${x + r}Q${x},${y + h} ${x},${y + h - r}Z`;
  }

  /* Line chart, few series, with hover column tooltips. */
  function drawLine({ categories, series, fmt = "pct", height = 220, refLine }, W) {
    const H = height, L = 52, R = 10, T = 12, B = 26;
    const vals = series.flatMap(s => s.values.filter(v => isFinite(v)));
    const sc = scale(Math.min(...vals), Math.max(...vals, refLine ? refLine.value : 0), fmt);
    const max = sc.max, min = sc.min;
    const y = v => T + (max - v) / (max - min) * (H - T - B);
    const bw = (W - L - R) / categories.length;
    const x = i => L + bw * i + bw / 2;
    const af = axisFmt(fmt), vf = valFmt(fmt);
    let g = "";
    sc.ticks.forEach(v => { g += `<line class="grid-line" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${esc(af(v))}</text>`; });
    g += `<line class="baseline" x1="${L}" x2="${W - R}" y1="${y(0)}" y2="${y(0)}"/>`;
    const step = labelStep(categories.length, W - L - R);
    categories.forEach((c, i) => { if (i % step === 0) g += `<text x="${x(i)}" y="${H - 8}" text-anchor="middle">${esc(c)}</text>`; });
    if (refLine) {
      const ry = y(refLine.value);
      g += `<line x1="${L}" x2="${W - R}" y1="${ry}" y2="${ry}" stroke="var(--text-secondary)" stroke-width="1.5" stroke-dasharray="6 4"/><text x="${W - R}" y="${ry - 5}" text-anchor="end">${esc(refLine.label)} ${esc(vf(refLine.value))}</text>`;
    }
    series.forEach(s => {
      let d = "", pen = false;
      s.values.forEach((v, i) => { if (!isFinite(v)) { pen = false; return; } d += (pen ? "L" : "M") + x(i) + "," + y(v); pen = true; });
      g += `<path d="${d}" fill="none" stroke="${s.color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`;
      const li = s.values.map((v, i) => isFinite(v) ? i : -1).filter(i => i >= 0).pop();
      if (li != null) g += `<circle cx="${x(li)}" cy="${y(s.values[li])}" r="4" fill="${s.color}" stroke="var(--surface-1)" stroke-width="2"/>` +
        `<text x="${x(li) - 6}" y="${y(s.values[li]) - 9}" text-anchor="end" style="fill:var(--text-primary)">${esc(vf(s.values[li]))}</text>`;
    });
    categories.forEach((c, i) => {
      const tt = `<div class="tt-title">${esc(c)}</div>` + series.map(s => ttRow(s.name, vf(s.values[i]), s.color)).join("");
      g += `<rect class="hit" x="${L + bw * i}" y="${T}" width="${bw}" height="${H - T - B}" data-tip="${esc(tt)}"/>`;
    });
    return `<svg class="chart" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img">${g}</svg>`;
  }

  /* Horizontal bars, single series, value at the tip. */
  function hbars(items, { fmt = "num", color = "var(--series-1)", max } = {}) {
    if (!items.length) return `<div class="empty">No data in this period</div>`;
    const m = max || Math.max(...items.map(i => i.value), 0) || 1;
    const vf = valFmt(fmt);
    return `<div class="hbars">` + items.map(i => {
      const w = Math.max(0, i.value) / m * 82;
      const tt = `<div class="tt-title">${esc(i.label)}</div>${ttRow(i.metric || "Value", vf(i.value))}${(i.extra || []).map(e => ttRow(e[0], e[1])).join("")}`;
      return `<div class="hbar-label" title="${esc(i.label)}">${esc(i.label)}</div>` +
        `<div class="hbar-track" data-tip="${esc(tt)}"><div class="hbar-fill" style="width:${w}%;background:${i.color || color}"></div><span class="hbar-val">${esc(vf(i.value))}</span></div>`;
    }).join("") + `</div>`;
  }

  function table(cols, rows, { max = 500 } = {}) {
    if (!rows.length) return `<div class="empty">Nothing to show</div>`;
    const head = cols.map(c => `<th class="${c.num ? "num" : ""}">${esc(c.label)}</th>`).join("");
    const body = rows.slice(0, max).map(r => `<tr>${cols.map(c => {
      const v = c.html ? c.html(r) : esc(c.fmt ? c.fmt(c.get(r)) : c.get(r));
      return `<td class="${c.num ? "num" : ""}">${v}</td>`;
    }).join("")}</tr>`).join("");
    const more = rows.length > max ? `<div class="muted" style="padding:6px 8px">Showing ${max} of ${rows.length}</div>` : "";
    return `<div class="table-wrap"><table class="data"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>${more}`;
  }

  /* Card with optional chart/table toggle. */
  let cardSeq = 0;
  function card(title, sub, body, tableHtml) {
    const id = "c" + (++cardSeq);
    const toggle = tableHtml ? `<button class="btn btn-sm" type="button" data-toggle="${id}">Table</button>` : "";
    return `<section class="card"><div class="card-head"><div><div class="card-title">${esc(title)}</div>${sub ? `<div class="card-sub">${esc(sub)}</div>` : ""}</div>${toggle}</div>` +
      `<div id="${id}-chart">${body}</div>${tableHtml ? `<div id="${id}-table" hidden>${tableHtml}</div>` : ""}</section>`;
  }
  function bindToggles(root) {
    root.querySelectorAll("[data-toggle]").forEach(b => b.addEventListener("click", () => {
      const id = b.getAttribute("data-toggle");
      const c = document.getElementById(id + "-chart"), t = document.getElementById(id + "-table");
      const showTable = t.hidden; t.hidden = !showTable; c.hidden = showTable; b.textContent = showTable ? "Chart" : "Table";
      if (!showTable) drawCharts(c);
    }));
  }
  function seriesTable(categories, series, fmt) {
    const vf = valFmt(fmt);
    const cols = [{ label: "Period", get: r => r.c }].concat(series.map((s, k) => ({ label: s.name, num: true, get: r => r.v[k], fmt: vf })));
    return table(cols, categories.map((c, i) => ({ c, v: series.map(s => s.values[i]) })));
  }
  function tile(label, value, note) {
    return `<div class="tile"><div class="tile-label">${esc(label)}</div><div class="tile-value">${value}</div>${note ? `<div class="tile-note">${note}</div>` : ""}</div>`;
  }

  // ------------------------------------------------------------------ metrics
  function compute(D) {
    const s = state.settings, now = asOf();
    const M = {};
    // RFQs (collapse lines to headers)
    const rfqs = new Map();
    D.rfq_lines.forEach(l => {
      if (!rfqs.has(l.rfq_id)) rfqs.set(l.rfq_id, Object.assign({}, l, { lines: [] }));
      rfqs.get(l.rfq_id).lines.push(l);
    });
    M.rfqs = [...rfqs.values()];
    const quoteByRfq = new Map(D.quotes.map(q => [q.rfq_id, q]));
    M.rfqs.forEach(r => { r.quote = quoteByRfq.get(r.rfq_id); r.cust = D.custById[r.customer_id]; r.region = r.cust ? r.cust.region : "Other"; });

    // Orders (collapse lines)
    const orders = new Map();
    D.order_lines.forEach(l => {
      if (!orders.has(l.order_id)) orders.set(l.order_id, Object.assign({}, l, { revenue: 0, cost: 0, lines: [] }));
      const o = orders.get(l.order_id); o.lines.push(l); o.revenue += l.unit_price * (l.qty || 1); o.cost += l.unit_cost * (l.qty || 1);
      if (l.shipped_at && (!o.shipped_at || l.shipped_at < o.shipped_at)) o.shipped_at = l.shipped_at;
    });
    M.orders = [...orders.values()];
    M.orders.forEach(o => { o.cust = D.custById[o.customer_id]; o.region = o.cust ? o.cust.region : "Other"; });
    const traced = new Set(D.trace_docs.map(t => t.order_id));
    M.untraced = M.orders.filter(o => o.shipped_at && !traced.has(o.order_id));

    D.work_orders.forEach(w => { w.cust = D.custById[w.customer_id]; w.tat = w.completed_at ? days(w.received_at, w.completed_at) : null; w.age = days(w.received_at, now); });
    D.exchanges.forEach(e => {
      e.cust = D.custById[e.customer_id];
      e.overdue = !e.core_received_at && e.core_due_at && e.core_due_at < now;
      e.contribution = e.exchange_fee - e.freight; // fee net of freight
      e.overhaulMargin = e.overhaul_price - e.overhaul_cost;
    });

    // Revenue events (operational, USD)
    M.revEvents = [];
    M.orders.forEach(o => o.placed_at && M.revEvents.push({ d: o.placed_at, stream: "Parts", rev: o.revenue, cost: o.cost, cust: o.customer_id }));
    D.work_orders.forEach(w => w.completed_at && M.revEvents.push({ d: w.completed_at, stream: "Propeller shop", rev: w.price, cost: w.cost, cust: w.customer_id }));
    D.exchanges.forEach(e => e.dispatched_at && M.revEvents.push({ d: e.dispatched_at, stream: "Exchange", rev: e.exchange_fee + e.overhaul_price, cost: e.overhaul_cost + e.freight, cust: e.customer_id }));

    // Month-6 scorecard
    const ws = parseDate(s.windowStart) || new Date(1900, 0, 1);
    const isIntl = id => { const c = D.custById[id]; return c && c.country && c.country.toLowerCase() !== String(s.homeCountry).toLowerCase(); };
    const evInWindow = M.revEvents.filter(e => e.d >= ws && e.d <= new Date(now.getTime() + DAY) && isIntl(e.cust));
    M.intlCustomers = uniq(evInWindow.map(e => e.cust));
    const orderCount = groupBy(M.orders.filter(o => o.placed_at >= ws && isIntl(o.customer_id)), o => o.customer_id);
    M.reorders = sum([...orderCount.values()], v => Math.max(0, v.length - 1));
    M.reorderCustomers = [...orderCount.values()].filter(v => v.length > 1).length;
    const firstEx = D.exchanges.map(e => e.dispatched_at).filter(Boolean).sort((a, b) => a - b)[0];
    M.poolMonths = firstEx ? Math.max(0, days(firstEx, now) / 30.44) : 0;
    const ms = id => D.milestones.find(m => m.id === id);
    M.ms = ms;

    // Alerts
    const A = [];
    D.aog_events.filter(a => !a.resolved && (!a.responded_at ? days(a.opened_at, now) * 1440 > a.sla_minutes : false))
      .forEach(a => A.push({ lvl: "critical", tab: "sales", t: `AOG ${a.rfq_id} has no response past its ${a.sla_minutes}-minute SLA`, d: `Opened ${fmtDate(a.opened_at)}` }));
    D.exchanges.filter(e => e.overdue).forEach(e => A.push({ lvl: "critical", tab: "exchange", t: `Core overdue: ${e.exchange_id} (${e.unit_id})`, d: `${custName(e.cust, e.customer_id)} · due ${fmtDate(e.core_due_at)} · ${n0(days(e.core_due_at, now))} days late` }));
    if (M.untraced.length) A.push({ lvl: "critical", tab: "compliance", t: `${M.untraced.length} shipped order(s) with no traceability document`, d: M.untraced.slice(0, 5).map(o => o.order_id).join(", ") + (M.untraced.length > 5 ? " …" : "") });
    const ecOpen = M.rfqs.filter(r => r.export_control_review && ["new", "triaged", "quoted"].includes(r.status));
    if (ecOpen.length) A.push({ lvl: "warning", tab: "compliance", t: `${ecOpen.length} open RFQ(s) flagged for export-control review`, d: "US-origin parts to defence or government end users need human sign-off" });
    const unapproved = D.quotes.filter(q => q.outcome === "pending" && !q.approved_by_human);
    if (unapproved.length) A.push({ lvl: "warning", tab: "sales", t: `${unapproved.length} pending quote(s) not yet approved by a human`, d: "Must not leave the building until approved" });
    const belowFloor = D.quotes.filter(q => q.outcome !== "lost" && q.margin_pct < s.marginFloor && inPeriod(q.quoted_at));
    if (belowFloor.length) A.push({ lvl: "warning", tab: "compliance", t: `${belowFloor.length} live or won quote(s) below the ${pct(s.marginFloor)} margin floor`, d: "In the selected period" });
    const lateWo = D.work_orders.filter(w => !w.completed_at && w.age > s.tatTarget);
    if (lateWo.length) A.push({ lvl: "warning", tab: "shop", t: `${lateWo.length} propeller work order(s) open beyond the ${s.tatTarget}-day TAT target`, d: lateWo.slice(0, 4).map(w => `${w.wo_id} (${n0(w.age)} d)`).join(", ") });
    const oldStock = D.inventory.filter(i => i.last_movement_at && days(i.last_movement_at, now) > 365);
    if (oldStock.length) A.push({ lvl: "neutral", tab: "inventory", t: `${usd(sum(oldStock, i => i.qty_on_hand * i.unit_cost))} of stock has not moved in over a year`, d: `${oldStock.length} stock lines` });
    M.alerts = A;
    return M;
  }
  function custName(c, id) { return c ? c.name : id; }

  // ------------------------------------------------------------------ pages
  const PAGES = [
    ["overview", "Overview"], ["sales", "Sales & RFQs"], ["customers", "Customers"], ["shop", "Propeller shop"],
    ["exchange", "Exchange pool"], ["inventory", "Inventory"], ["finance", "Finance"], ["compliance", "Compliance & gates"], ["data", "Data & settings"],
  ];

  function pageOverview(D, M) {
    const s = state.settings;
    const ev = M.revEvents.filter(e => inPeriod(e.d));
    const rev = sum(ev, e => e.rev), gp = rev - sum(ev, e => e.cost);
    const decided = D.quotes.filter(q => inPeriod(q.quoted_at) && (q.outcome === "won" || q.outcome === "lost"));
    const win = decided.length ? decided.filter(q => q.outcome === "won").length / decided.length : NaN;
    const open = M.rfqs.filter(r => ["new", "triaged"].includes(r.status));
    const aog = D.aog_events.filter(a => inPeriod(a.opened_at) && a.responded_at);
    const aogHit = aog.length ? aog.filter(a => days(a.opened_at, a.responded_at) * 1440 <= a.sla_minutes).length / aog.length : NaN;

    const months = lastMonths(12);
    const streams = [["Parts", "var(--series-1)"], ["Propeller shop", "var(--series-2)"], ["Exchange", "var(--series-3)"]];
    const series = streams.map(([name, color]) => ({ name, color, values: months.map(m => sum(M.revEvents.filter(e => e.stream === name && monthKey(e.d) === m), e => e.rev)) }));
    const cats = months.map(monthLabel);

    const a6 = M.ms("A5"), p6 = M.ms("M6-2");
    const score = [
      ["International customers", M.intlCustomers.length, s.targetIntl, n0],
      ["International reorders", M.reorders, s.targetReorders, n0],
      ["Exchange pool running (months)", M.poolMonths, s.targetPoolMonths, n1],
    ];
    const scoreRows = score.map(([l, v, t, f]) => {
      const r = t ? Math.min(1, v / t) : 0;
      return `<tr><td>${esc(l)}</td><td class="num">${f(v)} / ${f(t)}</td><td><div class="progress"><span style="width:${r * 100}%"></span></div></td><td>${v >= t ? chip("good", "Met") : chip(r >= 0.5 ? "warning" : "critical", r >= 0.5 ? "On track" : "Behind")}</td></tr>`;
    }).join("") + [["Armed forces registration filed", a6], ["Monthly P&L review in place", p6]].map(([l, m]) =>
      `<tr><td>${esc(l)}</td><td class="num">${m ? esc(m.status) : "-"}</td><td></td><td>${msChip(m)}</td></tr>`).join("");

    const alerts = M.alerts.length ? `<ul class="alerts">${M.alerts.map(a => `<li>${chip(a.lvl, { critical: "Act now", warning: "Review", neutral: "Note" }[a.lvl])}<div class="a-text"><div>${esc(a.t)}</div><div class="a-detail">${esc(a.d)}</div></div><button class="btn btn-sm" data-goto="${a.tab}">Open</button></li>`).join("")}</ul>` : `<div class="empty">${chip("good", "No open alerts")}</div>`;

    return `<h1 class="page-title">Overview</h1><p class="page-sub">${periodText()} · operational revenue from orders placed, propeller work completed and exchanges dispatched</p>` +
      `<div class="tiles">` +
      tile("Revenue", usd(rev), `${ev.length} transactions`) +
      tile("Gross margin", pct(rev ? gp / rev : NaN, 1), usd(gp) + " gross profit") +
      tile("Open RFQs (untriaged/triaged)", n0(open.length), `${open.filter(r => r.urgency === "aog").length} AOG`) +
      tile("Quote win rate", pct(win), `${decided.length} quotes decided`) +
      tile("AOG response within SLA", pct(aogHit), `${aog.length} AOG events`) +
      tile("Active international customers", n0(uniq(ev.filter(e => { const c = D.custById[e.cust]; return c && c.country !== s.homeCountry; }).map(e => e.cust)).length), "in period") +
      `</div>` +
      `<div class="grid">` +
      card("Alerts", "Exceptions that need a person", alerts) +
      card("Month-6 test", `Since ${fmtDate(parseDate(s.windowStart))} · targets editable in Data & settings`, `<table class="data"><thead><tr><th>Test</th><th class="num">Actual / target</th><th>Progress</th><th>Status</th></tr></thead><tbody>${scoreRows}</tbody></table>`) +
      `</div><div class="grid one">` +
      card("Revenue by stream, last 12 months", "USD, monthly", columnChart({ categories: cats, series, fmt: "usd" }), seriesTable(cats, series, "usd")) +
      `</div>`;
  }
  function msChip(m) {
    if (!m) return chip("neutral", "Not tracked");
    const st = String(m.status).toLowerCase();
    if (["done", "verified", "filed", "complete", "completed"].includes(st)) return chip("good", "Done");
    if (st === "refuted") return chip("critical", "Refuted");
    if (m.due_date && m.due_date < asOf()) return chip("critical", "Overdue");
    if (st === "in_progress") return chip("warning", "In progress");
    return chip("neutral", "Open");
  }
  function periodText() { return `${fmtDate(periodStart())} to ${fmtDate(asOf())}`; }

  function pageSales(D, M) {
    const s = state.settings;
    const rf = M.rfqs.filter(r => inPeriod(r.received_at));
    const quoted = rf.filter(r => r.quote);
    const decided = rf.filter(r => r.status === "won" || r.status === "lost");
    const won = decided.filter(r => r.status === "won");
    const tRoutine = median(quoted.filter(r => r.urgency !== "aog").map(r => days(r.received_at, r.quote.quoted_at) * 24));
    const tAog = median(quoted.filter(r => r.urgency === "aog").map(r => days(r.received_at, r.quote.quoted_at) * 24));
    const months = lastMonths(12), cats = months.map(monthLabel);
    const regions = REGION_ORDER.filter(r => M.rfqs.some(x => x.region === r));
    const series = regions.map(r => ({ name: r, color: REGION_COLOR[r], values: months.map(m => M.rfqs.filter(x => x.region === r && monthKey(x.received_at) === m).length) }));

    const statusOrder = ["new", "triaged", "quoted", "won", "lost"];
    const byStatus = statusOrder.map(st => ({ label: st[0].toUpperCase() + st.slice(1), value: rf.filter(r => r.status === st).length }));
    const lost = [...groupBy(D.quotes.filter(q => q.outcome === "lost" && inPeriod(q.quoted_at)), q => q.lost_reason || "Not recorded")].map(([k, v]) => ({ label: k, value: v.length })).sort((a, b) => b.value - a.value);
    const winByRegion = regions.map(r => { const d = decided.filter(x => x.region === r); return { label: r, value: d.length ? d.filter(x => x.status === "won").length / d.length : 0, extra: [["Decided", n0(d.length)]], metric: "Win rate" }; }).filter(i => i.extra[0][1] !== "0");
    const lines = D.rfq_lines.filter(l => inPeriod(l.received_at));
    const topParts = [...groupBy(lines, l => l.part_number)].map(([k, v]) => ({ label: k, value: v.length, metric: "Requests", extra: [["Qty requested", n0(sum(v, l => l.qty || 1))], ["Won", n0(v.filter(l => l.status === "won").length)]] })).sort((a, b) => b.value - a.value).slice(0, 12);

    const openRows = M.rfqs.filter(r => ["new", "triaged", "quoted"].includes(r.status))
      .sort((a, b) => (a.urgency === "aog" ? 0 : a.urgency === "critical" ? 1 : 2) - (b.urgency === "aog" ? 0 : b.urgency === "critical" ? 1 : 2) || a.received_at - b.received_at);
    const urgChip = u => u === "aog" ? chip("critical", "AOG") : u === "critical" ? chip("serious", "Critical") : chip("neutral", "Routine");

    return `<h1 class="page-title">Sales & RFQs</h1><p class="page-sub">${periodText()}</p><div class="tiles">` +
      tile("RFQs received", n0(rf.length), `${n0(lines.length)} part lines`) +
      tile("Quote rate", pct(rf.length ? quoted.length / rf.length : NaN), `${quoted.length} quoted`) +
      tile("Win rate", pct(decided.length ? won.length / decided.length : NaN), `${won.length} won of ${decided.length} decided`) +
      tile("Median time to quote, routine", isFinite(tRoutine) ? n1(tRoutine) + " h" : "-", "RFQ received to quote sent") +
      tile("Median time to quote, AOG", isFinite(tAog) ? n1(tAog) + " h" : "-", "") +
      tile("Export-control reviews", n0(rf.filter(r => r.export_control_review).length), "RFQs flagged") +
      `</div><div class="grid one">` +
      card("RFQs received by region", "Count per month, last 12 months", columnChart({ categories: cats, series }), seriesTable(cats, series, "num")) +
      `</div><div class="grid">` +
      card("Pipeline by status", "RFQs received in period", hbars(byStatus, { color: "var(--series-1)" })) +
      card("Win rate by region", "Won ÷ (won + lost)", hbars(winByRegion, { fmt: "pct", max: 1 })) +
      card("Most requested part numbers", "Request lines in period. Candidates for Arrow's top-50 stock list", hbars(topParts)) +
      card("Lost-quote reasons", "Quotes lost in period", hbars(lost, { color: "var(--series-2)" })) +
      `</div><div class="grid one">` +
      card("Open RFQ queue", "AOG first, then oldest", table([
        { label: "RFQ", get: r => r.rfq_id }, { label: "Received", get: r => fmtDate(r.received_at) },
        { label: "Age (d)", num: true, get: r => n1(Math.max(0, days(r.received_at, asOf()))) },
        { label: "Customer", get: r => custName(r.cust, r.customer_id) }, { label: "Region", get: r => r.region },
        { label: "Urgency", html: r => urgChip(r.urgency) }, { label: "Status", get: r => r.status },
        { label: "Lines", num: true, get: r => r.lines.length },
        { label: "Export control", html: r => r.export_control_review ? chip("warning", "Review") : "" },
        { label: "Quote approved", html: r => r.quote ? (r.quote.approved_by_human ? chip("good", "Yes") : chip("warning", "Awaiting")) : "" },
      ], openRows)) + `</div>`;
  }

  function pageCustomers(D, M) {
    const ev = M.revEvents.filter(e => inPeriod(e.d));
    const byCust = groupBy(ev, e => e.cust);
    const rows = D.customers.map(c => {
      const e = byCust.get(c.id) || [];
      const ords = M.orders.filter(o => o.customer_id === c.id);
      const last = M.revEvents.filter(x => x.cust === c.id).map(x => x.d).sort((a, b) => b - a)[0];
      return { c, rev: sum(e, x => x.rev), gp: sum(e, x => x.rev - x.cost), orders: ords.length, rfqs: M.rfqs.filter(r => r.customer_id === c.id && inPeriod(r.received_at)).length, last };
    }).sort((a, b) => b.rev - a.rev);
    const total = sum(rows, r => r.rev);
    const top5 = sum(rows.slice(0, 5), r => r.rev);
    const regions = REGION_ORDER.map(r => ({ label: r, value: sum(rows.filter(x => x.c.region === r), x => x.rev), color: REGION_COLOR[r], metric: "Revenue",
      extra: [["Customers active", n0(rows.filter(x => x.c.region === r && x.rev > 0).length)]] })).filter(i => i.value > 0);
    const types = [...groupBy(rows, r => r.c.type)].map(([k, v]) => ({ label: k, value: sum(v, x => x.rev), metric: "Revenue" })).filter(i => i.value > 0).sort((a, b) => b.value - a.value);
    return `<h1 class="page-title">Customers</h1><p class="page-sub">${periodText()}</p><div class="tiles">` +
      tile("Customers on file", n0(D.customers.length), "") +
      tile("Active in period", n0(rows.filter(r => r.rev > 0).length), "with revenue") +
      tile("Top-5 concentration", pct(total ? top5 / total : NaN), "share of period revenue") +
      tile("Repeat customers", n0(rows.filter(r => r.orders > 1).length), "2+ parts orders, all time") +
      `</div><div class="grid">` +
      card("Revenue by region", "USD in period", hbars(regions, { fmt: "usd" })) +
      card("Revenue by customer type", "Arrow Space end-user types", hbars(types, { fmt: "usd", color: "var(--series-1)" })) +
      `</div><div class="grid one">` +
      card("Customer table", "Sorted by period revenue", table([
        { label: "Customer", get: r => r.c.name }, { label: "Type", get: r => r.c.type }, { label: "Country", get: r => r.c.country }, { label: "Region", get: r => r.c.region },
        { label: "RFQs", num: true, get: r => r.rfqs }, { label: "Parts orders (all)", num: true, get: r => r.orders },
        { label: "Revenue", num: true, get: r => usd(r.rev, false) }, { label: "GM %", num: true, get: r => r.rev ? pct(r.gp / r.rev, 1) : "-" },
        { label: "Last activity", get: r => fmtDate(r.last) },
        { label: "Days since", num: true, get: r => r.last ? n0(days(r.last, asOf())) : "-" },
      ], rows)) + `</div>`;
  }

  function pageShop(D, M) {
    const s = state.settings, W = D.work_orders;
    const done = W.filter(w => w.completed_at && inPeriod(w.completed_at));
    const open = W.filter(w => !w.completed_at);
    const recv = W.filter(w => inPeriod(w.received_at));
    const tat = median(done.map(w => w.tat));
    const ber = done.length ? done.filter(w => w.ber).length / done.length : NaN;
    const models = [...groupBy(done, w => w.propeller_model)].map(([k, v]) => ({ label: k, value: median(v.map(w => w.tat)), metric: "Median TAT", extra: [["Jobs", n0(v.length)]] })).sort((a, b) => b.value - a.value);
    const st = ["received", "in_work", "awaiting_parts"].map(x => ({ label: x.replace("_", " "), value: open.filter(w => w.status === x).length }));
    const months = lastMonths(12), cats = months.map(monthLabel);
    const series = [{ name: "Completed", color: "var(--series-2)", values: months.map(m => W.filter(w => w.completed_at && monthKey(w.completed_at) === m).length) }];
    const rev = sum(done, w => w.price), gp = rev - sum(done, w => w.cost);
    return `<h1 class="page-title">Propeller shop</h1><p class="page-sub">Kolkata Hartzell recommended service facility · ${periodText()}</p><div class="tiles">` +
      tile("Work in progress", n0(open.length), `${open.filter(w => w.age > s.tatTarget).length} past ${s.tatTarget}-day target`) +
      tile("Received in period", n0(recv.length), "") +
      tile("Completed in period", n0(done.length), "") +
      tile("Median turnaround", isFinite(tat) ? n1(tat) + " days" : "-", `Target ${s.tatTarget} days`) +
      tile("BER rate", pct(ber, 1), "completed jobs") +
      tile("Shop revenue · GM", usd(rev), rev ? pct(gp / rev, 1) + " gross margin" : "") +
      `</div><div class="grid">` +
      card("Median turnaround by propeller model", "Days, jobs completed in period", hbars(models, { fmt: "days", color: "var(--series-2)" })) +
      card("Open work by status", "Current", hbars(st, { color: "var(--series-2)" })) +
      `</div><div class="grid one">` +
      card("Jobs completed per month", "Last 12 months", columnChart({ categories: cats, series }), seriesTable(cats, series, "num")) +
      card("Open work orders", "Oldest first", table([
        { label: "WO", get: w => w.wo_id }, { label: "Customer", get: w => custName(w.cust, w.customer_id) }, { label: "Model", get: w => w.propeller_model },
        { label: "Serial", get: w => w.serial_number }, { label: "Type", get: w => w.work_type }, { label: "Status", get: w => w.status },
        { label: "Received", get: w => fmtDate(w.received_at) }, { label: "Age (d)", num: true, get: w => n0(w.age) },
        { label: "TAT", html: w => w.age > s.tatTarget ? chip("critical", "Late") : chip("good", "On time") },
      ], open.sort((a, b) => b.age - a.age))) + `</div>`;
  }

  function pageExchange(D, M) {
    const s = state.settings, now = asOf(), U = D.exchange_units, X = D.exchanges;
    const capital = sum(U, u => u.acquisition_cost);
    const first = X.map(e => e.dispatched_at).filter(Boolean).sort((a, b) => a - b)[0];
    const unitYears = sum(U, u => { const a = u.acquired_at || first; return a ? Math.max(0, days(a, now)) / 365 : 0; });
    const capacity = unitYears * 365 / s.cycleDays;
    const util = capacity ? X.length / capacity : NaN;
    const incr = sum(X, e => e.contribution + s.newBusinessShare * e.overhaulMargin);
    const annualised = unitYears && capital ? (incr / (unitYears / Math.max(U.length, 1))) / capital : NaN;
    const cycles = X.filter(e => e.core_received_at).map(e => days(e.dispatched_at, e.core_received_at));
    const statusChip = st => ({ on_shelf: chip("good", "On shelf"), with_customer: chip("neutral", "With customer"), core_in_transit: chip("neutral", "Core in transit"), in_overhaul: chip("warning", "In overhaul"), quarantine: chip("critical", "Quarantine") }[st] || chip("neutral", st));
    const unitCards = U.map(u => {
      const ex = X.filter(e => e.unit_id === u.unit_id).sort((a, b) => b.dispatched_at - a.dispatched_at);
      const cur = ex[0] && !ex[0].core_received_at ? ex[0] : null;
      return `<div class="unit"><div class="unit-model">${esc(u.propeller_model)}</div><div class="unit-meta">${esc(u.unit_id)} · S/N ${esc(u.serial_number || "-")}</div>` +
        `<div style="margin:8px 0">${statusChip(u.status)}${cur && cur.overdue ? " " + chip("critical", "Core overdue") : ""}</div>` +
        `<div class="unit-meta">${ex.length} exchanges · ${usd(sum(ex, e => e.contribution))} fees net of freight</div>` +
        (cur ? `<div class="unit-meta">Out with ${esc(custName(cur.cust, cur.customer_id))} since ${fmtDate(cur.dispatched_at)}</div>` : "") + `</div>`;
    }).join("") || `<div class="empty">No exchange units loaded</div>`;
    const months = lastMonths(12), cats = months.map(monthLabel);
    const series = [{ name: "Exchanges dispatched", color: "var(--series-3)", values: months.map(m => X.filter(e => monthKey(e.dispatched_at) === m).length) }];
    return `<h1 class="page-title">Exchange pool</h1><p class="page-sub">Live pool against the pricing model (arrow-aviation/models). Planned cycle ${s.cycleDays} days per exchange.</p><div class="tiles">` +
      tile("Units in pool", n0(U.length), usd(capital) + " capital") +
      tile("Exchanges to date", n0(X.length), first ? "since " + fmtDate(first) : "") +
      tile("Utilisation vs plan", pct(util), "exchanges ÷ capacity at planned cycle") +
      tile("Median core return", isFinite(median(cycles)) ? n1(median(cycles)) + " days" : "-", "dispatch to core received") +
      tile("Incremental margin to date", usd(incr), `fee − freight + ${pct(s.newBusinessShare)} of overhaul margin`) +
      tile("Annualised return on pool capital", pct(annualised), "before capital charge") +
      `</div><div class="grid one">` + card("Unit board", "Status of every pool unit", `<div class="units">${unitCards}</div>`) + `</div>` +
      `<div class="grid one">` + card("Exchanges per month", "Last 12 months", columnChart({ categories: cats, series }), seriesTable(cats, series, "num")) +
      card("Exchange register", "Newest first", table([
        { label: "Exchange", get: e => e.exchange_id }, { label: "Unit", get: e => e.unit_id }, { label: "Customer", get: e => custName(e.cust, e.customer_id) },
        { label: "Dispatched", get: e => fmtDate(e.dispatched_at) }, { label: "Core due", get: e => fmtDate(e.core_due_at) }, { label: "Core received", get: e => fmtDate(e.core_received_at) },
        { label: "Core", html: e => e.core_received_at ? chip("good", "Returned") : e.overdue ? chip("critical", "Overdue") : chip("neutral", "Awaited") },
        { label: "Fee", num: true, get: e => usd(e.exchange_fee, false) }, { label: "Freight", num: true, get: e => usd(e.freight, false) },
        { label: "Overhaul margin", num: true, get: e => usd(e.overhaulMargin, false) },
      ], X.slice().sort((a, b) => b.dispatched_at - a.dispatched_at))) + `</div>`;
  }

  function pageInventory(D, M) {
    const now = asOf(), I = D.inventory;
    const val = i => i.qty_on_hand * i.unit_cost;
    const age = i => i.last_movement_at ? days(i.last_movement_at, now) : 9999;
    const buckets = [["0–90 d", 0, 90], ["91–180 d", 90, 180], ["181–365 d", 180, 365], ["> 1 year", 365, 1e9]];
    const locs = uniq(I.map(i => i.location)).sort();
    const colors = ["var(--series-1)", "var(--series-2)", "var(--series-3)", "var(--series-4)"];
    const series = locs.slice(0, 4).map((l, k) => ({ name: l, color: colors[k], values: buckets.map(([, a, b]) => sum(I.filter(i => i.location === l && age(i) > a && age(i) <= b), val)) }));
    const total = sum(I, val);
    const slow = I.filter(i => age(i) > 180).sort((a, b) => val(b) - val(a));
    // demand match: stock lines requested in period
    const req = new Set(D.rfq_lines.filter(l => inPeriod(l.received_at)).map(l => l.part_number));
    const locItems = locs.map((l, k) => ({ label: l, value: sum(I.filter(i => i.location === l), val), color: colors[k % 4], metric: "Stock value", extra: [["Lines", n0(I.filter(i => i.location === l).length)]] }));
    return `<h1 class="page-title">Inventory</h1><p class="page-sub">Stock at cost, USD · as of ${fmtDate(now)}</p><div class="tiles">` +
      tile("Stock value", usd(total), `${n0(I.length)} stock lines`) +
      locs.map(l => tile(l, usd(sum(I.filter(i => i.location === l), val)), pct(total ? sum(I.filter(i => i.location === l), val) / total : NaN) + " of value")).join("") +
      tile("Not moved in 1 year", usd(sum(I.filter(i => age(i) > 365), val)), "candidates to sell down") +
      tile("Stock lines requested in period", pct(I.length ? I.filter(i => req.has(i.part_number)).length / I.length : NaN), "stock that matches live demand") +
      `</div><div class="grid">` +
      card("Stock value by age and location", "Days since last movement", columnChart({ categories: buckets.map(b => b[0]), series, fmt: "usd" }), seriesTable(buckets.map(b => b[0]), series, "usd")) +
      card("Stock value by location", "Kolkata versus Sharjah (Opportunity 5 test)", hbars(locItems, { fmt: "usd" })) +
      `</div><div class="grid one">` +
      card("Slow movers", "Not moved in 180+ days, highest value first", table([
        { label: "Part number", get: i => i.part_number }, { label: "Description", get: i => i.description }, { label: "Location", get: i => i.location },
        { label: "Cond.", get: i => i.condition }, { label: "Qty", num: true, get: i => n0(i.qty_on_hand) }, { label: "Value", num: true, get: i => usd(val(i), false) },
        { label: "Days idle", num: true, get: i => n0(age(i)) }, { label: "Requested in period", html: i => req.has(i.part_number) ? chip("good", "Yes") : "" },
      ], slow)) + `</div>`;
  }

  function pageFinance(D, M) {
    const P = D.pnl_monthly.slice().sort((a, b) => String(a.month).localeCompare(String(b.month)));
    if (!P.length) return `<h1 class="page-title">Finance</h1>` + card("No P&L loaded", "", `<div class="empty">Load pnl_monthly.csv (monthly export from Tally) on the Data & settings tab.</div>`);
    const rows = P.map(p => { const rev = p.revenue_parts + p.revenue_mro + p.revenue_exchange; const gp = rev - p.cogs; return Object.assign({}, p, { rev, gp, gm: rev ? gp / rev : NaN, op: gp - p.opex }); });
    const cats = rows.map(r => monthLabel(r.month));
    const series = [["Parts", "revenue_parts", "var(--series-1)"], ["Propeller shop", "revenue_mro", "var(--series-2)"], ["Exchange", "revenue_exchange", "var(--series-3)"]]
      .map(([name, k, color]) => ({ name, color, values: rows.map(r => r[k]) }));
    const gmS = [{ name: "Gross margin %", color: "var(--series-1)", values: rows.map(r => r.gm) }];
    const opS = [{ name: "Operating result", color: "var(--series-1)", values: rows.map(r => r.op) }];
    const ytd = rows.filter(r => String(r.month).slice(0, 4) === String(asOf().getFullYear()));
    const yRev = sum(ytd, r => r.rev), yGp = sum(ytd, r => r.gp), yOp = sum(ytd, r => r.op);
    const last = rows[rows.length - 1];
    return `<h1 class="page-title">Finance</h1><p class="page-sub">Monthly P&L from Tally export, converted to USD at INR ${state.settings.fxINR} per USD (set in Data & settings)</p><div class="tiles">` +
      tile("Revenue, year to date", usd(yRev), `${ytd.length} months`) +
      tile("Gross margin, year to date", pct(yRev ? yGp / yRev : NaN, 1), usd(yGp)) +
      tile("Operating result, year to date", `<span class="${yOp < 0 ? "neg" : ""}">${usd(yOp)}</span>`, "gross profit less opex") +
      tile("Latest month", esc(monthLabel(last.month)), `${usd(last.rev)} revenue · ${pct(last.gm, 1)} GM`) +
      `</div><div class="grid">` +
      card("Revenue by stream", "USD per month", columnChart({ categories: cats, series, fmt: "usd" }), seriesTable(cats, series, "usd")) +
      card("Operating result", "Gross profit less opex, USD per month", columnChart({ categories: cats, series: opS, fmt: "usd" }), seriesTable(cats, opS, "usd")) +
      card("Gross margin", "Monthly", lineChart({ categories: cats, series: gmS, fmt: "pct" }), seriesTable(cats, gmS, "pct")) +
      `</div><div class="grid one">` +
      card("Monthly P&L", "USD", table([
        { label: "Month", get: r => monthLabel(r.month) }, { label: "Parts", num: true, get: r => usd(r.revenue_parts, false) },
        { label: "Propeller shop", num: true, get: r => usd(r.revenue_mro, false) }, { label: "Exchange", num: true, get: r => usd(r.revenue_exchange, false) },
        { label: "Revenue", num: true, get: r => usd(r.rev, false) }, { label: "COGS", num: true, get: r => usd(r.cogs, false) },
        { label: "Gross profit", num: true, get: r => usd(r.gp, false) }, { label: "GM %", num: true, get: r => pct(r.gm, 1) },
        { label: "Opex", num: true, get: r => usd(r.opex, false) },
        { label: "Operating result", num: true, html: r => `<span class="${r.op < 0 ? "neg" : ""}">${esc(usd(r.op, false))}</span>` },
      ], rows.slice().reverse())) + `</div>`;
  }

  function pageCompliance(D, M) {
    const s = state.settings;
    const shipped = M.orders.filter(o => o.shipped_at);
    const cov = shipped.length ? 1 - M.untraced.length / shipped.length : NaN;
    const qp = D.quotes.filter(q => inPeriod(q.quoted_at));
    const appr = qp.length ? qp.filter(q => q.approved_by_human).length / qp.length : NaN;
    const below = qp.filter(q => q.margin_pct < s.marginFloor);
    const ec = M.rfqs.filter(r => r.export_control_review);
    const ecOpen = ec.filter(r => ["new", "triaged", "quoted"].includes(r.status));
    const types = [...groupBy(D.trace_docs, t => t.type)].map(([k, v]) => ({ label: k, value: v.length })).sort((a, b) => b.value - a.value);
    return `<h1 class="page-title">Compliance & gates</h1><p class="page-sub">Arrow Space non-negotiables: traceability on every part, human approval of every price, margin floor, export-control sign-off</p><div class="tiles">` +
      tile("Traceability coverage", pct(cov, 1), `${M.untraced.length} shipped orders missing documents`) +
      tile("Quotes approved by a human", pct(appr, 1), "quotes in period") +
      tile("Quotes below margin floor", n0(below.length), `floor ${pct(s.marginFloor)} · in period`) +
      tile("Export-control reviews open", n0(ecOpen.length), `${ec.length} flagged all time`) +
      `</div><div class="grid">` +
      card("Shipped orders without traceability", "Must be fixed before the part is used", table([
        { label: "Order", get: o => o.order_id }, { label: "Customer", get: o => custName(o.cust, o.customer_id) }, { label: "Shipped", get: o => fmtDate(o.shipped_at) },
        { label: "Ship from", get: o => o.ship_from }, { label: "Value", num: true, get: o => usd(o.revenue, false) },
      ], M.untraced)) +
      card("Traceability documents by type", "All time", hbars(types)) +
      `</div><div class="grid one">` +
      card("Gates and milestones", "From VERIFICATION_TRACKER.md and the Month-6 test", table([
        { label: "ID", get: m => m.id }, { label: "Item", get: m => m.item }, { label: "Category", get: m => m.category }, { label: "Owner", get: m => m.owner },
        { label: "Due", get: m => fmtDate(m.due_date) }, { label: "Status", html: m => msChip(m) }, { label: "Evidence", get: m => m.evidence },
      ], D.milestones.slice().sort((a, b) => (a.due_date || 0) - (b.due_date || 0)))) +
      card("Open export-control reviews", "Human sign-off required", table([
        { label: "RFQ", get: r => r.rfq_id }, { label: "Customer", get: r => custName(r.cust, r.customer_id) }, { label: "End user", get: r => r.end_user_type },
        { label: "Received", get: r => fmtDate(r.received_at) }, { label: "Status", get: r => r.status }, { label: "Parts", get: r => r.lines.map(l => l.part_number).join(", ") },
      ], ecOpen)) + `</div>`;
  }

  function pageData(D) {
    const s = state.settings;
    const rows = Object.entries(TABLES).map(([name, spec]) => {
      const i = state.issues[name];
      let st;
      if (!i.loaded) st = chip("neutral", "Not loaded");
      else if (i.missing.length) st = chip("critical", "Missing columns");
      else if (i.badDates || i.badNums || i.badCurrency) st = chip("warning", "Loaded with issues");
      else st = chip("good", "Loaded");
      const notes = [i.missing.length ? "Missing: " + i.missing.join(", ") : "", i.badDates ? i.badDates + " unreadable dates" : "", i.badNums ? i.badNums + " unreadable numbers" : "", i.badCurrency ? i.badCurrency + " unknown currencies" : ""].filter(Boolean).join(" · ");
      return `<tr><td><b>${esc(spec.file)}</b></td><td>${st}</td><td class="num">${n0(i.rows)}</td><td>${esc(notes)}</td><td><button class="btn btn-sm" data-template="${name}">Template</button></td></tr>`;
    }).join("");
    const f = (k, label, type = "number", step = "any") => `<label>${esc(label)}<input data-setting="${k}" type="${type}" step="${step}" value="${esc(s[k])}"></label>`;
    return `<h1 class="page-title">Data & settings</h1><p class="page-sub">Mode: <b>${state.mode === "demo" ? "synthetic demo" : "Arrow data (this browser only)"}</b>. Files are read locally; nothing is uploaded.</p>` +
      `<div class="grid one">` + card("Load Arrow exports", "Drop CSV files named as below. Loading any file switches the dashboard to Arrow data.",
        `<div id="dropzone" class="dropzone">Drop CSV files here, or <button class="btn btn-sm" type="button" data-action="pick">choose files</button></div>` +
        `<div class="row-actions"><button class="btn" type="button" data-action="clear">Clear Arrow data and return to demo</button></div>`) +
      card("Datasets", "Column definitions are in DATA_CONTRACT.md", `<table class="data"><thead><tr><th>File</th><th>Status</th><th class="num">Rows</th><th>Notes</th><th></th></tr></thead><tbody>${rows}</tbody></table>`) +
      card("Settings", state.mode === "demo" ? "Demo settings are fixed; they become editable once Arrow data is loaded" : "Saved in this browser",
        `<div class="settings">` +
        f("asOf", "As-of date (blank = today)", "date") + f("windowStart", "Month-6 window start", "date") +
        `<label>Home country<input data-setting="homeCountry" type="text" value="${esc(s.homeCountry)}"></label>` +
        f("fxINR", "INR per USD (placeholder until finance sets it)") + f("fxAED", "AED per USD") +
        f("marginFloor", "Margin floor (fraction, 0.12 = 12%)") + f("tatTarget", "Propeller TAT target (days)") +
        f("cycleDays", "Exchange cycle plan (days)") + f("newBusinessShare", "Exchange new-business share (fraction)") +
        f("targetIntl", "Target: international customers") + f("targetReorders", "Target: reorders") + f("targetPoolMonths", "Target: pool months running") +
        `</div>`) + `</div>`;
  }

  // ------------------------------------------------------------------ templates
  const TEMPLATE_COLS = {
    customers: "id,name,type,country,region",
    rfq_lines: "rfq_id,received_at,channel,customer_id,end_user_type,urgency,export_control_review,status,part_number,qty,condition,ata_chapter",
    quotes: "quote_id,rfq_id,quoted_at,total,currency,margin_pct,margin_floor_ok,approved_by_human,outcome,lost_reason",
    order_lines: "order_id,quote_id,customer_id,placed_at,status,part_number,qty,unit_price,unit_cost,currency,condition,ship_from,shipped_at,delivered_at",
    aog_events: "id,rfq_id,opened_at,responded_at,sla_minutes,resolved",
    trace_docs: "id,order_id,type,issued_by,file_ref",
    work_orders: "wo_id,customer_id,propeller_model,serial_number,work_type,received_at,completed_at,status,price,cost,currency,ber",
    exchange_units: "unit_id,propeller_model,serial_number,acquisition_cost,currency,acquired_at,status",
    exchanges: "exchange_id,unit_id,customer_id,dispatched_at,core_due_at,core_received_at,exchange_fee,overhaul_price,overhaul_cost,freight,currency,core_ber",
    inventory: "part_number,description,location,condition,qty_on_hand,unit_cost,currency,last_movement_at,us_origin",
    pnl_monthly: "month,revenue_parts,revenue_mro,revenue_exchange,cogs,opex,currency",
    milestones: "id,item,category,owner,due_date,status,evidence",
  };
  function downloadTemplate(name) {
    const blob = new Blob([TEMPLATE_COLS[name] + "\n"], { type: "text/csv" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = TABLES[name].file; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  // ------------------------------------------------------------------ loading files
  function tableForFile(fname) {
    const base = fname.toLowerCase().replace(/\.csv$/, "");
    for (const [name, spec] of Object.entries(TABLES)) if (base === spec.file.replace(/\.csv$/, "") || base.startsWith(name)) return name;
    return null;
  }
  async function ingest(files) {
    const unknown = []; let n = 0;
    if (state.mode === "demo") { state.raw = {}; state.mode = "live"; state.settings = Object.assign({}, LIVE_DEFAULTS); }
    for (const f of files) {
      const t = tableForFile(f.name);
      if (!t) { unknown.push(f.name); continue; }
      state.raw[t] = await f.text(); n++;
    }
    saveData(); saveSettings();
    if (unknown.length) alert("Not recognised (check file names): " + unknown.join(", "));
    if (n) { state.tab = "data"; render(); }
  }

  // ------------------------------------------------------------------ render
  let D, M;
  function render() {
    cardSeq = 0; CHARTS.length = 0;
    D = buildModel(); M = compute(D);
    document.getElementById("data-badge").className = "badge " + state.mode;
    document.getElementById("data-badge").textContent = state.mode === "demo" ? "DEMO DATA" : "ARROW DATA";
    document.getElementById("demo-banner").hidden = state.mode !== "demo";
    document.getElementById("asof").textContent = "As of " + fmtDate(asOf());
    const crit = M.alerts.filter(a => a.lvl === "critical");
    const counts = {}; crit.forEach(a => counts[a.tab] = (counts[a.tab] || 0) + 1);
    counts.overview = crit.length;
    document.getElementById("tabs").innerHTML = PAGES.map(([id, label]) =>
      `<button class="tab" role="tab" aria-selected="${state.tab === id}" data-tab="${id}">${esc(label)}${counts[id] ? `<span class="count">${counts[id]}</span>` : ""}</button>`).join("");
    const pages = { overview: pageOverview, sales: pageSales, customers: pageCustomers, shop: pageShop, exchange: pageExchange, inventory: pageInventory, finance: pageFinance, compliance: pageCompliance, data: pageData };
    const view = document.getElementById("view");
    view.innerHTML = pages[state.tab](D, M);
    bindTips(view); bindToggles(view); bindPage(view); drawCharts(view);
  }
  function bindPage(view) {
    view.querySelectorAll("[data-goto]").forEach(b => b.addEventListener("click", () => { state.tab = b.getAttribute("data-goto"); render(); window.scrollTo(0, 0); }));
    view.querySelectorAll("[data-template]").forEach(b => b.addEventListener("click", () => downloadTemplate(b.getAttribute("data-template"))));
    view.querySelectorAll("[data-action=pick]").forEach(b => b.addEventListener("click", () => document.getElementById("file-input").click()));
    view.querySelectorAll("[data-action=clear]").forEach(b => b.addEventListener("click", () => {
      if (!confirm("Remove Arrow data from this browser and return to the demo?")) return;
      localStorage.removeItem(LS_DATA); localStorage.removeItem(LS_SETTINGS); loadState(); render();
    }));
    view.querySelectorAll("[data-setting]").forEach(inp => {
      if (state.mode === "demo") inp.disabled = true;
      inp.addEventListener("change", () => {
        const k = inp.getAttribute("data-setting");
        state.settings[k] = inp.type === "number" ? Number(inp.value) : inp.value;
        saveSettings(); render();
      });
    });
    const dz = view.querySelector("#dropzone");
    if (dz) {
      dz.addEventListener("dragover", e => { e.preventDefault(); dz.classList.add("over"); });
      dz.addEventListener("dragleave", () => dz.classList.remove("over"));
      dz.addEventListener("drop", e => { e.preventDefault(); dz.classList.remove("over"); ingest([...e.dataTransfer.files]); });
    }
  }

  function init() {
    loadState();
    document.getElementById("tabs").addEventListener("click", e => { const b = e.target.closest("[data-tab]"); if (b) { state.tab = b.getAttribute("data-tab"); render(); } });
    document.getElementById("period").addEventListener("change", e => { state.period = e.target.value; render(); });
    document.getElementById("btn-load").addEventListener("click", () => document.getElementById("file-input").click());
    document.getElementById("file-input").addEventListener("change", e => { ingest([...e.target.files]); e.target.value = ""; });
    let rt; window.addEventListener("resize", () => { clearTimeout(rt); rt = setTimeout(() => drawCharts(document.getElementById("view")), 150); });
    render();
  }
  window.ArrowDashboard = { state, compute: () => compute(buildModel()) };
  document.addEventListener("DOMContentLoaded", init);
})();
