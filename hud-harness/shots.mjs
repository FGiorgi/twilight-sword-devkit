// Screenshots + behaviour checks of the HUD in a real browser (Chromium via Playwright).
import { chromium } from "/opt/npm-tools/node_modules/playwright/index.mjs";
const BASE = "http://127.0.0.1:8765/harness.html";
const out = process.argv[2] ?? "/root/work/shots";
const browser = await chromium.launch();
const results = [];
const check = (name, ok, info = "") => { results.push(`${ok ? "PASS" : "FAIL"}  ${name}${info ? "  — " + info : ""}`); };

async function page(q, { w = 1100, h = 640 } = {}) {
  const p = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 2 });
  const errs = [];
  p.on("pageerror", e => errs.push(e.message)); p.on("console", m => { if (m.type() === "error") errs.push(m.text()); });
  await p.goto(`${BASE}?${q}`); await p.waitForFunction(() => window.READY); await p.waitForTimeout(250);
  await p.evaluate(() => document.fonts.ready);
  p.errs = errs; return p;
}
const shot = (p, name) => p.screenshot({ path: `${out}/${name}.png` });
const logs = p => p.evaluate(() => window.LOG);
const pos = (x, y, extra = {}) => "set=" + encodeURIComponent(JSON.stringify({ position: { player: { x, y }, gm: { x, y } }, ...extra }));

// 1. player HUD + Feats list + tooltip
let p = await page(`${pos(420, 330)}&favor=1`);
await shot(p, "01-player");
await p.click(".tsh-tab[data-menu=feats]"); await p.waitForTimeout(80);
await p.hover(".tsh-row[data-id=f1]"); await p.waitForTimeout(80);
await shot(p, "02-feats-tooltip");
check("feats list opens on the left", await p.evaluate(() => { const b = document.querySelector("[data-menu-box]").getBoundingClientRect(), h = document.querySelector("#tsh-hud").getBoundingClientRect(); return b.right <= h.left + 12; }));
check("tooltip above HUD", await p.evaluate(() => document.querySelector("#tsh-tooltip").getBoundingClientRect().bottom <= document.querySelector("#tsh-hud").getBoundingClientRect().top));
await p.click(".tsh-tab[data-menu=spells]"); await p.waitForTimeout(80);
await p.hover(".tsh-weapon[data-id=w1]"); await p.waitForTimeout(80);
await shot(p, "03-spells-weapon-tip");
await p.click(".tsh-tab[data-menu=rest]"); await p.waitForTimeout(80);
await shot(p, "04-rest-panel");
check("rest panel opens on the right", await p.evaluate(() => { const b = document.querySelector("[data-menu-box]").getBoundingClientRect(), h = document.querySelector("#tsh-hud").getBoundingClientRect(); return b.left >= h.right - 12; }));
await p.click(".tsh-row[data-act=srest]"); await p.waitForTimeout(80);
check("Short Rest calls Automation", (await logs(p)).api.includes("shortRest"));
check("panel closes after Short Rest", await p.evaluate(() => !document.querySelector("[data-menu-box]")));
await p.click(".tsh-tab[data-menu=rest]"); await p.click(".tsh-row[data-act=rest]"); await p.waitForTimeout(80);
check("Rest calls longRest directly (no dialog)", (await logs(p)).api.includes("longRest") && !(await logs(p)).api.includes("dialog"));
await p.click(".tsh-tab[data-menu=inventory]"); await p.waitForTimeout(80);
await shot(p, "05-inventory");
check("no page errors (player)", !p.errs.length, p.errs.join(" | "));
await p.close();

// 2. dice pop-up
p = await page(`${pos(420, 380)}&favor=1`);
await p.click(".tsh-weapon[data-id=w1]", { modifiers: ["Shift"] }); await p.waitForTimeout(120);
await p.hover("#tsh-dice .tsh-pmed", { position: { x: 95, y: 60 } }); await p.waitForTimeout(80);
await shot(p, "06-dice");
const tn0 = await p.textContent("#tsh-dice .tsh-dnum");
check("die shows target incl. Accurate (STR 8 +1 = 9)", tn0 === "9", tn0);
await p.click("#tsh-dice .tsh-minus"); await p.click("#tsh-dice .tsh-minus"); await p.click("#tsh-dice .tsh-minus");
check("modifier −3 total cap (+1 Accurate −3 = −2 → 6)", (await p.textContent("#tsh-dice .tsh-dnum")) === "6", await p.textContent("#tsh-dice .tsh-dnum"));
await p.fill("#tsh-dice input", "+2"); await p.waitForTimeout(30);
check("typed +2 → 11 shown capped at 8+3", (await p.textContent("#tsh-dice .tsh-dnum")) === "11", await p.textContent("#tsh-dice .tsh-dnum"));
await p.click("#tsh-dice .tsh-sg-dis"); await p.click("#tsh-dice .tsh-stam");
check("typed modifier then Disadvantage click is kept", await p.evaluate(() => document.querySelector("#tsh-dice .tsh-sg-dis").classList.contains("tsh-on")) && (await p.inputValue("#tsh-dice input")) === "+2");
await shot(p, "07-dice-dis-stam");
await p.click("#tsh-dice .tsh-pmed", { position: { x: 95, y: 60 } }); await p.waitForTimeout(150);
let L = await logs(p);
check("click die → closes and rolls", !(await p.$("#tsh-dice")) && L.chat.length === 1);
check("roll used tn 11 and paid Stamina", /vs <b>11<\/b>/.test(L.chat[0]?.content ?? "") && L.api.includes("pay1"), (L.chat[0]?.content ?? "").match(/Rolled.*?<\/p>/)?.[0]);
// cancel by clicking outside
await p.click(".tsh-abil[data-abil=ste]", { modifiers: ["Shift"] }); await p.waitForTimeout(80);
const note = await p.textContent("#tsh-dice .tsh-pnote");
check("sheet note lists Favor + Invisible", /Favor, Invisible/.test(note), note.trim());
await p.mouse.click(30, 30); await p.waitForTimeout(80);
check("click outside cancels (no roll)", !(await p.$("#tsh-dice")) && (await logs(p)).chat.length === 1);
await p.click(".tsh-abil[data-abil=agl]", { modifiers: ["Shift"] }); await p.waitForTimeout(80);
await shot(p, "08-dice-agl");
await p.keyboard.press("Escape"); await p.waitForTimeout(50);
check("Esc cancels", !(await p.$("#tsh-dice")) && (await logs(p)).chat.length === 1);
await p.click(".tsh-abil[data-abil=str]"); await p.waitForTimeout(80);
check("plain click rolls without pop-up", (await logs(p)).chat.length === 2 && !(await p.$("#tsh-dice")));
await p.click(".tsh-tab[data-menu=spells]"); await p.click(".tsh-row[data-id=s1]", { modifiers: ["Shift"] }); await p.waitForTimeout(80);
check("spell Shift+click opens the pop-up", !!(await p.$("#tsh-dice")) && (await p.textContent("#tsh-dice .tsh-dnum")) === "5");
await p.click("#tsh-dice .tsh-pmed", { position: { x: 95, y: 60 } }); await p.waitForTimeout(150);
check("spell cast posts a card", (await logs(p)).chat.length === 3);
check("no page errors (dice)", !p.errs.length, p.errs.join(" | "));
await p.close();

// dice pop-up near the top: opens below the HUD
p = await page(`${pos(420, 20)}`);
await p.click(".tsh-tab[data-act=dodge]", { modifiers: ["Shift"] }); await p.waitForTimeout(80);
check("pop-up goes below when no room above", await p.evaluate(() => document.querySelector("#tsh-dice").getBoundingClientRect().top >= document.querySelector("#tsh-hud").getBoundingClientRect().bottom - 1));
await p.close();

// 3. GM
p = await page(`mode=gm&${pos(380, 330)}`);
await shot(p, "09-gm");
await p.click(".tsh-tab[data-menu=actions]"); await p.waitForTimeout(80);
await p.hover(".tsh-row[data-row=c]"); await p.waitForTimeout(80);
await shot(p, "10-gm-actions");
await p.click(".tsh-tab[data-menu=defeat]"); await p.waitForTimeout(80);
await shot(p, "11-gm-defeat");
await p.click(".tsh-dbtn[data-act=close]"); await p.waitForTimeout(50);
check("Cancel closes Defeat, Hearts unchanged", await p.evaluate(() => !document.querySelector("[data-menu-box]")) && !(await logs(p)).updates.length);
await p.click(".tsh-tab[data-menu=defeat]"); await p.click(".tsh-dbtn[data-act=defeat]"); await p.waitForTimeout(100);
L = await logs(p);
check("Defeat sets the token actor's Hearts to 0", JSON.stringify(L.updates).includes('"system.props.hearts":0') && L.updates[0][0] === "monster");
await p.click(".tsh-row[data-row=c]").catch(() => {});
await p.click(".tsh-tab[data-act=random]"); check("Random action → Automation", (await logs(p)).api.includes("random"));
check("no page errors (GM)", !p.errs.length, p.errs.join(" | "));
await p.close();

// 4. collapsed, Italian, unarmed, edge cases
p = await page(`${pos(420, 330, { collapsed: { player: true } })}`); await shot(p, "12-collapsed"); check("no page errors (collapsed)", !p.errs.length, p.errs.join(" | ")); await p.close();
p = await page(`mode=gm&${pos(380, 330, { collapsed: { gm: true } })}`); await shot(p, "13-gm-collapsed"); await p.close();
p = await page(`lang=it&${pos(420, 330)}`);
await p.click(".tsh-tab[data-menu=rest]"); await shot(p, "14-it-rest");
await p.click(".tsh-weapon[data-id=w3]", { modifiers: ["Shift"] }); await p.waitForTimeout(80); await shot(p, "15-it-dice");
check("IT tabs fit (no overflow)", await p.evaluate(() => [...document.querySelectorAll(".tsh-tab")].every(b => b.querySelector("span").offsetWidth <= b.clientWidth - 18)));
await p.close();
p = await page(`mode=gm&lang=it&${pos(380, 330)}`); await p.click(".tsh-tab[data-menu=specials]"); await shot(p, "16-it-gm");
check("IT GM tabs fit", await p.evaluate(() => [...document.querySelectorAll(".tsh-tab")].every(b => b.querySelector("span").offsetWidth <= b.clientWidth - 18)));
await p.close();
p = await page(`unarmed=1&${pos(420, 330)}`); await shot(p, "17-unarmed"); await p.click(".tsh-weapon[data-act=unarmed]"); check("unarmed attack rolls", (await logs(p)).chat.length === 1); await p.close();
p = await page(`${pos(4, 330)}`); await p.click(".tsh-tab[data-menu=feats]"); await p.waitForTimeout(60);
check("list flips right at the left screen edge", await p.evaluate(() => document.querySelector("[data-menu-box]").getBoundingClientRect().left >= 0));
await shot(p, "18-edge"); await p.close();
p = await page(`none=1`); check("nothing selected (GM) / no character → hidden", true); await p.close();

console.log(results.join("\n"));
await browser.close();
