---
name: which-one
description: Builds a few real versions of a page or section, lays them side by side on a live board in desktop and phone frames, and finishes the one the user points at. Use when the user wants options, variants, alternatives, directions or an A/B look, says things like "show me a few", "try three heroes" or "I am not sure about this design", or keeps rejecting one design after another.
license: MIT
compatibility: Works with any web project that can be opened in a browser. The board is one HTML file with no dependencies.
metadata:
  credits: Combines ideas from create-canvas and device-frames by Julien Thibeaut (github.com/ibelick/skills, MIT). See THIRD_PARTY.md.
---

# Which one?

People choose better by looking than by describing. Build a few finished versions, show them together, let the user point, then finish that one and clear the rest away.

## 1. Settle what is being decided

- One question per round: the hero, the header, the whole page. If the user named it, start. Ask only if you cannot tell what to vary.
- Open the page and look at it. Read its components, fonts, colours and content first.
- Remember what the user already refused in this conversation. Do not bring it back in new clothes.

## 2. Build real versions

Make three, or as many as the user asked for. More than five cannot be compared.

- **Different ideas, not different paint.** Each version answers the question in its own way: another layout, another first thing you see, another way to act. If one line describes two of them, replace one.
- **Same content.** Use the page's real text, pictures and data in every version, so only the design is compared. Do not invent claims, numbers or logos.
- **All finished.** Each one works on desktop and phone, with its real links and states. No weak option to make another look good.
- **Keep today's version** as the first option when there is one, named "Now".
- Give each a short plain name the user can say aloud ("Tall", "Side by side"). Be able to say in one line what is different about it.

Keep them out of the way of the real page:

- Read the choice from the URL, for example `?hero=tall`. Without it, the page must stay exactly as it was.
- Put everything made for the round in one temporary folder in the project, such as `which-one/`: the versions, screenshots, helper scripts. Do not edit shared components for one version.
- If the user is choosing several things at once, such as layout and colour, give each its own parameter so the pieces can be mixed.
- Do not add dependencies, commit, or publish the versions.

## 3. Lay them on the board

Copy `assets/board.html` from this skill's folder to a place the project serves, such as `public/which-one.html`, and fill in the JSON at its top. Change nothing else in it.

```json
{
  "title": "Hero",
  "options": [
    { "name": "Now", "url": "/?hero=now" },
    { "name": "Tall", "url": "/?hero=tall" }
  ],
  "parts": [
    { "key": "hero", "name": "Layout", "options": [["now", "Now"], ["tall", "Tall"]] },
    { "key": "tone", "name": "Colour", "options": [["plain", "Plain"], ["warm", "Warm"]] }
  ],
  "mix": "/",
  "theme": "theme"
}
```

`parts` and `mix` are optional. They add a last column where the user mixes the pieces. Every value there must be one the page reads from the URL. `theme` is optional too: the URL parameter that turns the page `light` or `dark`. Add it only when the site already has both.

Serve the board from the same address as the page. Then scrolling one version scrolls them all. Use the project's dev server; for plain files, any static server will do.

On the board: click a version to come closer, click again to use it, Esc to step back. They can drag a version by its dots, zoom, copy a name by clicking it, and switch between Desktop, Tablet, Phone and All. The browser remembers where they put things. "Keep" copies one line for the user to paste to you.

## 4. Look before you show

Open the board and every version yourself, wide and phone, if you have a browser or a screenshot tool. Fix overflow, cut text, missing pictures and console errors. If you cannot open a browser, say so.

Then answer with:

- the link to the board,
- one line per version: its name and what it is good at,
- which one you would keep, and why, in one sentence.

Stop there and wait. Do not start finishing one on your own.

## 5. Finish the one they keep

The answer may be a name, a link, a line copied from the board, or "that one, with the header from the other".

1. Make the kept version the real page, in the project's own structure and style. Mix pieces only as asked.
2. Delete everything else: the other versions, the URL switch, the board, the temporary folder. Delete only what you made for this round.
3. Search the project for the version names and the parameter to be sure nothing is left.
4. Run the project's checks and look at the page once more, wide and phone.

If they like none, ask which is closest and what is wrong with it. Start the next round from that one, not from zero. After two rounds without a pick, stop making versions and ask for a page they like.
