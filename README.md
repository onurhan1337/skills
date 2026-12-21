# Skills

Skills for coding agents, by [Onurhan Demir](https://onurhan.dev). See them at [skills.onurhan.dev](https://skills.onurhan.dev).

| Skill | What it does |
| --- | --- |
| [oil-painting](skills/oil-painting) | Turns product photos into oil paintings and places them on your site. [See it](https://skills.onurhan.dev/oil-painting/) |
| [which-one](skills/which-one) | Builds a few real versions of your page, lays them side by side, finishes the one you keep. [See it](https://skills.onurhan.dev/which-one/) |
| [long-text](skills/long-text) | Opens your site in every language on phone, tablet and desktop, finds the text that breaks it, and fixes the layout. [See it](https://skills.onurhan.dev/long-text/) |

## Install

```bash
npx skills add onurhan1337/skills@oil-painting   # one skill
npx skills add onurhan1337/skills                # choose from all of them
```

It asks which tool you use. To skip the question, name it:

| Tool | Command ending | Folder it reads |
| --- | --- | --- |
| Claude Code | `-a claude-code` | `.claude/skills/` |
| Grok Build (was Cursor) | `-a grok` | `.agents/skills/` |
| Devin Desktop (was Windsurf) | `-a windsurf` | `.agents/skills/` |
| Kiro | `-a kiro-cli` | `.agents/skills/` |
| GitHub Copilot | `-a github-copilot` | `.agents/skills/` |
| Codex | `-a codex` | `.agents/skills/` |

Or copy a folder from `skills/` into it yourself.

## Oil painting

![Pomegranates on a linen cloth, painted in thick strokes](https://skills.onurhan.dev/oil-painting/img/pomegranate.webp)

Ask in your own words, or name the skill: `/oil-painting` in most tools, `$oil-painting` in Codex.

- "The hero looks like stock. Paint our own kilim instead."
- "Find a picture of handmade tiles and paint it on linen."
- "Make a quiet texture for the footer from the same picture."

The agent looks at your page, finds or asks for a photo, paints it, places it and checks the result.

### Only the painter

The script works on its own. It runs on your computer and needs no API key.

```bash
uv run skills/oil-painting/scripts/paint.py photo.jpg
```

| Finish | How it is made |
| --- | --- |
| `impasto` | Thousands of separate brush marks, big ones first, small ones only where detail is missing. They follow the edges in the photo, then light falls on the paint from the side. |
| `linen` | The same strokes with thin paint, over a woven cloth that shows through. |
| `grain` | The photo gathers into flat patches (a Kuwahara filter), then a fine dither goes over red, green and blue separately. |

Add `--edge loose` for unfinished edges on a transparent ground. Run it with `--help` for the other options.

## Which one?

Say "show me three ideas for our hero". The agent builds them with your own words and pictures, and opens a board with every version live, on desktop, tablet and phone. Move them, zoom, compare light and dark. You keep one, or take a piece from each, and it finishes that one and deletes the rest.

[![Skills by Julien Thibeaut](https://raw.githubusercontent.com/ibelick/skills/main/assets/cover.png)](https://github.com/ibelick/skills)

The board and its device frames are built on [create-canvas](https://github.com/ibelick/skills/tree/main/skills/create-canvas) and [device-frames](https://github.com/ibelick/skills/tree/main/skills/device-frames) by Julien Thibeaut (ibelick), shared under the MIT licence. Their notice is in [THIRD_PARTY.md](skills/which-one/THIRD_PARTY.md).

## Long text

A button that fits "Sign up" breaks on "Jetzt kostenlos registrieren". Say "we just added German, check nothing breaks", or `/long-text`.

- "We just added German and Turkish. Make sure nothing breaks."
- "We will translate next month. Get the site ready for longer text."
- "Some letters on the Turkish page look different."

The agent finds your translations, opens every language on every device, and fixes what breaks in the layout, not in the words. It finds:

- text cut off or hidden under a button;
- text sticking out of its box;
- the page scrolling sideways;
- letters your web font lacks, drawn in another font;
- a missing `lang` or `dir="rtl"`;
- lines left untranslated.

Everything it finds lands on a board: a picture of each finding, and a table of languages by devices.

### Only the checker

```bash
node skills/long-text/scripts/check.mjs --url "http://localhost:3000/{lang}/" --langs en,de,tr,ar
node skills/long-text/scripts/check.mjs --url http://localhost:3000/ --stretch     # no translations yet
node skills/long-text/scripts/longest.mjs messages/                                # which strings grow most
```

It needs Node 22 and Chrome, and no packages.

## Adding a skill

1. Put it in `skills/<name>/` with a `SKILL.md`.
2. Check it with `uvx --from skills-ref agentskills validate skills/<name>`.
3. Write three requests it must handle in `evals/<name>.json`, and try them in a fresh agent.
4. Add a row to the table above.
5. Give it a page on [skills.onurhan.dev](https://skills.onurhan.dev). The site lives in [my-website](https://github.com/onurhan1337/my-website), under `public/skills/`.

## Licence

The skills and their scripts are MIT. The pictures on the page are AI-generated photos from [Pix4Less](https://pix4less.com/license), painted with this script. They are there to show the result and are not covered by the MIT licence.

Two pictures are real paintings in the public domain, both in the Ankara Painting and Sculpture Museum: a [still life with pomegranates and grapes](https://arhm.ktb.gov.tr/artworks/detail/78/naturmort) by Şeker Ahmed Pasha (1906) and a [still life with orange](https://arhm.ktb.gov.tr/artworks/detail/79/portakalli-naturmort) by Süleyman Seyyid (1904). The files are from Wikimedia Commons ([1](https://commons.wikimedia.org/wiki/File:Ahmed-Grapes.jpg), [2](https://commons.wikimedia.org/wiki/File:Portakalli_Nat%C3%BCrmont.JPG)).

The tool logos belong to their owners. The files are from [Lobe Icons](https://github.com/lobehub/lobe-icons) (MIT).
