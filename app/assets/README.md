# app/assets

All pictures are AI-generated for this project (8 Dec 2026): white clay + frosted glass + royal blue `#2B5CFF` + one warm orange `#FF8A3D` detail. No logos, no text in any image.

Raw renders live in `src/` (PNG with native alpha, as delivered). Everything else is made from them with Pillow: trimmed to the object, WebP quality 85 (alpha quality 90, method 6).

## Files

| File | Size | Use |
|---|---|---|
| `alex-portrait.webp` | 613x900, 133 KB, alpha | Hero card photo of the demo person "Alex". **AI-generated, fictional person.** |
| `alex-portrait-480.webp` | 480x705, 75 KB, alpha | Same, 480 px wide, for phones (`srcset` 480w / 613w). |
| `obj-book.webp` / `obj-book-320.webp` | 640x640, 30 KB / 320x320, 13 KB, alpha | White ledger page with an orange 3D pie chart: "your book". |
| `obj-jar.webp` / `obj-jar-320.webp` | 640x640, 30 KB / 320x320, 12 KB, alpha | Frosted jar half full of coins: savings goal. |
| `obj-shield.webp` / `obj-shield-320.webp` | 640x640, 28 KB / 320x320, 12 KB, alpha | Glass shield with a padlock: privacy. |
| `obj-drive.webp` / `obj-drive-320.webp` | 640x640, 29 KB / 320x320, 12 KB, alpha | Glass folder with a page sliding in: "your own drive" (no Google mark). |
| `obj-chat.webp` / `obj-chat-320.webp` | 640x640, 29 KB / 320x320, 13 KB, alpha | Glass speech bubble with an orange sparkle: talk to your AI. |
| `icon-512.png` | 512x512, 224 KB, alpha | Manifest icon, purpose `any`: blue squircle (superellipse n=5) with transparent corners. |
| `icon-192.png` | 192x192, 31 KB, alpha | Manifest icon, purpose `any`, same squircle. |
| `icon-maskable-512.png` | 512x512, 193 KB, no alpha | Manifest icon, purpose `maskable`: full-bleed blue, the mark sits well inside the 80% safe circle. |
| `apple-touch-icon.png` | 180x180, 23 KB, no alpha | iOS home screen (iOS rounds the corners itself). |
| `favicon-32.png` | 32x32, 2 KB, alpha | Favicon: squircle, zoomed to the central 62% so the check reads at 32 px. |
| `src/*.png` | 1024x1024 (portrait 1024x1536) | Raw renders, kept for re-exports. Not for shipping. |

Objects are centered on a square canvas, filling about 86% of it, soft contact shadow kept. Use them on the blue cards or on white; they are opaque frosted glass (the glass is baked, not see-through).

## Prompts (exact)

The helper puts this line in front of every prompt: `Generate ONE image with your built-in image generation tool (not code, not SVG). Save it in the current folder as <name>.png. Reply with one line: the file name.`

All five objects share this style paragraph (written below as STYLE):

> Style: soft 3D clay-glass render, Apple-like product illustration. Materials: matte white clay, frosted translucent glass with a soft light inner edge, royal blue (#2B5CFF) parts, and ONE small warm orange (#FF8A3D) accent. Soft diffused studio lighting from the top left, gentle soft contact shadow directly under the object. Single object, centered, three-quarter view, filling about 70% of a square 1024x1024 frame. Fully transparent background (PNG with alpha channel), nothing else in the frame. No text, no letters, no numbers, no logos, no brand marks, no watermark.

### alex-portrait (AI-generated, fictional person)
> Photorealistic studio portrait photo of a FICTIONAL person (not a real or famous person, not a celebrity lookalike): a friendly freelance product designer, a man about 30 years old, short neat dark brown hair, light stubble, natural warm genuine smile, looking straight at the camera. Wearing a soft oatmeal-beige knit crew-neck sweater, no jewelry, no logos, no text on clothes. Chest-up framing in a vertical 2:3 image (1024x1536): the head sits in the upper half of the frame with some space above the hair, the shoulders and chest run off the bottom edge and are cut by it. Soft diffused studio light, natural skin texture, sharp focus on the eyes, realistic hands are NOT in the frame. Fully transparent background (PNG cutout with alpha channel), clean hair edges, no backdrop, no shadow on the background, no text, no watermark.

### obj-book
> Object: a glossy white ledger / document page, slightly curled corner, with a few soft blue horizontal lines on it, and a small chunky orange 3D pie chart (one slice pulled out a bit) standing on top of the page.
> STYLE

### obj-jar (second try; the first one's coins looked like pills)
> Object: a frosted glass money jar (slightly blue-tinted frosted glass) with a white clay lid, about half full of chunky clay-style COINS. The coins must clearly read as money coins, not pills or candy: each coin has a raised outer rim and a finely ridged (milled) edge, some coins stacked in short piles, some lying tilted. Coins are white and royal blue, with exactly one orange coin on top. The coin faces are plain with no symbols.
> STYLE

### obj-shield
> Object: a frosted glass shield (privacy) with a soft blue glow inside, and a small glossy white clay padlock in its center with a tiny orange keyhole accent.
> STYLE

### obj-drive
> Object: a frosted glass folder with a rounded tab (meaning: your own private drive), and a glossy white document page sliding into it from above, with a small orange ribbon bookmark on the page. Royal blue inner layer of the folder. Not any company's logo, no triangle logo, no cloud brand.
> STYLE

### obj-chat
> Object: a rounded frosted glass speech bubble with a soft royal blue gradient inside (meaning: talk to your AI assistant), and a small glossy orange four-point sparkle star floating at its top right corner. Three small white clay dots inside the bubble.
> STYLE

### icon (source of all icon-*.png, apple-touch-icon, favicon)
> App icon artwork, 1024x1024 square. The WHOLE square is filled edge to edge with glossy royal blue (#2B5CFF): a soft vertical gradient (slightly lighter blue at the top, deeper blue at the bottom) and a subtle soft glassy highlight near the top. No rounded corners, no frame, no border, the blue reaches all four edges and corners. In the exact center a soft 3D white clay mark: one thick rounded checkmark whose long stroke rises upward to the right like a growth line, with one small warm orange (#FF8A3D) clay coin resting at the start of the check, bottom left. The mark is centered and occupies only about 45% of the width (lots of blue around it), gentle soft shadow under the mark. Minimal, Apple-like, premium. No text, no letters, no numbers, no logos.

Post-processing for the icon: shave 8 px off each edge of the raw render (its outer rows were slightly transparent), then resize. A 256-colour palette was tried to shrink the 512 icons and dropped: it bands the blue gradient.

## ai/ (logos of the AI apps on the "Paste the prompt" buttons)
claude.svg, chatgpt.svg, gemini.svg: the official marks as packaged by @lobehub/icons-static-svg 1.107.0 (MIT), unchanged (claude-color, openai, gemini-color). grokbot.webp (256) and grokbot-96.webp: the GrokBot face the owner supplied (src/grokbot-original.png), only resized. Used only to name where the prompt goes; the marks belong to Anthropic, OpenAI, Google and xAI.
