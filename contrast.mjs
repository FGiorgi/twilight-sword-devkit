#!/usr/bin/env node
// Contrast audit in a real browser (Playwright/Chromium): every visible text node must reach 4.5:1
// (3:1 for large text ≥24px or bold ≥18.66px) against its effective background.
// Usage: node contrast.mjs <page.html> [more.html…] [--dark]   (--dark adds class "theme-dark tsa-sheet-dark" to <body>)
// Exit code 1 when any text fails. Also: node contrast.mjs page.html --shot out.png  → saves a full-page screenshot.
import { chromium } from "playwright-core";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const args = process.argv.slice(2);
const files = args.filter(a => !a.startsWith("--") && !/\.png$/.test(a));
const dark = args.includes("--dark");
const shot = args[args.indexOf("--shot") + 1];
const browser = await chromium.launch(process.platform === "win32" ? { channel: "msedge" } : {});
let fails = 0;
for (const f of files) {
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
  await page.goto(pathToFileURL(resolve(f)).href);
  if (dark) await page.evaluate(() => document.body.classList.add("theme-dark", "tsa-sheet-dark"));
  await page.waitForTimeout(150);
  if (args.includes("--shot") && shot) await page.screenshot({ path: shot, fullPage: true });
  const res = await page.evaluate(() => {
    const parse = c => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const [r, g, b, a = 1] = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return { r, g, b, a }; };
    const lum = ({ r, g, b }) => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
    const blend = (top, bot) => ({ r: top.r * top.a + bot.r * (1 - top.a), g: top.g * top.a + bot.g * (1 - top.a), b: top.b * top.a + bot.b * (1 - top.a), a: 1 });
    const bgOf = el => { const layers = []; for (let e = el; e; e = e.parentElement) { const s = getComputedStyle(e); if (s.backgroundImage !== "none") layers.push({ img: true }); const c = parse(s.backgroundColor); if (c && c.a > 0) { layers.push(c); if (c.a >= 1) break; } }
      let out = { r: 255, g: 255, b: 255, a: 1 }; let img = false; for (const l of layers.reverse()) { if (l.img) { img = true; continue; } out = blend(l, out); } return { c: out, img }; };
    const out = []; const seen = new Set();
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const t = walker.currentNode; const el = t.parentElement; if (!el || !t.textContent.trim() || seen.has(el)) continue; seen.add(el);
      const s = getComputedStyle(el); const r = el.getBoundingClientRect();
      if (s.visibility === "hidden" || s.display === "none" || +s.opacity === 0 || r.width === 0 || r.height === 0) continue;
      const fg = parse(s.color); const { c: bg, img } = bgOf(el); const fgB = blend(fg, bg);
      const L1 = lum(fgB), L2 = lum(bg); const ratio = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
      const px = parseFloat(s.fontSize); const large = px >= 24 || (px >= 18.66 && +s.fontWeight >= 700); const need = large ? 3 : 4.5;
      if (ratio < need) out.push({ text: t.textContent.trim().slice(0, 40), ratio: ratio.toFixed(2), need, sel: el.tagName.toLowerCase() + (el.className ? "." + String(el.className).trim().split(/\s+/).join(".") : ""), img });
    }
    return out;
  });
  console.log(`== ${f}${dark ? " (dark)" : ""}: ${res.length ? res.length + " FAIL" : "all text ≥ required contrast"}`);
  for (const r of res.slice(0, 30)) console.log(`  ${r.ratio}:1 < ${r.need}  ${r.sel}  "${r.text}"${r.img ? "  (over a background image — check visually)" : ""}`);
  fails += res.length; await page.close();
}
await browser.close();
process.exit(fails ? 1 : 0);
