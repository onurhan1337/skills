# Fixes

One section per finding. Each starts with what usually causes it.

## Page scrolls sideways

Usually a row that cannot wrap: `white-space: nowrap` on a menu, a flex row without `flex-wrap`, a grid with fixed columns, or a fixed `width` wider than a phone.

- Let rows wrap: `flex-wrap: wrap` and a `gap`.
- Let flex and grid children shrink: `min-width: 0` on the child, `minmax(0, 1fr)` in grid columns.
- Replace fixed widths with `max-width: 100%` or `width: min(100%, 420px)`.
- When the menu truly cannot fit, move it into the phone menu at that width instead of squeezing it.
- Do not add `overflow-x: hidden` to `body`. It hides the cut and breaks `position: sticky`.

## Cut off

- Fixed `width` or `height` on a button, badge, tab or field: use `min-width` / `min-height` and padding instead, so the box grows with the text.
- `line-height` equal to a fixed `height`: drop the height and use vertical padding.
- `text-overflow: ellipsis` or `-webkit-line-clamp` on a label someone must read (a button, a price, a menu item): remove it and let the line wrap.
- Squashed to 0: a flex child that is allowed to shrink to nothing. Give it `flex-shrink: 0`, or let the row wrap.
- A placeholder or select that does not fit: widen the field, or put the hint in a label above it.

## Under another element

Usually an absolutely placed button or icon over text that has no room left for it.

- Reserve the room: `padding-inline-end` on the text box equal to the button's width plus a gap.
- Better: make the row a grid or flex row (`grid-template-columns: minmax(0, 1fr) auto`) so the two can never overlap, and let the text wrap with `overflow-wrap: anywhere`.
- On narrow screens, let the button drop below the text.

## Sticks out of its box

- A fixed `width` on a badge or pill: remove it and use padding.
- `white-space: nowrap` inside a narrow box: allow wrapping, or let the box grow.
- One long word (German compounds, URLs, emails): `overflow-wrap: anywhere` on the text, or `hyphens: auto` with the right `lang`.

## Letters in another font

The web font file is a subset (often "latin") that leaves out letters the language needs.

- Load the subset that has them: for Turkish, Polish, Czech, Hungarian, Romanian or Vietnamese, also load "latin-ext" (or "vietnamese"). With Google Fonts, `&subset=` or the `latin-ext` `@font-face` block; with a self-hosted font, the latin-ext file and its `unicode-range`.
- If the font has no such letters at all, pick a fallback close in shape and size, and set it with `size-adjust` so lines do not jump.
- Check the result: run the check again, the finding should be gone.

## Wrong or missing lang, not right to left

- Set `<html lang="…">` to the page's language on every page. Hyphenation, quotes, and letter case depend on it: in Turkish, `text-transform: uppercase` turns `i` into `İ` only with `lang="tr"`.
- In code, upper- and lower-case with the locale: `toLocaleUpperCase("tr")`, not `toUpperCase()`.
- For Arabic, Hebrew, Persian and Urdu, set `dir="rtl"` on `<html>`. Replace `left`/`right` in CSS with logical properties: `margin-inline-start`, `padding-inline-end`, `inset-inline-start`, `text-align: start`, `border-start-start-radius`. Flip arrows that show direction with `:dir(rtl)`.

## Control wraps, squeezed, word split

- A button or tab on two lines: give the row room to wrap as a whole (`flex-wrap: wrap`), or stack the controls on phones, before squeezing the label.
- Short text on three or more lines: the column is too narrow for that language. Widen it with `min-width`, or move it below at that width.
- A word broken mid-way: `overflow-wrap: anywhere` breaks anywhere. Prefer `overflow-wrap: break-word` with `hyphens: auto` and the right `lang`, so the word breaks with a hyphen at a syllable.
- Headings: `text-wrap: balance` evens out the lines.

## Behind a layer, shortened on purpose

Look at the picture. A painting over a page, a closed menu or a deliberate clamp on a long excerpt is fine. Text that should be read but sits under a picture is not: move one of them.

## Same as the source

Tell the user which lines and in which language. Do not translate them yourself unless asked.
