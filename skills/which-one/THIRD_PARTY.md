# Third-party work

This skill combines ideas and measurements from two skills in
[ibelick/skills](https://github.com/ibelick/skills) by Julien Thibeaut:

- [create-canvas](https://github.com/ibelick/skills/tree/main/skills/create-canvas): live versions
  on one canvas, moving them by a handle, names that copy on click, one theme switch, a remembered
  layout, and how panning, zooming and focus should behave.
- [device-frames](https://github.com/ibelick/skills/tree/main/skills/device-frames): the phone's and
  the tablet's measurements, and drawing the frame and the screen as separate layers.

The board, the mixing, the copied answer and the workflow are written for this skill. For a
freeform canvas or other devices, use the originals:

```bash
npx skills add ibelick/skills --skill create-canvas device-frames
```

Their licence:

MIT License

Copyright (c) 2026 Julien Thibeaut

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
