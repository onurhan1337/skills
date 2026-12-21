#!/usr/bin/env node
// Reads translation files and lists the strings most likely to break the layout:
// the ones that grow most against the source language, the missing ones,
// and the ones left in the source language. Needs Node 18+. No packages.

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { basename, extname, join } from "node:path";

const HELP = `Usage: node longest.mjs <file or folder> [...] [--base en] [--top 25]

  messages/en.json messages/de.json   one file per language, named by its code
  messages/                            a folder of such files
  locales/                             a folder of language folders (locales/de/common.json)

Reads JSON. Nested keys become a.b.c. The first language, or --base, is the source.
`;

const argv = process.argv.slice(2);
let base = "", top = 25;
const inputs = [];
for (let i = 0; i < argv.length; i++) {
  if (argv[i] === "--help" || argv[i] === "-h") { process.stdout.write(HELP); process.exit(0); }
  else if (argv[i] === "--base") base = argv[++i];
  else if (argv[i] === "--top") top = Number(argv[++i]) || top;
  else inputs.push(argv[i]);
}
if (!inputs.length) { process.stdout.write(HELP); process.exit(1); }

const LANG = /^[a-z]{2,3}([-_][A-Za-z]{2,4})?$/;
const langs = new Map(); // code -> Map(key -> text)

const flatten = (obj, prefix, into) => {
  if (typeof obj === "string") into.set(prefix, obj);
  else if (Array.isArray(obj)) obj.forEach((v, i) => flatten(v, `${prefix}[${i}]`, into));
  else if (obj && typeof obj === "object") for (const [k, v] of Object.entries(obj)) flatten(v, prefix ? `${prefix}.${k}` : k, into);
};
const load = (file, code, ns) => {
  let data;
  try { data = JSON.parse(readFileSync(file, "utf8")); } catch (e) { console.error(`Skipped ${file}: ${e.message}`); return; }
  if (!langs.has(code)) langs.set(code, new Map());
  flatten(data, ns, langs.get(code));
};
for (const input of inputs) {
  if (!existsSync(input)) { console.error(`Not found: ${input}`); process.exit(1); }
  if (statSync(input).isDirectory()) {
    for (const name of readdirSync(input).sort()) {
      const full = join(input, name);
      if (statSync(full).isDirectory() && LANG.test(name)) {
        for (const f of readdirSync(full).sort()) if (extname(f) === ".json") load(join(full, f), name, basename(f, ".json"));
      } else if (extname(name) === ".json" && LANG.test(basename(name, ".json"))) load(full, basename(name, ".json"), "");
    }
  } else load(input, basename(input, extname(input)), "");
}
if (langs.size < 2) { console.error("Found fewer than two languages. Name files by language code (en.json, de.json) or pass a folder."); process.exit(1); }

const codes = [...langs.keys()];
if (!base) base = codes.includes("en") ? "en" : codes[0];
if (!langs.has(base)) { console.error(`No ${base} files found. Found: ${codes.join(", ")}`); process.exit(1); }
const src = langs.get(base);
const others = codes.filter((c) => c !== base);

// what a reader sees: no placeholders, tags or plural syntax
const seen = (s) => s.replace(/\{\s*\w+\s*,\s*(plural|select|selectordinal)\s*,[^{}]*(\{[^{}]*\}[^{}]*)*\}/g, (m) => (m.match(/\{([^{}]*)\}/g) || [""]).map((x) => x.slice(1, -1)).sort((a, b) => b.length - a.length)[0] || "").replace(/#/g, "9").replace(/\{\{[^}]*\}\}|\{[^{}]*\}|%[sd@]|%\d\$[sd]|:\w+/g, "xx").replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
const short = (s, n = 48) => { const t = s.replace(/\|/g, "\\|"); return t.length > n ? t.slice(0, n - 1) + "…" : t; };

const rows = [];
for (const [key, text] of src) {
  const b = seen(text);
  if (b.length < 2) continue;
  let worst = null;
  for (const c of others) {
    const t = langs.get(c).get(key);
    if (t == null) continue;
    const v = seen(t);
    const ratio = v.length / b.length;
    if (!worst || ratio > worst.ratio) worst = { c, v, ratio };
  }
  if (!worst || worst.ratio < 1.25 || worst.v.length - b.length < 4) continue;
  rows.push({ key, b, ...worst, label: b.length <= 24 });
}
// short labels first: they sit in buttons, tabs and menus with no room to grow
rows.sort((x, y) => (y.label - x.label) || (y.ratio - x.ratio));

const out = [`# Longest translations (source: ${base})`, ""];
const totals = others.map((c) => {
  let a = 0, b = 0;
  for (const [k, t] of src) { const o = langs.get(c).get(k); if (o != null) { a += seen(o).length; b += seen(t).length; } }
  return { c, pct: b ? Math.round((a / b - 1) * 100) : 0 };
}).sort((x, y) => y.pct - x.pct);
out.push(`Against ${base}: ${totals.map((t) => `${t.c} ${t.pct >= 0 ? "+" : ""}${t.pct}%`).join(", ")}. Check ${totals[0].c} first.`, "");

if (rows.length) {
  out.push("## Grows the most", "", `| Key | ${base} | Longest | × |`, "| --- | --- | --- | --- |");
  for (const r of rows.slice(0, top)) out.push(`| \`${r.key}\`${r.label ? " (label)" : ""} | ${short(r.b)} | ${r.c}: ${short(r.v)} | ${r.ratio.toFixed(1)} |`);
  if (rows.length > top) out.push("", `${rows.length - top} more grow by a quarter or more. Raise --top to see them.`);
  out.push("");
}

for (const c of others) {
  const t = langs.get(c);
  const missing = [...src.keys()].filter((k) => !t.has(k) || (!seen(t.get(k)) && seen(src.get(k))));
  const same = [...src.entries()].filter(([k, v]) => t.get(k) === v && seen(v).split(" ").length >= 2 && /\p{Ll}/u.test(v)).map(([k]) => k);
  if (!missing.length && !same.length) continue;
  out.push(`## ${c}`, "");
  if (missing.length) out.push(`Missing or empty ${missing.length}: ${missing.slice(0, 12).map((k) => `\`${k}\``).join(", ")}${missing.length > 12 ? " …" : ""}`, "");
  if (same.length) out.push(`Same as ${base} (maybe not translated) ${same.length}: ${same.slice(0, 12).map((k) => `\`${k}\``).join(", ")}${same.length > 12 ? " …" : ""}`, "");
}
console.log(out.join("\n"));
