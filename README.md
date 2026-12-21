# Oil painting

Your product deserves an oil painting. This is an agent skill that turns product photos into oil paintings and places them on your site.

![Pomegranates on a linen cloth, painted in thick strokes](docs/img/pomegranate.webp)

## Install

```bash
npx skills add onurhan1337/oil-painting
```

It asks which tool you use. To skip the question, name it:

| Tool | Command ending | Folder it reads |
| --- | --- | --- |
| Claude Code | `-a claude-code` | `.claude/skills/` |
| Grok Build (formerly Cursor) | `-a cursor` | `.agents/skills/` |
| Windsurf | `-a windsurf` | `.agents/skills/` |
| Kiro | `-a kiro-cli` | `.agents/skills/` |
| GitHub Copilot | `-a github-copilot` | `.agents/skills/` |
| Codex | `-a codex` | `.agents/skills/` |

Or copy `skills/oil-painting` into that folder yourself.

## Use

Ask in your own words:

- "The hero looks like stock. Paint our own kilim instead."
- "Find a picture for our tile workshop and paint it on linen."
- "Make a quiet texture for the footer from the same picture."

The agent looks at your page, finds or asks for a photo, paints it, places it and checks the result.

## Only the painter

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

## Licence

The skill and the script are MIT. The pictures in `docs/img` are AI-generated photos from [Pix4Less](https://pix4less.com/license), painted with this script. They are there to show the result and are not covered by the MIT licence.

Two pictures are real paintings in the public domain, both in the Ankara Painting and Sculpture Museum: a [still life with pomegranates and grapes](https://arhm.ktb.gov.tr/artworks/detail/78/naturmort) by Şeker Ahmed Pasha (1906) and a [still life with orange](https://arhm.ktb.gov.tr/artworks/detail/79/portakalli-naturmort) by Süleyman Seyyid (1904). The files are from Wikimedia Commons ([1](https://commons.wikimedia.org/wiki/File:Ahmed-Grapes.jpg), [2](https://commons.wikimedia.org/wiki/File:Portakalli_Nat%C3%BCrmont.JPG)).
