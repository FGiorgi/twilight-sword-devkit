// Pixel contrast: hide all text, screenshot, then compare each text colour with the pixels under its box (10th-percentile worst).
import { chromium } from "/opt/npm-tools/node_modules/playwright/index.mjs";
import pkg from "pngjs"; const { PNG } = pkg;
const b = await chromium.launch(); let fails = 0, total = 0;
const lum = ([r, g, bb]) => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(bb); };
const cr = (a, c) => { const x = lum(a), y = lum(c); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
for (const f of process.argv.slice(2)) {
  const p = await b.newPage({ viewport: { width: 1600, height: 1000 } });
  await p.goto(`http://127.0.0.1:8765/${f}`); await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(200);
  const items = await p.evaluate(() => {
    const out = [];
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (w.nextNode()) { const t = w.currentNode, el = t.parentElement; if (!t.textContent.trim() || !el.closest(".tsh-skin")) continue;
      const r = document.createRange(); r.selectNodeContents(t); const bx = r.getBoundingClientRect(); if (!bx.width) continue;
      const c = getComputedStyle(el).color.match(/[\d.]+/g).map(Number); out.push({ text: t.textContent.trim().slice(0, 30), x: bx.x, y: bx.y, w: bx.width, h: bx.height, c, fs: parseFloat(getComputedStyle(el).fontSize), bold: +getComputedStyle(el).fontWeight >= 600 }); }
    // svg text (die number)
    document.querySelectorAll(".tsh-dnum").forEach(t => { const bx = t.getBoundingClientRect(); out.push({ text: "die " + t.textContent, x: bx.x, y: bx.y, w: bx.width, h: bx.height, c: [30, 20, 11], fs: 34, bold: true }); });
    const st = document.createElement("style"); st.textContent = ".tsh-skin *, .tsh-skin { color: transparent !important; text-shadow: none !important; } .tsh-dnum { fill: transparent !important; filter: none !important; }"; document.head.append(st);
    return out; });
  await p.waitForTimeout(50);
  const png = PNG.sync.read(await p.screenshot());
  for (const it of items) {
    const vals = [];
    for (let y = Math.floor(it.y); y < it.y + it.h; y++) for (let x = Math.floor(it.x); x < it.x + it.w; x++) {
      if (x < 0 || y < 0 || x >= png.width || y >= png.height) continue; const i = (y * png.width + x) * 4; vals.push(cr(it.c, [png.data[i], png.data[i + 1], png.data[i + 2]])); }
    vals.sort((a, c) => a - c); const v = vals[Math.floor(vals.length * 0.1)] ?? 21;
    const need = it.fs >= 24 || (it.bold && it.fs >= 18.66) ? 3 : 4.5; total++;
    if (v < need) { fails++; console.log(`${f}: ${v.toFixed(2)} < ${need}  "${it.text}" (${it.fs}px)`); }
  }
  await p.close();
}
console.log(`${total} texts, ${fails} below the limit`); await b.close();
