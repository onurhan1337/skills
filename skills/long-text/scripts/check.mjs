#!/usr/bin/env node
// Opens a page in every language and on every device, finds text that breaks
// the layout, and writes a board (index.html), report.md and report.json.
// Needs Node 22+ and Chrome or Chromium. No packages.

import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const HELP = `Usage: node check.mjs --url <url> [--url <url> ...] --langs en,de,tr [options]

  --url       Page to check. {lang} is replaced by each language code:
              "http://localhost:3000/{lang}/pricing" or "https://site.test/?lang={lang}".
              A file path works too. Repeat --url for more pages.
  --langs     Language codes, the source language first. Default: en
  --devices   phone, tablet, desktop, small (320 wide) or WIDTHxHEIGHT.
              Default: phone,tablet,desktop
  --stretch   Also check a made-up language: the first language's text made
              40-100% longer, with accents. Use it when there are no translations yet.
  --init      JavaScript run before each page loads, with {lang} replaced:
              "localStorage.setItem('locale','{lang}')"
  --cookie    Cookie set before each page loads, with {lang} replaced: "NEXT_LOCALE={lang}".
              Repeat it for more cookies (a login cookie, say).
  --header    HTTP header sent with every request, with {lang} replaced: "Authorization: Bearer x".
              Repeat it for more headers.
  --locale    Also set the browser's own language to each code (navigator.language and
              Accept-Language), for sites that pick the language from the browser.
  --after     JavaScript run after each page loads and before the check, with {lang} replaced.
              Use it to open what the first view hides: "document.querySelector('.menu').click()"
  --wait      Milliseconds to wait after load. Default: 800
  --out       Folder for the board and pictures. Default: .long-text
  --chrome    Path to Chrome, if it is not found on its own (or set CHROME).
`;

// ---------- arguments ----------
const args = { url: [], langs: ["en"], devices: ["phone", "tablet", "desktop"], stretch: false, init: "", after: "", cookie: [], header: [], locale: false, wait: 800, out: ".long-text", chrome: process.env.CHROME || "" };
{
  const a = process.argv.slice(2);
  for (let i = 0; i < a.length; i++) {
    const k = a[i];
    const v = () => { const x = a[++i]; if (x === undefined) fail(`${k} needs a value`); return x; };
    if (k === "--help" || k === "-h") { process.stdout.write(HELP); process.exit(0); }
    else if (k === "--url") args.url.push(v());
    else if (k === "--langs") args.langs = v().split(",").map((s) => s.trim()).filter(Boolean);
    else if (k === "--devices") args.devices = v().split(",").map((s) => s.trim()).filter(Boolean);
    else if (k === "--stretch") args.stretch = true;
    else if (k === "--init") args.init = v();
    else if (k === "--cookie") args.cookie.push(v());
    else if (k === "--header") args.header.push(v());
    else if (k === "--locale") args.locale = true;
    else if (k === "--after") args.after = v();
    else if (k === "--wait") args.wait = Number(v()) || 0;
    else if (k === "--out") args.out = v();
    else if (k === "--chrome") args.chrome = v();
    else if (!k.startsWith("--")) args.url.push(k);
    else fail(`Unknown option ${k}\n\n${HELP}`);
  }
  if (!args.url.length) fail(HELP);
  if (args.langs.length > 1 && !args.init && !args.cookie.length && !args.locale && args.url.some((u) => !u.includes("{lang}")))
    console.warn("Note: a --url has no {lang} and there is no --init or --cookie, so every language loads the same page.");
}

function fail(msg) { console.error(msg); process.exit(1); }

const DEVICES = {
  small: { w: 320, h: 640, dpr: 2, mobile: true },
  phone: { w: 360, h: 800, dpr: 2, mobile: true },
  tablet: { w: 768, h: 1024, dpr: 2, mobile: true },
  desktop: { w: 1440, h: 900, dpr: 1, mobile: false },
};
const devices = args.devices.map((d) => {
  if (DEVICES[d]) return { name: d, ...DEVICES[d] };
  const m = d.match(/^(\d+)x(\d+)$/);
  if (!m) fail(`Unknown device ${d}`);
  const w = +m[1];
  return { name: d, w, h: +m[2], dpr: w < 1024 ? 2 : 1, mobile: w < 1024 };
});

const CJK = new Set(["ja", "zh", "ko", "th", "lo", "km", "my"]); // these mix fonts by design
const base = args.langs[0];
const RTL = new Set(["ar", "he", "fa", "ur", "ps", "yi", "dv", "ku"]);
const LABEL = {
  "page-scroll": "Page scrolls sideways",
  cut: "Cut off",
  covered: "Under another element",
  spill: "Sticks out of its box",
  font: "Letters in another font",
  dir: "Not right to left",
  lang: "Wrong or missing lang",
  behind: "Behind a layer",
  wraps: "Control wraps",
  squeezed: "Squeezed into lines",
  "broken-word": "Word split",
  clamped: "Shortened on purpose?",
  same: "Same as the source",
};
const PROBLEM = new Set(["page-scroll", "cut", "covered", "spill", "font", "dir", "lang"]);

// ---------- chrome ----------
function findChrome() {
  if (args.chrome) return args.chrome;
  const home = process.env.HOME || process.env.USERPROFILE || "";
  const local = process.env.LOCALAPPDATA || "";
  const list = [
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Chromium.app/Contents/MacOS/Chromium",
    "/Applications/Google Chrome Canary.app/Contents/MacOS/Google Chrome Canary",
    "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    local && join(local, "Google", "Chrome", "Application", "chrome.exe"),
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
  ].filter(Boolean);
  for (const p of list) if (existsSync(p)) return p;
  for (const n of ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser", "chrome", "microsoft-edge"]) {
    const r = spawnSync(process.platform === "win32" ? "where" : "which", [n], { encoding: "utf8" });
    if (r.status === 0 && r.stdout.trim()) return r.stdout.trim().split(/\r?\n/)[0];
  }
  // a Chromium that Playwright or Puppeteer downloaded
  const caches = [join(home, ".cache", "ms-playwright"), join(home, "Library", "Caches", "ms-playwright"), local && join(local, "ms-playwright"), join(home, ".cache", "puppeteer", "chrome")].filter(Boolean);
  const inner = ["chrome-linux/chrome", "chrome-linux64/chrome", "chrome-mac/Chromium.app/Contents/MacOS/Chromium", "chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing", "chrome-mac-x64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing", "chrome-win/chrome.exe", "chrome-win64/chrome.exe"];
  for (const c of caches) {
    if (!existsSync(c)) continue;
    for (const v of readdirSync(c).sort().reverse()) for (const i of inner) { const f = join(c, v, i); if (existsSync(f)) return f; }
  }
  fail("Chrome was not found. Pass --chrome <path> or set CHROME.");
}

async function launch() {
  const dir = mkdtempSync(join(tmpdir(), "long-text-"));
  const proc = spawn(findChrome(), [
    "--headless=new", "--remote-debugging-port=0", `--user-data-dir=${dir}`,
    "--no-first-run", "--no-default-browser-check", "--hide-scrollbars", "--mute-audio",
    "--disable-extensions", "--font-render-hinting=none",
    ...(process.getuid?.() === 0 ? ["--no-sandbox"] : []), // root in Docker or CI
    "about:blank",
  ], { stdio: ["ignore", "ignore", "pipe"] });
  let errText = "";
  proc.stderr.on("data", (b) => { errText = (errText + b).slice(-2000); });
  const portFile = join(dir, "DevToolsActivePort");
  for (let i = 0; i < 200; i++) {
    if (existsSync(portFile)) {
      const [port, path] = readFileSync(portFile, "utf8").split("\n");
      if (port && path) return { ws: `ws://127.0.0.1:${port}${path}`, close: () => { proc.kill(); setTimeout(() => rmSync(dir, { recursive: true, force: true }), 300); } };
    }
    await sleep(50);
  }
  proc.kill();
  fail(`Chrome did not start.${errText ? "\n" + errText.trim() : ""}`);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

class CDP {
  constructor(url) {
    this.ws = new WebSocket(url);
    this.id = 0;
    this.pending = new Map();
    this.listeners = new Set();
    this.ready = new Promise((res, rej) => { this.ws.onopen = res; this.ws.onerror = rej; });
    // if Chrome goes away, nothing waits for it forever
    this.ws.onclose = () => { for (const p of this.pending.values()) p.rej(new Error("Chrome closed the connection")); this.pending.clear(); };
    this.ws.onmessage = (e) => {
      const m = JSON.parse(typeof e.data === "string" ? e.data : Buffer.from(e.data).toString());
      if (m.id && this.pending.has(m.id)) {
        const p = this.pending.get(m.id);
        this.pending.delete(m.id);
        m.error ? p.rej(new Error(m.error.message)) : p.res(m.result);
      } else for (const l of this.listeners) l(m);
    };
  }
  send(method, params = {}, sessionId, ms = 60000) {
    const id = ++this.id;
    return new Promise((res, rej) => {
      const t = setTimeout(() => { this.pending.delete(id); rej(new Error(`${method} took longer than ${ms / 1000}s`)); }, ms);
      this.pending.set(id, { res: (v) => { clearTimeout(t); res(v); }, rej: (e) => { clearTimeout(t); rej(e); } });
      try { this.ws.send(JSON.stringify({ id, method, params, sessionId })); } catch (e) { clearTimeout(t); this.pending.delete(id); rej(e); }
    });
  }
  once(method, sessionId, ms = 30000) {
    return new Promise((res, rej) => {
      const l = (m) => { if (m.method === method && m.sessionId === sessionId) { clearTimeout(t); this.listeners.delete(l); res(m.params); } };
      const t = setTimeout(() => { this.listeners.delete(l); rej(new Error(`timed out waiting for ${method}`)); }, ms);
      this.listeners.add(l);
    });
  }
}

// ---------- in the page ----------
// Runs inside the page. Returns what breaks, in document coordinates.
async function detect(o) {
  const W = document.documentElement.clientWidth, H = innerHeight;
  const out = [], seen = new Set(), texts = new Set();
  const frame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  document.documentElement.style.scrollBehavior = "auto";
  scrollTo(0, 0);
  await frame();

  const clean = (s) => (s || "").replace(/\s+/g, " ").trim();
  const path = (el) => {
    const parts = [];
    for (let e = el, i = 0; e && e.nodeType === 1 && e !== document.body && e !== document.documentElement && i < 4; i++, e = e.parentElement) {
      let p = e.localName;
      if (e.id && !/\d{3,}/.test(e.id)) { parts.unshift(p + "#" + CSS.escape(e.id)); break; }
      const cls = [...e.classList].filter((c) => !/^(cc_|css-|sc-|jsx-|svelte-|astro-)|\d{4,}/.test(c)).slice(0, 2);
      if (cls.length) p += "." + cls.map((c) => CSS.escape(c)).join(".");
      parts.unshift(p);
    }
    return parts.join(" > ") || el.localName;
  };
  const docRect = (r) => r && ({ x: Math.round(r.left + scrollX), y: Math.round(r.top + scrollY), w: Math.round(r.width), h: Math.round(r.height) });
  const add = (kind, el, rect, text, detail) => {
    const where = el ? path(el) : "page";
    const key = kind + "|" + where;
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ kind, where, text: clean(text).slice(0, 120), detail, rect: docRect(rect) });
  };
  const alpha = (c) => {
    if (!c || c === "transparent") return 0;
    let m = c.match(/rgba?\(([^)]+)\)/);
    if (m) { const p = m[1].split(/[\s,/]+/).filter(Boolean); return p.length > 3 ? parseFloat(p[3]) * (p[3].endsWith("%") ? 0.01 : 1) : 1; }
    m = c.match(/\/\s*([\d.]+)(%?)\s*\)/);
    return m ? parseFloat(m[1]) * (m[2] ? 0.01 : 1) : 1;
  };
  const styleCache = new Map();
  const st = (e) => { let s = styleCache.get(e); if (!s) styleCache.set(e, (s = getComputedStyle(e))); return s; };
  const paints = (e) => {
    const cs = st(e);
    if (cs.backgroundImage !== "none" || alpha(cs.backgroundColor) > 0.05 || cs.boxShadow !== "none") return true;
    return ["Top", "Right", "Bottom", "Left"].some((s) => parseFloat(cs["border" + s + "Width"]) > 0 && alpha(cs["border" + s + "Color"]) > 0.05);
  };
  const fixedish = (e) => { for (let a = e; a && a.nodeType === 1; a = a.parentElement) { const p = st(a).position; if (p === "fixed" || p === "sticky") return true; } return false; };
  const srOnly = (e) => {
    for (let a = e, i = 0; a && i < 4; a = a.parentElement, i++) {
      const cs = st(a), r = a.getBoundingClientRect();
      if ((cs.clip && cs.clip !== "auto") || /inset\(50%\)|inset\(100%\)/.test(cs.clipPath)) return true;
      if (r.width <= 1 && r.height <= 1 && cs.overflow !== "visible") return true;
    }
    return false;
  };
  const visible = (e) => e.checkVisibility ? e.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) : true;
  const realRects = (r) => [...r.getClientRects()].filter((x) => x.width > 0.5 && x.height > 0.5);
  const lineCount = (rs) => { const tops = []; for (const r of rs) if (!tops.some((t) => Math.abs(t - r.top) < r.height * 0.5)) tops.push(r.top); return tops.length; };
  const clippers = (el) => {
    const res = [];
    for (let a = el; a && a !== document.documentElement; a = a.parentElement) {
      const cs = st(a);
      const x = /hidden|clip/.test(cs.overflowX), y = /hidden|clip/.test(cs.overflowY);
      if (x || y) {
        const b = a.getBoundingClientRect(), l = b.left + a.clientLeft, t = b.top + a.clientTop;
        res.push({ a, x, y, l, t, r: l + a.clientWidth, b: t + a.clientHeight, cs });
      }
      if (/auto|scroll/.test(cs.overflowX) && a !== document.body) break; // inside a scroller: not ours to judge
    }
    return res;
  };

  // page-level
  const lang = (document.documentElement.lang || "").toLowerCase();
  if (o.lang && !o.pseudo) {
    if (!lang) add("lang", null, null, "", `<html> has no lang. Set lang="${o.lang}" so hyphens and letter case follow ${o.lang}.`);
    else if (lang.split("-")[0] !== o.lang.toLowerCase().split(/[-_]/)[0]) add("lang", null, null, "", `<html lang="${lang}"> on the ${o.lang} page. Hyphens and letter case follow the wrong language.`);
    if (o.rtl && st(document.body).direction !== "rtl") add("dir", null, null, "", `The page runs left to right. Set dir="rtl" on <html> for ${o.lang}.`);
  }

  // text pieces
  const skip = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE", "TEXTAREA", "OPTION", "TITLE"]);
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => n.data.trim() && n.parentElement && !skip.has(n.parentElement.tagName) && !n.parentElement.closest("svg,[data-long-text]") ? 1 : 3,
  });
  const leaves = [];
  for (let n; (n = walker.nextNode()) && leaves.length < 5000;) {
    const el = n.parentElement;
    if (!visible(el) || srOnly(el)) continue;
    const range = document.createRange();
    range.selectNodeContents(n);
    const rects = realRects(range);
    if (!rects.length) continue;
    const box = range.getBoundingClientRect();
    if (box.right + scrollX < 0 || box.bottom + scrollY < 0) continue; // parked off screen on purpose
    leaves.push({ n, el, range, rects, box, text: clean(n.data) });
    const t = clean(el.innerText || n.data);
    const code = el.closest("code,pre,kbd,samp") || /mono/i.test(st(el).fontFamily);
    if (!code && t.length >= 3 && t.length <= 160 && /\p{L}/u.test(t)) texts.add(t);
  }

  for (const L of leaves) {
    const { el, box, rects, text } = L;
    // cut by an ancestor that hides overflow
    let cut = false;
    for (const c of clippers(el)) {
      const inside = box.right > c.l && box.left < c.r && box.bottom > c.t && box.top < c.b;
      if (!inside) {
        // a box squashed to nothing hides its text by mistake; a wide one (carousel, menu) on purpose
        if (c.r - c.l < 8 || c.b - c.t < 4) add("cut", el, box, text, `${c.a === el ? "its box" : path(c.a)} is squashed to ${Math.round(c.r - c.l)}×${Math.round(c.b - c.t)}px`);
        cut = true;
        break;
      }
      const over = (c.x && (box.right > c.r + 1 || box.left < c.l - 1)) || (c.y && (box.bottom > c.b + 2 || box.top < c.t - 2));
      if (over) {
        cut = true;
        const ell = c.cs.textOverflow === "ellipsis" && c.x;
        const clamp = c.cs.webkitLineClamp && c.cs.webkitLineClamp !== "none";
        const onPurpose = (ell || clamp) && text.length > 40;
        const why = clamp ? `cut after ${c.cs.webkitLineClamp} lines` : ell ? "ends in …" : c.a === el ? "longer than its box, the rest is hidden" : c.a === document.body ? "hidden past the edge of the page" : `hidden by ${path(c.a)}`;
        add(onPurpose ? "clamped" : "cut", el, box, text, why);
        break;
      }
    }
    // sticks out of the nearest painted box
    if (!cut) {
      for (let a = el, i = 0; a && a !== document.body && i < 6; a = a.parentElement, i++) {
        if (!paints(a)) continue;
        const b = a.getBoundingClientRect();
        const lh = box.height / Math.max(1, lineCount(rects));
        if (box.right > b.right + 2 || box.left < b.left - 2 || box.bottom > b.bottom + Math.max(3, lh * 0.35) || box.top < b.top - Math.max(3, lh * 0.35))
          add("spill", el, box, text, `outside ${a === el ? "its own box" : path(a)}`);
        break;
      }
    }
    // wrapping
    const lines = lineCount(rects);
    let broken = false;
    if (!o.cjk && lines >= 2 && L.n.data.length < 400 && st(el).hyphens !== "auto") {
      const re = /[^\s\u00ad\-–—/]{3,}/g;
      for (let m; (m = re.exec(L.n.data));) {
        const r = document.createRange();
        r.setStart(L.n, m.index); r.setEnd(L.n, m.index + m[0].length);
        if (lineCount(realRects(r)) > 1) { add("broken-word", el, box, text, `"${m[0]}" breaks in the middle`); broken = true; break; }
      }
    }
    if (!broken && lines >= 2 && text.length <= 40) {
      const ctl = el.closest("button,[role=button],[role=tab],[role=menuitem],summary,th,label,select");
      const link = !ctl && el.closest("a");
      const control = ctl || (link && paints(link) ? link : null);
      if (control) add("wraps", control, box, text, `${lines} lines`);
      else if (lines >= 3) add("squeezed", el, box, text, `${lines} lines for ${text.length} letters`);
    }
  }

  // inputs and buttons that hold their text in an attribute
  const ctx = document.createElement("canvas").getContext("2d");
  for (const inp of document.querySelectorAll("input, select")) {
    if (!visible(inp) || srOnly(inp)) continue;
    const cs = st(inp);
    let t = "", room = inp.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    if (inp.tagName === "SELECT") { t = inp.selectedOptions[0]?.text || ""; room -= 18; }
    else if (/^(submit|button|reset)$/.test(inp.type)) t = inp.value;
    else if (!inp.value && inp.placeholder) t = inp.placeholder;
    if (!t) continue;
    ctx.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    const w = ctx.measureText(t).width + (parseFloat(cs.letterSpacing) || 0) * t.length;
    if (w > room + 1) add("cut", inp, inp.getBoundingClientRect(), t, inp.tagName === "SELECT" ? "choice does not fit" : inp.placeholder === t ? "placeholder does not fit" : "label does not fit");
  }

  // sideways scroll and who starts it
  if (document.documentElement.scrollWidth > W + 1) {
    let found = 0;
    for (const e of document.body.querySelectorAll("*")) {
      if (found >= 4) break;
      const r = e.getBoundingClientRect();
      if (r.width === 0 || r.right <= W + 1 || !visible(e) || fixedish(e)) continue;
      const p = e.parentElement;
      if (p && p !== document.body && p.getBoundingClientRect().right > W + 1) continue;
      let scroller = false;
      for (let a = p; a && a !== document.body; a = a.parentElement) if (!/visible/.test(st(a).overflowX)) { scroller = true; break; }
      if (scroller) continue;
      add("page-scroll", e, r, e.innerText || "", `${Math.round(r.right - W)}px wider than the screen`);
      found++;
    }
    if (!found) add("page-scroll", null, null, "", `The page is ${document.documentElement.scrollWidth - W}px wider than the screen`);
  }

  // text under another element
  const paintsAt = (e, x, y) => {
    if (/^(IMG|VIDEO|CANVAS|SVG|IFRAME|INPUT|TEXTAREA|SELECT|BUTTON|PICTURE)$/i.test(e.tagName)) return true;
    if (paints(e)) return true;
    for (const p of ["::before", "::after"]) { const cs = getComputedStyle(e, p); if (cs.content !== "none" && (alpha(cs.backgroundColor) > 0.05 || cs.backgroundImage !== "none")) return true; }
    for (const c of e.childNodes) if (c.nodeType === 3 && c.data.trim()) { const r = document.createRange(); r.selectNodeContents(c); if (realRects(r).some((q) => x >= q.left && x <= q.right && y >= q.top && y <= q.bottom)) return true; }
    return false;
  };
  const order = leaves.map((l, i) => [l.box.top + scrollY, i]).sort((a, b) => a[0] - b[0]);
  for (const [docY, i] of order) {
    const L = leaves[i];
    if (docY < scrollY + 40 || docY > scrollY + H - 40) { scrollTo(0, Math.max(0, docY - 80)); await frame(); }
    const rs = realRects(L.range).slice(0, 3);
    const clips = clippers(L.el); // the part an ancestor hides is already "cut", not "under"
    let hitOnce = false;
    for (const r of rs) {
      const y = r.top + r.height / 2;
      const pad = Math.min(6, r.width * 0.1);
      const xs = r.width < 24 ? [r.left + r.width / 2] : [r.left + pad, r.left + r.width / 2, r.right - pad];
      for (const x of xs) {
        if (y < 0 || y > H || x < 0 || x > W) continue;
        if (clips.some((c) => (c.x && (x < c.l || x > c.r)) || (c.y && (y < c.t || y > c.b)))) continue;
        const hit = document.elementFromPoint(x, y);
        if (!hit || hit === L.el || L.el.contains(hit) || hit.contains(L.el) || fixedish(hit) || hit.closest("[data-long-text]")) continue;
        if (!paintsAt(hit, x, y)) continue;
        // a small control on the text is a mistake; a big layer over it is often a design (wipe, stack, modal)
        const hr = hit.getBoundingClientRect(), tb = L.range.getBoundingClientRect();
        const control = hit.closest("button,a,input,select,textarea,label,[role=button]");
        const big = hr.width * hr.height > 6 * Math.max(1, tb.width * tb.height);
        if (!control && big) add("behind", L.el, tb, L.text, `behind ${path(hit)}, a layer on top`);
        else add("covered", L.el, tb, L.text, `under ${path(hit)}`);
        hitOnce = true;
        break;
      }
      if (hitOnce) break;
    }
  }
  scrollTo(0, 0);
  await frame();

  // mark text with letters beyond ASCII, so the fonts used can be read
  let marks = 0;
  for (const L of leaves) {
    if (marks >= 60) break;
    if (!/[^\x00-\x7F]/.test(L.n.data) || /\p{Extended_Pictographic}/u.test(L.n.data) || L.el.hasAttribute("data-long-text-font")) continue;
    if ([...L.el.children].some((c) => c.textContent.trim())) continue; // only text with one font of its own
    L.el.setAttribute("data-long-text-font", String(marks++));
  }
  // rects again, at scroll 0, for the pictures
  return { issues: out, texts: [...texts], width: W, height: document.documentElement.scrollHeight, docWidth: document.documentElement.scrollWidth, lang, title: document.title };
}

function stretch() {
  const map = { a: "á", c: "ç", e: "é", g: "ğ", i: "ï", n: "ñ", o: "ö", s: "ş", u: "ü", y: "ý", A: "Å", C: "Ç", E: "É", G: "Ğ", I: "İ", O: "Ö", S: "Ş", U: "Ü" };
  const accent = (s) => s.replace(/[aceginosuyACEGIOSU]/g, (c) => map[c]);
  const grow = (s) => {
    const t = s.trim();
    if (!t || !/\p{L}/u.test(t)) return s;
    const f = t.length <= 10 ? 2 : t.length <= 20 ? 1.6 : 1.4;
    const words = t.split(/\s+/);
    let extra = "";
    for (let i = 0; (t.length + extra.length) < t.length * f; i++) extra += " " + words[i % words.length];
    const lead = s.match(/^\s*/)[0], tail = s.match(/\s*$/)[0];
    return lead + accent(t + extra) + tail;
  };
  const skip = /^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE|CODE|PRE|KBD)$/;
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const nodes = [];
  for (let n; (n = w.nextNode());) if (n.parentElement && !skip.test(n.parentElement.tagName) && !n.parentElement.closest("svg,code,pre,kbd,samp")) nodes.push(n);
  for (const n of nodes) n.data = grow(n.data);
  for (const e of document.querySelectorAll("input[placeholder],textarea[placeholder]")) e.placeholder = grow(e.placeholder);
  for (const e of document.querySelectorAll("input[type=submit],input[type=button]")) e.value = grow(e.value);
}

function overlay(issues) {
  const box = document.createElement("div");
  box.setAttribute("data-long-text", "");
  box.style.cssText = "position:absolute;left:0;top:0;width:0;height:0;z-index:2147483647;pointer-events:none";
  issues.forEach((it, i) => {
    if (!it.rect) return;
    const d = document.createElement("div");
    d.dataset.i = i;
    const red = it.problem ? "#e5484d" : "#f5a524";
    d.style.cssText = `position:absolute;left:${it.rect.x - 3}px;top:${it.rect.y - 3}px;width:${it.rect.w + 6}px;height:${it.rect.h + 6}px;outline:2px solid ${red};border-radius:3px;box-shadow:0 0 0 4px ${red}33`;
    const n = document.createElement("span");
    n.textContent = String(i + 1);
    n.style.cssText = `position:absolute;left:-2px;top:-20px;font:600 11px/16px system-ui,sans-serif;color:#fff;background:${red};padding:0 5px;border-radius:3px`;
    d.append(n);
    box.append(d);
  });
  document.documentElement.append(box);
}

// ---------- run ----------
const outDir = resolve(args.out);
const shotDir = join(outDir, "shots");
// only ever clear a folder this script made
if (existsSync(outDir) && readdirSync(outDir).length && !existsSync(join(outDir, "report.json")))
  fail(`${outDir} already holds other files. Pick an empty or new folder with --out.`);
rmSync(outDir, { recursive: true, force: true });
mkdirSync(shotDir, { recursive: true });
writeFileSync(join(outDir, ".gitignore"), "*\n");

const toUrl = (u, lang) => {
  const s = u.replaceAll("{lang}", lang);
  if (/^[a-z][a-z0-9+.-]*:/i.test(s) && !/^[a-z]:[\\/]/i.test(s)) return s;
  const at = s.search(/[?#]/), file = at < 0 ? s : s.slice(0, at), rest = at < 0 ? "" : s.slice(at);
  return pathToFileURL(resolve(file)).href + rest;
};
const pageName = (u) => {
  try {
    const p = new URL(toUrl(u, "x")).pathname.replace(/\/x(\/|$)/, "/").replace(/index\.html?$/, "").replace(/\/$/, "");
    return p.split("/").filter(Boolean).pop()?.replace(/\.html?$/, "") || "home";
  } catch { return "page"; }
};
const names = new Map();
for (const u of args.url) { let n = pageName(u), k = n, i = 2; while ([...names.values()].includes(k)) k = `${n}-${i++}`; names.set(u, k); }

const langs = args.langs.map((code) => ({ code, url: code, pseudo: false }));
if (args.stretch) langs.push({ code: "long", url: args.langs[0], pseudo: true });

const browser = await launch();
const cdp = new CDP(browser.ws);
await cdp.ready;
const { targetId } = await cdp.send("Target.createTarget", { url: "about:blank" });
const { sessionId: S } = await cdp.send("Target.attachToTarget", { targetId, flatten: true });
const send = (m, p) => cdp.send(m, p, S);
await send("Page.enable");
await send("DOM.enable");
await send("CSS.enable");
await send("Network.enable");
await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });

const evaluate = async (expr) => {
  const r = await send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
};

const runs = [];
let shotCount = 0;
const MAX_CROPS = 80;

for (const u of args.url) {
  for (const L of langs) {
    for (const d of devices) {
      const url = toUrl(u, L.url);
      const id = `${names.get(u)}-${L.code}-${d.name}`;
      process.stdout.write(`${id} … `);
      const run = { id, page: names.get(u), url, lang: L.code, device: d.name, size: `${d.w}×${d.h}`, issues: [], texts: [] };
      runs.push(run);
      let initId = null, timer;
      try {
        await Promise.race([new Promise((_, rej) => { timer = setTimeout(() => rej(new Error("gave up after 120s")), 120000); }), (async () => {
        // start from a blank page, so a route that only changes after # still loads afresh
        const blank = cdp.once("Page.loadEventFired", S, 5000).catch(() => {});
        await send("Page.navigate", { url: "about:blank" });
        await blank;
        await send("Emulation.setDeviceMetricsOverride", { width: d.w, height: d.h, deviceScaleFactor: d.dpr, mobile: d.mobile });
        await send("Emulation.setTouchEmulationEnabled", d.mobile ? { enabled: true, maxTouchPoints: 5 } : { enabled: false });
        if (args.init) initId = (await send("Page.addScriptToEvaluateOnNewDocument", { source: args.init.replaceAll("{lang}", L.url) })).identifier;
        if (/^https?:/.test(url)) for (const c of args.cookie) {
          const [name, ...rest] = c.replaceAll("{lang}", L.url).split("=");
          await send("Network.setCookie", { name: name.trim(), value: rest.join("=").trim(), url });
        }
        const headers = Object.fromEntries(args.header.map((h) => { const i = h.indexOf(":"); return [h.slice(0, i).trim(), h.slice(i + 1).trim().replaceAll("{lang}", L.url)]; }));
        if (args.locale && !L.pseudo) headers["Accept-Language"] = L.url;
        await send("Network.setExtraHTTPHeaders", { headers });
        if (args.locale) await send("Emulation.setLocaleOverride", L.pseudo ? {} : { locale: L.url }).catch(() => {});
        const loaded = cdp.once("Page.loadEventFired", S, 20000).catch(() => console.warn("(load event never came, checking anyway) "));
        const nav = await send("Page.navigate", { url });
        if (nav.errorText) throw new Error(`${nav.errorText} at ${url}`);
        await loaded;
        await evaluate(`Promise.race([document.fonts.ready, new Promise(r => setTimeout(r, 3000))]).then(() => new Promise(r => setTimeout(r, ${args.wait})))`); // fonts.ready waits for load, which may never come
        if (args.after) { await evaluate(args.after.replaceAll("{lang}", L.url)); await sleep(400); }
        // scroll through once, so text that fades in on scroll is there to check
        await evaluate(`(async () => { const H = innerHeight * .7; for (let y = 0, i = 0; y < document.documentElement.scrollHeight && i < 40; y += H, i++) { scrollTo(0, y); await new Promise(r => setTimeout(r, 90)); } scrollTo(0, 0); await new Promise(r => setTimeout(r, 250)); })()`);
        if (L.pseudo) { await evaluate(`(${stretch})()`); await evaluate(`Promise.race([document.fonts.ready, new Promise(r => setTimeout(r, 3000))]).then(() => new Promise(r => setTimeout(r, 150)))`); }
        const res = await evaluate(`(${detect})(${JSON.stringify({ lang: L.code, pseudo: L.pseudo, rtl: RTL.has(L.code.split(/[-_]/)[0]), cjk: CJK.has(L.code.split(/[-_]/)[0]) })})`);
        run.issues = res.issues;
        run.texts = res.texts;
        run.title = res.title;

        // fonts that fill in for missing letters
        const { root } = await send("DOM.getDocument", { depth: 0 });
        const { nodeIds } = CJK.has(L.code.split(/[-_]/)[0]) ? { nodeIds: [] } : await send("DOM.querySelectorAll", { nodeId: root.nodeId, selector: "[data-long-text-font]" });
        const fontSeen = new Map();
        for (const nodeId of nodeIds) {
          const { fonts } = await send("CSS.getPlatformFontsForNode", { nodeId }).catch(() => ({ fonts: [] }));
          if (!fonts || fonts.length < 2) continue;
          const { outerHTML } = await send("DOM.getOuterHTML", { nodeId }).catch(() => ({ outerHTML: "" }));
          const text = outerHTML.replace(/<[^>]+>/g, " ").replace(/&[a-z#0-9]+;/gi, " ").replace(/\s+/g, " ").trim();
          const oddAll = text.match(/[^\x00-\x7F]/g) || [];
          const main = [...fonts].sort((a, b) => b.glyphCount - a.glyphCount)[0];
          // a fallback that draws only the special letters means the main font lacks them
          const others = fonts.filter((f) => f !== main && f.glyphCount > 0 && f.glyphCount <= oddAll.length && !/emoji/i.test(f.familyName));
          if (!others.length) continue;
          const key = main.familyName + ">" + others.map((f) => f.familyName).join(",");
          const known = fontSeen.get(key);
          if (known && [...new Set(oddAll)].every((c) => known.letters.has(c) || known.checked.has(c))) continue;
          const { model } = await send("DOM.getBoxModel", { nodeId }).catch(() => ({}));
          // which letters exactly: draw each alone in the same font and ask again
          const chars = [...new Set(oddAll)].slice(0, 24);
          await evaluate(`(() => {
            const src = document.querySelectorAll("[data-long-text-font]")[${nodeIds.indexOf(nodeId)}];
            const cs = getComputedStyle(src);
            const box = document.createElement("div");
            box.setAttribute("data-long-text", "");
            box.style.cssText = "position:absolute;left:-9999px;top:0;white-space:pre;pointer-events:none";
            box.style.font = cs.font;
            box.style.fontFamily = cs.fontFamily;
            for (const ch of ${JSON.stringify(chars)}) { const s = document.createElement("span"); s.setAttribute("data-long-text-char", ""); s.textContent = ch; box.append(s); }
            document.documentElement.append(box);
            void box.offsetWidth;
            return new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
          })()`);
          const { nodeIds: charIds } = await send("DOM.querySelectorAll", { nodeId: root.nodeId, selector: "[data-long-text-char]" });
          const lacking = [];
          for (const [ci, cid] of charIds.entries()) {
            const { fonts: f } = await send("CSS.getPlatformFontsForNode", { nodeId: cid }).catch(() => ({ fonts: [] }));
            if (f?.length && !f.some((x) => x.familyName === main.familyName)) lacking.push(chars[ci]);
          }
          await evaluate(`document.querySelectorAll("[data-long-text-char]").forEach(s => s.parentElement.remove())`).catch(() => {});
          if (known) { chars.forEach((c) => known.checked.add(c)); lacking.forEach((c) => known.letters.add(c)); known.issue.detail = known.say(); continue; }
          if (!lacking.length) continue;
          const tag = (outerHTML.match(/^<([a-z0-9-]+)([^>]*)>/i) || [])[0] || "";
          const cls = (tag.match(/class="([^"]*)"/) || [])[1] || "";
          const where = `${(tag.match(/^<([a-z0-9-]+)/i) || [])[1] || "?"}${cls ? "." + cls.trim().split(/\s+/).slice(0, 2).join(".") : ""}`;
          const q = model?.border;
          const rect = q ? { x: Math.round(q[0]), y: Math.round(q[1]), w: Math.round(q[2] - q[0]), h: Math.round(q[5] - q[1]) } : null;
          // the page is scrolled to the top here, so box model coordinates are document coordinates
          const entry = { letters: new Set(lacking), checked: new Set(chars), say: () => `${others.map((f) => f.familyName).join(", ")} draws some letters (${[...entry.letters].join(" ")}) because ${main.familyName} lacks them` };
          entry.issue = { kind: "font", where, text: text.slice(0, 120), detail: entry.say(), rect };
          fontSeen.set(key, entry);
          run.issues.push(entry.issue);
        }

        // the made-up language adds letters (ş, ğ, İ) the real ones may never use
        for (const it of run.issues) it.problem = PROBLEM.has(it.kind) && !(L.pseudo && it.kind === "font");
        run.issues.sort((a, b) => b.problem - a.problem);

        // pictures: one per issue, then the whole page
        await evaluate(`(${overlay})(${JSON.stringify(run.issues)})`);
        await sleep(60);
        const m = await send("Page.getLayoutMetrics");
        const cw = Math.ceil(m.cssContentSize.width), ch = Math.ceil(m.cssContentSize.height);
        for (const [i, it] of run.issues.entries()) {
          if (!it.rect || shotCount >= MAX_CROPS) continue;
          const padX = 48, padY = 40;
          let w = Math.min(cw, Math.max(it.rect.w + padX * 2, Math.min(d.w, 420)));
          let x = Math.max(0, Math.min(cw - w, it.rect.x + it.rect.w / 2 - w / 2));
          const h = Math.min(ch, Math.min(it.rect.h + padY * 2, 520));
          const y = Math.max(0, Math.min(ch - h, it.rect.y - padY));
          const file = `${id}-${i + 1}.jpg`;
          await evaluate(`document.querySelectorAll("[data-long-text] > div").forEach(d => d.style.display = d.dataset.i === "${i}" ? "" : "none")`);
          const shot = await send("Page.captureScreenshot", { format: "jpeg", quality: 82, captureBeyondViewport: true, clip: { x, y, width: w, height: h, scale: 1 } });
          writeFileSync(join(shotDir, file), Buffer.from(shot.data, "base64"));
          it.shot = `shots/${file}`;
          shotCount++;
        }
        await evaluate(`document.querySelectorAll("[data-long-text] > div").forEach(d => d.style.display = "")`);
        const fullH = Math.min(ch, 9000);
        const full = await send("Page.captureScreenshot", { format: "jpeg", quality: 70, captureBeyondViewport: true, clip: { x: 0, y: 0, width: Math.min(cw, d.w), height: fullH, scale: d.dpr > 1 ? 0.75 : 1 } });
        writeFileSync(join(shotDir, `${id}.jpg`), Buffer.from(full.data, "base64"));
        run.full = `shots/${id}.jpg`;
        for (const it of run.issues) if (!it.rect && it.kind !== "same") it.shot = run.full;
        run.cutAt = ch > fullH ? fullH : null;
        const p = run.issues.filter((x) => x.problem).length;
        console.log(p ? `${p} problem${p > 1 ? "s" : ""}` : "ok");
        })()]);
      } catch (e) {
        run.error = String(e.message || e);
        console.log(`failed: ${run.error}`);
      } finally {
        clearTimeout(timer);
        if (initId) await send("Page.removeScriptToEvaluateOnNewDocument", { identifier: initId }).catch(() => {});
      }
    }
  }
}
await cdp.send("Target.closeTarget", { targetId }).catch(() => {});
browser.close();

// ---------- same text as the source language ----------
for (const page of new Set(runs.map((r) => r.page))) {
  const wide = (code) => runs.filter((r) => r.page === page && r.lang === code && !r.error).sort((a, b) => devices.findIndex((d) => d.name === b.device) - devices.findIndex((d) => d.name === a.device))[0];
  const src = wide(base);
  if (!src) continue;
  const srcSet = new Set(src.texts);
  for (const code of args.langs.slice(1)) {
    const r = wide(code);
    if (!r) continue;
    const same = r.texts.filter((t) => srcSet.has(t) && t.split(/\s+/).length >= 2 && /\p{Ll}/u.test(t) && !/^[\d\s.,:/+\-–€$£%()]+$/.test(t));
    if (same.length) r.issues.push({ kind: "same", where: "page", text: same.slice(0, 12).join(" · "), detail: `${same.length} line${same.length > 1 ? "s" : ""} read the same as ${base}. Maybe not translated.`, problem: false, rect: null, list: same.slice(0, 40) });
  }
}

// ---------- group and write ----------
const groups = new Map();
for (const r of runs) for (const it of r.issues) {
  const key = `${r.page}|${it.kind}|${it.where}`;
  if (!groups.has(key)) groups.set(key, { page: r.page, kind: it.kind, label: LABEL[it.kind] || it.kind, where: it.where, problem: it.problem, seen: [] });
  if (r.lang === base) groups.get(key).inSource = true;
  groups.get(key).seen.push({ lang: r.lang, device: r.device, text: it.text, detail: it.detail, shot: it.shot || null, list: it.list });
}
const list = [...groups.values()].sort((a, b) => b.problem - a.problem || b.seen.length - a.seen.length);
const problems = list.filter((g) => g.problem).length, checks = list.length - problems;
const failed = runs.filter((r) => r.error);
const summary = `${failed.length ? `${failed.length} of ${runs.length} did not load, ` : ""}${problems} problem${problems === 1 ? "" : "s"}, ${checks} to check`;

const report = {
  summary, made: new Date().toISOString(), langs: langs.map((l) => l.code), devices: devices.map((d) => ({ name: d.name, size: `${d.w}×${d.h}` })),
  pages: [...names.entries()].map(([url, name]) => ({ name, url })),
  groups: list, runs: runs.map(({ texts, ...r }) => r),
};
writeFileSync(join(outDir, "report.json"), JSON.stringify(report, null, 2));

const md = [`# Long text: ${summary}`, "",
  `Languages: ${report.langs.join(", ")}. Devices: ${report.devices.map((d) => `${d.name} ${d.size}`).join(", ")}.`,
  `Pages: ${report.pages.map((p) => `${p.name} (${p.url})`).join(", ")}.`, ""];
if (failed.length) md.push("## Did not load", "", ...failed.map((r) => `- ${r.id}: ${r.error}`), "");
const write = (title, gs) => {
  if (!gs.length) return;
  md.push(`## ${title}`, "");
  gs.forEach((g, i) => {
    const at = g.seen.map((s) => `${s.lang} ${s.device}`).join(", ");
    md.push(`${i + 1}. **${g.label}** on ${g.page}: \`${g.where}\`${g.inSource && g.kind !== "same" ? ` (already in ${base})` : ""}`, `   - ${g.seen[0].detail}`, `   - "${g.seen[0].text}"`, `   - seen in: ${at}`);
    const shots = g.seen.filter((s) => s.shot).map((s) => s.shot);
    if (shots.length) md.push(`   - pictures: ${shots.slice(0, 4).join(", ")}`);
    if (g.kind === "same") md.push(...g.seen.map((s) => `   - ${s.lang}: ${(s.list || []).map((t) => `"${t}"`).join(", ")}`));
  });
  md.push("");
};
write("Problems", list.filter((g) => g.problem));
write("To check", list.filter((g) => !g.problem));
if (!list.length) md.push("Nothing broke.", "");
writeFileSync(join(outDir, "report.md"), md.join("\n"));
writeFileSync(join(outDir, "index.html"), board(report));

console.log(`\n${summary}`);
console.log(`Board:  ${join(outDir, "index.html")}`);
console.log(`Report: ${join(outDir, "report.md")}`);
if (failed.length) { console.log("Some pages did not load, so this report is not complete. See \"Did not load\" in the report."); process.exitCode = 2; }

function board(rep) {
  const data = JSON.stringify(rep).replace(/</g, "\\u003c");
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Long text: ${rep.summary}</title>
<style>
  :root { --ink:#17181a; --soft:#62656b; --line:#e6e4df; --paper:#f7f6f2; --red:#d93f43; --amber:#c7861a; --ok:#2f7d4f; }
  * { box-sizing:border-box }
  body { margin:0; font:15px/1.5 ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif; color:var(--ink); background:var(--paper) }
  header { padding:40px clamp(20px,5vw,56px) 24px; display:grid; gap:6px }
  h1 { margin:0; font-size:28px; letter-spacing:-.01em; font-weight:600 }
  h2 { margin:0 0 14px; font-size:15px; font-weight:600 }
  .meta { color:var(--soft) }
  main { padding:0 clamp(20px,5vw,56px) 64px; display:grid; gap:40px }
  .matrix { border-collapse:collapse; background:#fff; border:1px solid var(--line); border-radius:10px; overflow:hidden }
  .matrix th, .matrix td { padding:10px 16px; border-bottom:1px solid var(--line); text-align:left; font-weight:500 }
  .matrix thead th { color:var(--soft); font-size:13px }
  .matrix tr:last-child td, .matrix tr:last-child th { border-bottom:0 }
  .matrix button { all:unset; cursor:pointer; display:inline-flex; gap:6px; align-items:center; padding:3px 10px; border-radius:999px; font-variant-numeric:tabular-nums }
  .matrix button:focus-visible, .chip:focus-visible, .pill:focus-visible { outline:2px solid var(--ink); outline-offset:2px }
  .n0 { color:var(--ok) } .nP { background:#fbe7e7; color:var(--red) } .nC { background:#fbf0dc; color:#8a5d12 }
  .on { box-shadow:inset 0 0 0 1.5px currentColor }
  .bar { display:flex; gap:8px; flex-wrap:wrap; align-items:center }
  .chip { all:unset; cursor:pointer; padding:5px 12px; border-radius:999px; border:1px solid var(--line); background:#fff; font-size:13px }
  .chip[aria-pressed=true] { background:var(--ink); color:#fff; border-color:var(--ink) }
  .cards { display:grid; grid-template-columns:repeat(auto-fill,minmax(min(100%,340px),1fr)); gap:16px }
  .card { background:#fff; border:1px solid var(--line); border-radius:12px; overflow:hidden; display:grid; grid-template-rows:auto 1fr; min-width:0 }
  .card .pic { background:#efeee9; display:grid; place-items:center; height:220px; overflow:hidden; cursor:zoom-in }
  .card .pic img { max-width:100%; max-height:220px; display:block }
  .card .pic.none { cursor:default; color:var(--soft); font-size:13px }
  .body { padding:14px 16px 16px; display:grid; gap:6px; min-width:0 }
  .kind { display:flex; gap:8px; align-items:center; font-weight:600 }
  .dot { width:8px; height:8px; border-radius:50% }
  .text { overflow-wrap:anywhere }
  .where { font:12px/1.4 ui-monospace,SFMono-Regular,Menlo,monospace; color:var(--soft); overflow-wrap:anywhere }
  .detail { color:var(--soft); font-size:14px }
  .pills { display:flex; flex-wrap:wrap; gap:6px; margin-top:4px }
  .pill { all:unset; cursor:pointer; font-size:12px; padding:2px 9px; border-radius:999px; border:1px solid var(--line) }
  .pill[aria-current=true] { border-color:var(--ink) }
  .pages { display:grid; grid-template-columns:repeat(auto-fill,minmax(150px,1fr)); gap:14px }
  .pages a { color:inherit; text-decoration:none; display:grid; gap:6px; font-size:13px }
  .pages img { width:100%; height:200px; object-fit:cover; object-position:top; border:1px solid var(--line); border-radius:8px; background:#fff }
  .empty { padding:32px; background:#fff; border:1px solid var(--line); border-radius:12px; color:var(--ok) }
  dialog { border:0; padding:0; background:transparent; max-width:96vw; max-height:94vh }
  dialog::backdrop { background:#17181acc }
  dialog img { max-width:96vw; max-height:94vh; display:block; border-radius:8px }
  .scroll { overflow-x:auto }
</style>
</head>
<body>
<header>
  <h1 id="sum"></h1>
  <div class="meta" id="meta"></div>
</header>
<main>
  <section><h2>Languages and devices</h2><div class="scroll"><table class="matrix" id="matrix"></table></div></section>
  <section><div class="bar" id="bar"></div></section>
  <section><div class="cards" id="cards"></div></section>
  <section><h2>Whole pages</h2><div class="pages" id="pages"></div></section>
</main>
<dialog id="big"><img alt=""></dialog>
<script>
const R = ${data};
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;" })[c]);
let only = null, kind = "all";
$("#sum").textContent = R.summary.charAt(0).toUpperCase() + R.summary.slice(1);
$("#meta").textContent = R.langs.join(", ") + " · " + R.devices.map(d => d.name + " " + d.size).join(", ") + " · " + R.pages.map(p => p.name).join(", ");

function count(lang, device) {
  let p = 0, c = 0;
  for (const g of R.groups) for (const s of g.seen) if (s.lang === lang && s.device === device) g.problem ? p++ : c++;
  return { p, c };
}
function matrix() {
  let h = "<thead><tr><th></th>" + R.devices.map(d => "<th>" + esc(d.name) + "</th>").join("") + "</tr></thead><tbody>";
  for (const l of R.langs) {
    h += "<tr><th>" + esc(l) + "</th>";
    for (const d of R.devices) {
      const failed = R.runs.some(r => r.lang === l && r.device === d.name && r.error);
      const { p, c } = count(l, d.name);
      const cls = failed ? "nP" : p ? "nP" : c ? "nC" : "n0";
      const txt = failed ? "did not load" : p ? p + " problem" + (p > 1 ? "s" : "") + (c ? ", " + c + " to check" : "") : c ? c + " to check" : "fine";
      const on = only && only[0] === l && only[1] === d.name ? " on" : "";
      h += '<td><button class="' + cls + on + '" data-l="' + esc(l) + '" data-d="' + esc(d.name) + '">' + txt + "</button></td>";
    }
    h += "</tr>";
  }
  $("#matrix").innerHTML = h + "</tbody>";
  $("#matrix").querySelectorAll("button").forEach(b => b.onclick = () => {
    only = only && only[0] === b.dataset.l && only[1] === b.dataset.d ? null : [b.dataset.l, b.dataset.d];
    draw();
  });
}
function bar() {
  const kinds = [...new Set(R.groups.map(g => g.label))];
  $("#bar").innerHTML = ["all", ...kinds].map(k => '<button class="chip" aria-pressed="' + (k === kind) + '" data-k="' + esc(k) + '">' + (k === "all" ? "Everything" : esc(k)) + "</button>").join("");
  $("#bar").querySelectorAll("button").forEach(b => b.onclick = () => { kind = b.dataset.k; draw(); });
}
function cards() {
  const gs = R.groups.filter(g => (kind === "all" || g.label === kind) && (!only || g.seen.some(s => s.lang === only[0] && s.device === only[1])));
  if (!R.groups.length) { $("#cards").innerHTML = '<div class="empty">Nothing broke in any language or on any device.</div>'; return; }
  $("#cards").innerHTML = gs.map((g, gi) => {
    const seen = only ? g.seen.filter(s => s.lang === only[0] && s.device === only[1]) : g.seen;
    const first = seen.find(s => s.shot) || seen[0];
    const pic = g.kind === "same" ? "" : first.shot ? '<div class="pic"><img loading="lazy" src="' + esc(first.shot) + '" alt=""></div>' : '<div class="pic none">' + (g.kind === "same" ? "" : "Whole page") + "</div>";
    return '<article class="card" data-g="' + gi + '">' + pic + '<div class="body">' +
      '<div class="kind"><span class="dot" style="background:' + (g.problem ? "var(--red)" : "var(--amber)") + '"></span>' + esc(g.label) + "</div>" +
      (first.text ? '<div class="text">“' + esc(first.text) + '”</div>' : "") +
      '<div class="detail">' + esc(first.detail) + "</div>" +
      '<div class="where">' + esc(g.page) + " · " + esc(g.where) + (g.inSource && g.kind !== "same" ? " · already in " + esc(R.langs[0]) : "") + "</div>" +
      '<div class="pills">' + seen.map((s, i) => '<button class="pill" data-i="' + i + '" aria-current="' + (s === first) + '">' + esc(s.lang) + " · " + esc(s.device) + "</button>").join("") + "</div>" +
      "</div></article>";
  }).join("");
  $("#cards").querySelectorAll(".card").forEach((el, ci) => {
    const g = gs[ci];
    const seen = only ? g.seen.filter(s => s.lang === only[0] && s.device === only[1]) : g.seen;
    el.querySelectorAll(".pill").forEach(p => p.onclick = () => {
      const s = seen[+p.dataset.i];
      el.querySelectorAll(".pill").forEach(q => q.setAttribute("aria-current", q === p));
      el.querySelector(".text") && (el.querySelector(".text").textContent = "“" + s.text + "”");
      el.querySelector(".detail").textContent = s.detail;
      const pic = el.querySelector(".pic");
      pic.innerHTML = s.shot ? '<img src="' + esc(s.shot) + '" alt="">' : "";
    });
  });
}
function pages() {
  $("#pages").innerHTML = R.runs.filter(r => r.full).map(r => '<a href="' + esc(r.full) + '" data-big><img loading="lazy" src="' + esc(r.full) + '" alt=""><span>' + esc(r.page) + " · " + esc(r.lang) + " · " + esc(r.device) + "</span></a>").join("");
}
document.addEventListener("click", (e) => {
  const img = e.target.closest(".pic img, [data-big]");
  if (!img) return;
  e.preventDefault();
  $("#big img").src = img.getAttribute("href") || img.getAttribute("src");
  $("#big").showModal();
});
$("#big").onclick = () => $("#big").close();
function draw() { matrix(); bar(); cards(); }
draw(); pages();
</script>
</body>
</html>`;
}
