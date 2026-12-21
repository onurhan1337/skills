---
name: long-text
description: Checks that a site holds up in every language it is translated into, on phone, tablet and desktop, then fixes the layout. Finds text that is cut off, hidden under a button, sticking out of its box, pushing the page sideways, drawn in a fallback font because the web font lacks letters like ş or ğ, or left untranslated. Use when translations are added or changed, before a language goes live, when text overflows or breaks in German, Turkish, Arabic or any other language, or to get a page ready for longer text before it is translated.
license: MIT
compatibility: Needs Node 22 or later and Chrome or Chromium. The scripts use no packages.
---

# Long text

A layout made with short English breaks when German makes a button three times longer, Turkish needs letters the font left out, or Arabic runs right to left. Open every language on every device, find what breaks, and fix the layout so it holds any length.

The scripts are in this skill's `scripts/` folder. Run them from the project with their full path, written below as `<skill>/scripts/…` (for example `.claude/skills/long-text/scripts/check.mjs`).

## 1. Find the languages

- Look for the translation files (`messages/`, `locales/`, `i18n/`, `lang/`, `*.po`) and how the site switches language: a path (`/de/`), a query (`?lang=de`), a subdomain, a cookie or local storage.
- Note the source language, usually the one the design was made in.
- If the files are JSON, list the strings most likely to break:

```bash
node <skill>/scripts/longest.mjs messages/          # or locales/, or en.json de.json tr.json
```

It prints the language that grows most, the keys that grow most (short labels first, since they sit in buttons, tabs and menus), and the keys missing or left in the source language. Use it to choose which pages to check.

- No translations yet? Use `--stretch` in step 2. It makes the source text 40 to 100 percent longer, with accented letters, the way real translations do.

## 2. Check every language on every device

Start the site if it is not running. Then:

```bash
node <skill>/scripts/check.mjs \
  --url "http://localhost:3000/{lang}/" \
  --url "http://localhost:3000/{lang}/pricing" \
  --langs en,de,tr,ar
```

- `{lang}` becomes each code. If the language comes from a cookie or storage, pass `--cookie "NEXT_LOCALE={lang}"` or `--init "localStorage.setItem('lang','{lang}')"`. If it comes from the browser's language (next-intl middleware, i18next's detector), add `--locale`.
- Pages behind a login: add the session with another `--cookie` or a `--header`.
- Only the first view is checked. Long labels often hide in a closed phone menu, a dialog or a form error: open them with `--after "document.querySelector('.menu-button').click()"`, as a separate run.
- Pick pages that hold the risky strings: navigation, buttons, forms, prices, tables, cards, footers. One page per template is enough.
- Devices default to phone (360), tablet (768) and desktop (1440). Add `small` for 320, or any `WIDTHxHEIGHT`.
- Run `node <skill>/scripts/check.mjs --help` for the rest.
- If the summary says some pages did not load, the report is not complete. Fix the URL or start the site, then run it again.

It writes `.long-text/`: `index.html` (a board with every finding, a picture of each and a table of languages by devices), `report.md` and `report.json`. The folder ignores itself in git.

Tell the user where the board is, so they can look at it too.

## 3. Read the findings

Problems are what break. "To check" may be fine. Look at each picture before deciding.

| Finding | What it means |
| --- | --- |
| Page scrolls sideways | Something is wider than the screen. The report names the element where it starts. |
| Cut off | Text is longer than its box and the rest is hidden: a fixed width, `overflow: hidden`, `…`, or a box squashed to nothing. |
| Under another element | Text sits under a button, an icon or a picture, for example a command under its Copy button. |
| Sticks out of its box | Text runs outside its button, badge or card. |
| Letters in another font | The web font lacks some letters (often ş, ğ, İ, ı or ő), so another font draws them. |
| Wrong or missing lang, Not right to left | `<html lang>` does not match the page, or an Arabic, Hebrew or Persian page is not `dir="rtl"`. |
| Control wraps, Squeezed, Word split | A button or tab breaks onto two lines, short text gets three or more lines, a word is broken mid-way. |
| Behind a layer, Shortened on purpose? | A large layer sits on top of text, or long text is clamped with `…`. Often a design choice. |
| Same as the source | Lines read the same as the source language. Probably not translated. |

"Already in en" means the source language breaks there too. Fix it anyway, and tell the user it was not caused by the translation.

## 4. Fix the layout, not the words

Fix it in CSS and markup, in the shared component when there is one, so every language benefits. [references/fixes.md](references/fixes.md) has the fix for each finding.

- Do not hide the problem: no `overflow: hidden`, `…` or `white-space: nowrap` on text that must be read.
- Do not give one language its own font size or widths. Write rules that hold any length.
- Do not shorten or rewrite translations yourself. When a label truly cannot fit (a one-word tab bar, say), keep the layout fix and suggest a shorter translation to the user, naming the key.
- Keep the design. A fix should be invisible in the source language.

## 5. Check again

Run the same command with `--out .long-text/after`, so the first board stays to compare. Repeat until no problems remain, at most three rounds; if something still breaks after that, stop and tell the user what and why. Then look at the board for the "to check" items in the languages that grow most, and check the source language looks the same as before.

Tell the user, in a few lines:

- what broke, in which languages and on which devices, and what you changed;
- what remains to check, and any shorter translations you suggest, by key;
- the path to the board.

Do not commit `.long-text/`. Delete it when the user has seen it.
