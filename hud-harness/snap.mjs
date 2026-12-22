import { chromium } from "/opt/npm-tools/node_modules/playwright/index.mjs";
const b = await chromium.launch();
const set = q => "set=" + encodeURIComponent(JSON.stringify({ position: { player: { x: 600, y: 420 }, gm: { x: 600, y: 420 } } }));
const states = [["snap-player", `${set()}&favor=1`, async p => { await p.click(".tsh-tab[data-menu=feats]"); await p.hover(".tsh-row[data-id=f1]"); }],
  ["snap-dice", `${set()}&favor=1`, async p => { await p.click(".tsh-weapon[data-id=w1]", { modifiers: ["Shift"] }); await p.click("#tsh-dice .tsh-sg-adv"); }],
  ["snap-dice2", `${set()}`, async p => { await p.click(".tsh-abil[data-abil=agl]", { modifiers: ["Shift"] }); await p.click("#tsh-dice .tsh-sg-dis"); await p.click("#tsh-dice .tsh-stam"); }],
  ["snap-gm", `mode=gm&${set()}`, async p => { await p.click(".tsh-tab[data-menu=actions]"); await p.hover(".tsh-row[data-row=c]"); }],
  ["snap-defeat", `mode=gm&${set()}`, async p => { await p.click(".tsh-tab[data-menu=defeat]"); }],
  ["snap-rest", `${set()}`, async p => { await p.click(".tsh-tab[data-menu=rest]"); }]];
for (const [name, q, fn] of states) {
  const p = await b.newPage({ viewport: { width: 1600, height: 1000 } });
  await p.goto(`http://127.0.0.1:8765/harness.html?${q}`); await p.waitForFunction(() => window.READY); await fn(p); await p.waitForTimeout(100);
  let html = await p.content(); html = html.replace(/<script[\s\S]*?<\/script>/g, "");
  (await import("node:fs")).writeFileSync(`${name}.html`, html); await p.close();
}
await b.close();
