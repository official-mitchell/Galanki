# Source to recall: Three.js animation sketch

The standalone prototype. The app uses its own copy in `src/components/source-to-recall/`, shown behind the home hero. All shapes are generic and fictional.

**The one idea:** a practice question always leads back to the exact line it came from.

## See it

Open `dist/source-to-recall-demo.html` in a browser (one file, works offline). Or, with Node 20+:

```bash
npm ci && npm run build && npm run serve
```

Then open http://127.0.0.1:4178. Add `?palette=figma` for the Figma mock colours, or `?t=7.75` to hold one moment.

## The 10-second loop

| Seconds | What happens |
|---|---|
| 0–1 | One page rests in the centre |
| 1–3 | Three evidence lines lift off as slips and fan out, each tied to its own line |
| 3–4.6 | The slips settle on one tray and join as a module |
| 4.7–6.5 | One slip comes forward and flips into a practice prompt |
| 6.4–8.2 | A lit link runs back to its exact source line, and the line lights up |
| 8.2–10 | Everything returns to the page |

Eight frames were reviewed at 1280×720 and 375×667. The main weakness was the links: they crossed each other and ran over the page's text lines. Each layout now chooses its own source lines and routes links through the page margin.

## Colours

There is one accent. The Figma file and the shipped app disagree, so both are included. The default is the app's forest and coral, chosen by the project owner.

| Role | `figmaLight` | Figma token | `repoCurrent` (default) | `globals.css` |
|---|---|---|---|---|
| background | `#F7FAFE` | color/bg/page | `#F4F1E8` | --paper |
| surface | `#FFFFFF` | color/bg/surface | `#FCFBF7` | --paper-white |
| ink | `#071A3C` | color/text/primary | `#24493D` | --forest-deep |
| **accent** | `#2855D9` | color/text/link | `#DC795C` | --coral |
| tray, line | `#DEE7F3` | color/border/default | `#DEDED4` | --line |
| evidence | `#AEBBD6` | color/text/disabled | `#9DB2A1` | one-off value |

**Provisional, needs a design decision:**

- The Figma tokens still show navy and blue, so the mocks and this default differ.
- The empty answer slot is dashed but neutral, to keep one accent.
- The evidence-line colour `#9DB2A1` is a one-off value in `globals.css`, not a named variable.
- Using the line colour as a fill for the tray and text lines.
- Shadow colour and strength, corner radii and all timing. These were chosen by eye.
- The question mark. It is a drawn shape, not a word, but it is still a written symbol.

## Add it to the app later

Done: see `src/components/HeroBackdrop.tsx`. These were the original steps.

1. Run `npm install three@0.188.0` in the app.
2. Copy `src/` to `src/components/source-to-recall/`.
3. Add this client component beside that folder:

```tsx
"use client";
import { useEffect, useRef } from "react";

export function SourceToRecall({ label }: { label?: string }) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let cancelled = false;
    let animation: { dispose(): void } | undefined;
    import("./source-to-recall/index.js")
      .then(({ createSourceToRecall }) => {
        if (!cancelled && host.current) animation = createSourceToRecall(host.current, { label });
      })
      .catch(() => { /* No WebGL: the host's background or poster stays visible. */ });
    return () => { cancelled = true; animation?.dispose(); };
  }, [label]);
  return <div ref={host} style={{ width: "100%", aspectRatio: "16 / 9", overflow: "hidden" }} />;
}
```

The container needs a real height. A container narrower than it is high gets the stacked phone layout, so use something like `aspect-ratio: 9 / 16` on phones.

- **Controls:** `play()`, `pause()`, `seek(seconds)`, `resize()`, `dispose()`. Options are in `src/index.d.ts`.
- **Reduced motion:** shows one still (t = 7.75) and draws no further animation frames. It follows the system setting live.
- **Idle:** stops when off screen or in a hidden tab.
- **Accessibility:** pass `label` for a description. Without it, the canvas is treated as decoration. The loop runs longer than five seconds, so give people a visible pause control wired to `pause()`.

## Checks

`npm run build && npm run check` needs Playwright with Chromium. Results are in `checks/results.txt` and images in `checks/screens/`.

Not tested: a physical phone, Safari, Firefox, frame rate or battery use. The browser here draws in software, so its speed says nothing about real devices. No learner has reviewed whether the story is understood without words.
