// Smoke test: open the built dashboard, visit every tab, fail on any JS error. Saves screenshots.
// Usage: node tests/smoke.js [outdir]
const { chromium } = require("playwright");
const path = require("path");
(async () => {
  const out = process.argv[2] || require("fs").mkdtempSync(path.join(require("os").tmpdir(), "arrow-shots-"));
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 });
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  page.on("console", m => { if (m.type() === "error") errors.push(m.text()); });
  await page.goto("file://" + path.join(__dirname, "..", "dist", "arrow-dashboard.html"));
  const tabs = await page.$$eval("[data-tab]", b => b.map(x => x.getAttribute("data-tab")));
  for (const t of tabs) {
    await page.click(`[data-tab="${t}"]`);
    for (const p of ["30", "all"]) { await page.selectOption("#period", p); }
    await page.selectOption("#period", "365");
    const text = await page.$eval("#view", v => v.innerText);
    if (/NaN|undefined|\[object/.test(text)) errors.push(`tab ${t}: suspicious text ${text.match(/.{0,40}(NaN|undefined|\[object).{0,40}/)[0]}`);
    await page.screenshot({ path: path.join(out, `${t}.png`), fullPage: true });
  }
  // Live-data path: load the demo CSVs as if they were Arrow exports.
  const fs = require("fs");
  const demoDir = path.join(__dirname, "..", "demo");
  const files = fs.readdirSync(demoDir).filter(f => f.endsWith(".csv")).map(f => path.join(demoDir, f));
  page.on("dialog", d => d.accept());
  await page.setInputFiles("#file-input", files);
  await page.waitForFunction(() => document.getElementById("data-badge").textContent === "ARROW DATA");
  const loaded = await page.$$eval("#view .chip.good", c => c.length);
  if (loaded < 12) errors.push(`live load: expected 12 loaded datasets, saw ${loaded}`);
  // A malformed file must be reported, not crash the page.
  const bad = path.join(require("os").tmpdir(), "quotes.csv");
  fs.writeFileSync(bad, "quote_id,rfq_id\nq1,r1\n");
  await page.setInputFiles("#file-input", [bad]);
  const crit = await page.$eval("#view", v => v.innerText.includes("Missing columns"));
  if (!crit) errors.push("malformed quotes.csv was not flagged");
  for (const t of tabs) { await page.click(`[data-tab="${t}"]`); }
  // Reset: clear Arrow data returns to demo.
  await page.click('[data-tab="data"]');
  await page.click('[data-action="clear"]');
  const badge = await page.$eval("#data-badge", b => b.textContent);
  if (badge !== "DEMO DATA") errors.push("clear did not return to demo");
  await browser.close();
  if (errors.length) { console.error("FAIL\n" + errors.join("\n")); process.exit(1); }
  console.log(`OK: ${tabs.length} tabs rendered; live load, malformed-file check and reset passed`);
})();
