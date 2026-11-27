#!/usr/bin/env node
// Smoke test: load a module's esmodules + styles into the Foundry mock, fire init → setup → ready, report problems.
// Usage: node smoke.mjs <module-dir> [--lang it] [--player] [--ready-script extra.mjs]
//   --ready-script: an ES module exporting `default async (ctx) => {}` run after "ready" (open windows, post cards…)
// Exit code 1 if anything threw.
import { createMock } from "./lib/foundry-mock.mjs";
import { readFileSync, existsSync } from "node:fs";
import { resolve, join } from "node:path";
import { pathToFileURL } from "node:url";

const args = process.argv.slice(2);
const dir = resolve(args.find(a => !a.startsWith("--")) ?? ".");
const opt = k => { const i = args.indexOf(k); return i >= 0 ? (args[i + 1] ?? true) : null; };
const manifest = JSON.parse(readFileSync(join(dir, "module.json"), "utf8"));
const mock = createMock({ lang: opt("--lang") ?? "en", isGM: !args.includes("--player") });
mock.modules.set(manifest.id, { id: manifest.id, active: true, version: manifest.version, title: manifest.title });
for (const r of manifest.relationships?.requires ?? []) mock.modules.set(r.id, { id: r.id, active: true, api: undefined });

const problems = [];
process.on("unhandledRejection", e => problems.push(["unhandledRejection", e]));
for (const rel of manifest.esmodules ?? []) {
  try { await import(pathToFileURL(join(dir, rel)).href); } catch (e) { problems.push([`import ${rel}`, e]); }
}
for (const css of manifest.styles ?? []) if (!existsSync(join(dir, css))) problems.push([`style ${css}`, new Error("file missing")]);
for (const h of ["init", "i18nInit", "setup", "ready"]) { if (h === "ready") mock.game.ready = true; mock.Hooks.callAll(h); await new Promise(r => setTimeout(r, 20)); }
const extra = opt("--ready-script");
if (extra) { try { const m = await import(pathToFileURL(resolve(extra)).href); await m.default({ ...mock, manifest, dir }); } catch (e) { problems.push(["ready-script", e]); } }
await new Promise(r => setTimeout(r, 50));
problems.push(...mock.hookErrors.map(h => [`hook ${h.hook}`, h.error]));

const api = mock.modules.get(manifest.id)?.api;
console.log(`== ${manifest.id} ${manifest.version} (lang ${mock.game.i18n.lang}, ${mock.game.user.isGM ? "GM" : "player"})`);
console.log(`settings registered: ${Object.keys(mock.registered).length}`);
console.log(`api: ${api ? Object.keys(api).length + " keys" : "none"}`);
console.log(`chat messages posted: ${mock.messages.length}, notifications: ${mock.notes.length}`);
const un = [...mock.unmocked].filter(p => !/\.\w+\.\w+\.\w+\.\w+/.test(p)).sort();
if (un.length) console.log(`unmocked APIs touched (verify against v14 / extend the mock): ${un.length}\n  ` + un.slice(0, 40).join("\n  ") + (un.length > 40 ? `\n  … +${un.length - 40}` : ""));
if (problems.length) { console.log(`PROBLEMS: ${problems.length}`); for (const [w, e] of problems) console.log(`  [${w}] ${e?.stack?.split("\n").slice(0, 3).join(" | ") ?? e}`); process.exit(1); }
console.log("OK: no errors");
