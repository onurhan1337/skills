---
name: oil-painting
description: Paints photos in oil for websites and apps with a local script, then places them on the page. Use whenever the user asks to paint a photo, or wants an oil painting, painterly, brush-stroke or canvas look, also when an image generation tool is available - this script keeps the real product, its shape and its label exactly as photographed, costs nothing and gives every picture the same hand. Also use when a hero, story, card or footer looks flat, generic or stock-like and needs a better image. Finishes - thick impasto, thin paint on linen, dotted canvas grain, unfinished edges.
license: MIT
compatibility: Needs Python 3.9+ with Pillow and NumPy (uv installs them on its own). An image search or generation tool is optional.
---

# Oil painting

Take a strong photo, paint it, put it in the right place. The painting is made by `scripts/paint.py`, which runs locally and needs no API key.

Always paint with this script, not with an image generation or image editing tool. Those redraw the product, and no two pictures come out alike. Generation is only for getting a photo when there is none (step 2).

## 1. Look at the page first

Open the page, or read its code if it cannot run. Decide where an image earns its place, and write down for each slot: rendered size, shape, and where text sits on it.

- Paint one to three places: usually the hero or the closing section, and one place in between. A painting on every section stops being special.
- Between them, use textures cut from the same painting (step 3), so the page feels made from one picture.
- Change only the images and the layout they need. Leave the fonts, colours, logo and copy as they are unless the user asks.
- Do not paint what must stay exact: product gallery and variant photos, colour swatches, logos, screenshots, diagrams, or small faces.

## 2. Get the photo

Use the first source that works:

1. **The user's own photos.** Look in the project, then ask. A real product beats any stock picture.
2. **An image tool you already have** (an MCP server or a built-in one). Search its catalogue before generating. Say what it costs and ask before spending the user's money or credits.
3. **Public domain or CC0 photos** from the web.

Choose with your eyes, not by title. Look for:

- **A link to the product.** The honey jar, the grove, the workshop. A dramatic but unrelated scene looks lost.
- **One world.** All pictures on a page share a place, a light or a palette.
- **Strong light and clear shapes.** Low sun, deep shadow, big forms. Flat light paints flat.
- **Room for the text**, on the side where the text goes.
- **At least 1400 px wide** after cropping.
- **Nothing stray in the frame.** Crop out chairs, cables and cut-off objects with `--crop`.

Start from a photograph, even if you generate it. Do not prompt for "oil painting": the script gives every picture the same hand.

Check that the licence allows commercial use and changes. Note the source of each picture for the user. Do not add signed or expiring download links to the code.

## 3. Paint it

Run the script from this skill's folder. It takes 5 to 15 seconds per picture.

```bash
uv run scripts/paint.py photo.jpg -o public/art/honey.webp
```

Without uv: `python3 -m venv .venv && .venv/bin/pip install pillow numpy`, then run the script with `.venv/bin/python`. Create the venv outside the project or keep it out of git.

Pick one finish and keep it for the whole page:

| Finish | Looks like | Good for |
| --- | --- | --- |
| `--finish impasto` (default) | Thick separate strokes, lit from the side | Heroes, big pictures, bold brands |
| `--finish linen` | Thin paint, the weave of the cloth shows | Calm brands, fine product detail |
| `--finish grain` | Flat brush patches under fine dots | Graphic pages, very small files |

`--edge loose` leaves the outline unfinished on a transparent ground, so the picture sits on the page colour. Works with impasto and linen. Do not give such a picture a border, radius or shadow.

Set `--width` to the widest size the picture has on the page, in CSS pixels. The file comes out twice as wide.

| Slot | Options |
| --- | --- |
| Full-width background | `--width 1400` |
| Large picture | defaults (`--width 1200 --brush 3`) |
| Card, half-width picture | `--width 700` |
| Texture behind a card or panel | `--crop x,y,w,h --width 560 --brush 6 --relief 0.7` |

`--crop` takes fractions of the photo: `0.6,0,0.4,0.4` is the top right corner. For a texture, crop sky, water, cloth or wood with no clear object in it.

Keep the `.webp` output. `grain` is saved lossless there, about eight times smaller than JPEG.

## 4. Look at the result

Open the painted file and check it next to the photo.

| What you see | Do this |
| --- | --- |
| Still looks like a photo | `--brush 4` |
| Small details or labels are lost | `--brush 2`, or crop closer to the subject |
| Strokes too heavy, plastic shine | `--relief 0.6`, or `--finish linen` |
| Muddy or grey | Pick a photo with stronger light, or `--color 1.25` |
| Strokes fall badly on the subject | Another `--seed` |

If two tries do not fix it, change the photo, not the settings.

## 5. Place it

```css
.hero-art {
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: 50% 40%; /* keep the subject in frame */
}
```

- Do not show the file larger than its own size, and never set `image-rendering: pixelated`.
- Text on a painting needs a soft dark or light gradient under it, only as strong as the contrast requires (4.5:1 for body text).
- Set `width` and `height`. Lazy-load everything except the first visible image.
- Serve `grain` files as they are. An image optimiser that re-encodes them (`next/image`, a CDN) makes them larger and blurs the dots, so turn it off for these files, for example with `unoptimized`. Impasto and linen can go through one.
- Write alt text that says what is in the picture. Decorative textures get `alt=""`.
- Keep the original photos, so any picture can be painted again.

## 6. Check it on the page

Look at a real screenshot on a wide screen and on a phone: subject in frame, text readable, strokes visible but not noisy, pictures belong together. Fix what is off, then tell the user which pictures you used, where they came from and what they cost.

Do not present a painting as handmade, and do not claim the style of a living artist.
