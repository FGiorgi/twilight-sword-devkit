// Twilight Sword devkit — minimal Foundry v14 + CSB stand-in for smoke tests (Node + jsdom).
// Anything not mocked explicitly is a recording stub: accessing it never throws, but the path is logged
// in `mock.unmocked`, so the report shows which real APIs the code touched and must be checked against v14.
import { JSDOM } from "jsdom";

export function createMock({ lang = "en", isGM = true, settings = {} } = {}) {
  const unmocked = new Set();
  const stub = (path) => new Proxy(function () {}, {
    get(_t, k) {
      if (k === Symbol.toPrimitive) return () => "";
      if (k === "then") return undefined; // not a promise
      if (typeof k === "symbol") return undefined;
      const p = `${path}.${String(k)}`; unmocked.add(p); return stub(p);
    },
    apply() { unmocked.add(`${path}()`); return stub(`${path}()`); },
    construct() { unmocked.add(`new ${path}()`); return stub(`new ${path}`); },
  });
  const withStub = (obj, path) => new Proxy(obj, {
    get(t, k) { if (k in t || typeof k === "symbol") return t[k]; const p = `${path}.${String(k)}`; unmocked.add(p); return stub(p); },
  });

  const dom = new JSDOM(`<!DOCTYPE html><html><head></head><body><div id="interface"></div></body></html>`, { pretendToBeVisual: true, url: "http://localhost/game" });
  const { window } = dom;

  // --- Hooks
  const hooks = {}; const hookErrors = [];
  const Hooks = {
    on(n, fn) { (hooks[n] ??= []).push({ fn, once: false }); return hooks[n].length; },
    once(n, fn) { (hooks[n] ??= []).push({ fn, once: true }); return hooks[n].length; },
    off() {},
    _run(n, args, stopOnFalse) {
      for (const h of [...(hooks[n] ?? [])]) {
        if (h.once) hooks[n].splice(hooks[n].indexOf(h), 1);
        try { const r = h.fn(...args); if (stopOnFalse && r === false) return false; }
        catch (e) { hookErrors.push({ hook: n, error: e }); }
      }
      return true;
    },
    call(n, ...a) { return Hooks._run(n, a, true); },
    callAll(n, ...a) { return Hooks._run(n, a, false); },
    get events() { return hooks; },
  };

  // --- settings
  const registered = {}; const values = { ...settings };
  const settingsApi = {
    register(ns, key, cfg) { registered[`${ns}.${key}`] = cfg; if (!(`${ns}.${key}` in values)) values[`${ns}.${key}`] = cfg?.default; },
    registerMenu() {},
    get(ns, key) { return values[`${ns}.${key}`]; },
    async set(ns, key, v) { values[`${ns}.${key}`] = v; registered[`${ns}.${key}`]?.onChange?.(v); return v; },
    get settings() { return new Map(Object.entries(registered)); },
  };

  // --- dice: deterministic d-roller (seeded)
  let seed = 12345; const rand = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  class Roll {
    constructor(formula, data = {}) { this.formula = String(formula); this.data = data; this._evaluated = false; this.terms = []; this.dice = []; }
    async evaluate() { return this.evaluateSync(); }
    evaluateSync() {
      let f = this.formula.replace(/@([\w.]+)/g, (_, p) => Number(p.split(".").reduce((o, k) => o?.[k], this.data)) || 0);
      f = f.replace(/(\d*)d(\d+)(k[hl]\d*)?/gi, (_, n, s, keep) => {
        const res = Array.from({ length: Number(n || 1) }, () => 1 + Math.floor(rand() * Number(s)));
        this.dice.push({ faces: Number(s), results: res.map(r => ({ result: r, active: true })) });
        if (keep) { const lo = /kl/i.test(keep); return String(lo ? Math.min(...res) : Math.max(...res)); }
        return String(res.reduce((a, b) => a + b, 0));
      });
      try { this.total = Function(`"use strict";return (${f || 0})`)(); } catch { this.total = 0; }
      this._evaluated = true; return this;
    }
    async toMessage(data = {}) { return ChatMessage.create({ ...data, rolls: [this] }); }
    async render() { return `<div class="dice-roll">${this.total}</div>`; }
    static async create(f, d) { return new Roll(f, d); }
  }

  // --- documents
  const messages = [];
  class ChatMessage {
    constructor(data) { Object.assign(this, data); this.id = `msg${messages.length}`; this.flags ??= {}; }
    static async create(data) {
      const m = new ChatMessage(data); if (Hooks.call("preCreateChatMessage", m, data, {}, "user1") === false) return null;
      messages.push(m); Hooks.callAll("createChatMessage", m, {}, "user1"); return m;
    }
    static getSpeaker({ actor, token } = {}) { return { actor: actor?.id ?? null, token: token?.id ?? null, alias: actor?.name ?? "Gamemaster" }; }
    getFlag(ns, k) { return this.flags?.[ns]?.[k]; }
    async setFlag(ns, k, v) { (this.flags[ns] ??= {})[k] = v; return this; }
    async update(d) { Object.assign(this, d); return this; }
    get content() { return this._content ?? ""; } set content(v) { this._content = v; }
  }
  const collection = (items = []) => { const c = new Map(items.map(i => [i.id, i])); c.contents = items; c.getName = n => items.find(i => i.name === n); c.filter = f => items.filter(f); c.find = f => items.find(f); c.map = f => items.map(f); c.some = f => items.some(f); c[Symbol.iterator] = () => items[Symbol.iterator](); return c; };

  // ApplicationV2 with the real read-only `state` getter (pitfall: never assign this.state)
  class ApplicationV2 {
    static DEFAULT_OPTIONS = {}; static PARTS = {};
    static RENDER_STATES = { ERROR: -3, CLOSING: -2, CLOSED: -1, NONE: 0, RENDERING: 1, RENDERED: 2 };
    #state = 0;
    constructor(options = {}) { this.options = { ...this.constructor.DEFAULT_OPTIONS, ...options }; this.position = {}; }
    get state() { return this.#state; }
    get id() { return this.options.id ?? "app"; } get element() { return this._el ??= window.document.createElement("div"); }
    get rendered() { return this.#state === 2; } get window() { return { title: "", content: this.element }; }
    async render() {
      try { const ctx = await this._prepareContext?.({}); const html = await this._renderHTML?.(ctx, {}); this._replaceHTML?.(html, this.element, {}); await this._onRender?.(ctx, {}); this.#state = 2; }
      catch (e) { this.#state = -3; throw new Error(`Failed to render Application "${this.id}": ${e.message}`, { cause: e }); }
      return this;
    }
    async close() { this.#state = -1; } setPosition(p) { Object.assign(this.position, p); } bringToFront() {} minimize() {} maximize() {}
  }
  const HandlebarsApplicationMixin = (B) => class extends B {};

  const user = { id: "user1", name: "GM", isGM, character: null, targets: new Set(), getFlag() {}, setFlag: async () => {} };
  const modules = new Map();

  const game = withStub({
    version: "14.370", release: { generation: 14 }, ready: false,
    i18n: withStub({ lang, localize: k => k, format: (k, d) => `${k} ${JSON.stringify(d ?? {})}`, has: () => false, translations: {} }, "game.i18n"),
    settings: settingsApi, user, users: collection([user]), modules,
    actors: collection([]), items: collection([]), scenes: collection([]), messages: collection(messages), packs: collection([]), folders: collection([]), combats: collection([]),
    system: { id: "custom-system-builder", version: "6.1.2" }, world: { id: "test-world", title: "Test World" },
    socket: { on() {}, emit() {} }, combat: null, keybindings: { register() {} },
  }, "game");

  const utils = withStub({
    mergeObject: (a, b) => Object.assign(a, b), deepClone: o => structuredClone(o), duplicate: o => JSON.parse(JSON.stringify(o)),
    getProperty: (o, p) => p.split(".").reduce((x, k) => x?.[k], o),
    setProperty: (o, p, v) => { const ks = p.split("."); let x = o; ks.slice(0, -1).forEach(k => x = x[k] ??= {}); x[ks.at(-1)] = v; return true; },
    randomID: () => Math.random().toString(36).slice(2, 18), debounce: f => f, isEmpty: o => !o || !Object.keys(o).length,
    escapeHTML: s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`), saveDataToFile: () => {}, sleep: async () => {},
  }, "foundry.utils");

  const foundry = withStub({
    utils,
    applications: withStub({
      api: withStub({ ApplicationV2, HandlebarsApplicationMixin, DialogV2: class extends ApplicationV2 { static async confirm() { return true; } static async prompt() { return null; } static async wait() { return null; } } }, "foundry.applications.api"),
      instances: new Map(), handlebars: withStub({ renderTemplate: async () => "", loadTemplates: async () => {} }, "foundry.applications.handlebars"),
      ux: withStub({ TextEditor: withStub({ enrichHTML: async s => s }, "TextEditor") }, "foundry.applications.ux"),
    }, "foundry.applications"),
    documents: withStub({}, "foundry.documents"),
  }, "foundry");

  const notes = [];
  const ui = withStub({ notifications: { info: m => notes.push(["info", m]), warn: m => notes.push(["warn", m]), error: m => notes.push(["error", m]) }, windows: {}, chat: withStub({}, "ui.chat"), sidebar: withStub({}, "ui.sidebar") }, "ui");

  const globals = {
    window, document: window.document, HTMLElement: window.HTMLElement, Element: window.Element, Node: window.Node, CustomEvent: window.CustomEvent,
    MutationObserver: window.MutationObserver, getComputedStyle: window.getComputedStyle, requestAnimationFrame: f => setTimeout(f, 0),
    addEventListener: window.addEventListener.bind(window), removeEventListener: window.removeEventListener.bind(window), dispatchEvent: window.dispatchEvent.bind(window), matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
    ResizeObserver: class { observe() {} unobserve() {} disconnect() {} }, innerWidth: 1920, innerHeight: 1080, devicePixelRatio: 1,
    localStorage: window.localStorage, sessionStorage: window.sessionStorage, DOMParser: window.DOMParser,
    game, Hooks, foundry, ui, Roll, ChatMessage,
    CONFIG: withStub({ statusEffects: [], debug: {}, Actor: { documentClass: class {} }, Item: { documentClass: class {} }, ChatMessage: { documentClass: ChatMessage } }, "CONFIG"),
    CONST: withStub({ GRID_SNAPPING_MODES: { TOP_LEFT_CORNER: 2 }, WALL_SENSE_TYPES: { NONE: 0, NORMAL: 20 }, WALL_MOVEMENT_TYPES: { NONE: 0, NORMAL: 20 }, CHAT_MESSAGE_STYLES: { OTHER: 0 }, USER_ROLES: { GAMEMASTER: 4 } }, "CONST"),
    canvas: withStub({ ready: false, scene: null, tokens: { placeables: [], controlled: [] }, grid: { size: 100 } }, "canvas"),
    fromUuid: async () => null, fromUuidSync: () => null, Actor: class {}, Item: class {}, Token: class {}, Combat: class {},
    Dialog: class { static async confirm() { return true; } },
    renderTemplate: async () => "", loadTemplates: async () => {}, saveDataToFile: () => {},
  };
  // expose remaining browser globals (addEventListener, setTimeout-free APIs, etc.) without overriding Node's
  for (const k of Object.getOwnPropertyNames(window)) if (!(k in globalThis) && !(k in globals)) { try { const v = window[k]; globals[k] = typeof v === 'function' && !/^[A-Z]/.test(k) ? v.bind(window) : v; } catch {} }
  for (const [k, v] of Object.entries(globals)) { try { globalThis[k] = v; } catch { Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true }); } }

  return { window, game, Hooks, hookErrors, messages, notes, unmocked, registered, values, modules };
}
