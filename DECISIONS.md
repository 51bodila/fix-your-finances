# Decisions

Choices made while building, with the reason. Newest at the bottom.

## 2026-12-08

1. **Step 0: the book is a Google Doc, both sides only append (option 1 of 3).** Checked live through the Google Drive and Google Docs connectors: creating a file with `text/plain` content makes a Google Doc; appending with `insertText` at `endOfSegmentLocation` works for Latin and Cyrillic; reading works. The Drive connector cannot rewrite file content (it only edits metadata), so option 2 (rewrite a text file) is not possible anyway. Not checked: the Free plan and the mobile Claude app (researched in `prompts/connectors.md`).
2. **Reading quirks are handled by the parser, not by writers.** Drive's read returns markdown-ish text (`\#`, blank lines between paragraphs). The parser removes backslash escapes, skips blank lines and splits glued lines.
3. **The site is the app.** The owner asked (8 Dec) for the site to be the dashboard with a left rail Dashboard / Home / Settings; Home carries what the landing page would say (privacy, how it works, the prompt). `/app` redirects to `/?install=1` because Claude's message points people there.
4. **One dashboard design first, colour themes later.** The owner's message overrides "2-3 concepts first" in the context file: one structure now in the style of his reference shots, more themes only via tokens.
5. **Vanilla ES modules, no React, no bundler.** The engine must run unchanged in the browser and Node; the repo should stay easy to read. The Liquid Glass look is done in CSS following the apple-design and glisse skills, not with the glisse React library.
6. **Exchange rates.** ECB rates have no UAH and no crypto, so the app uses a free daily source that has both, caches it on the device, and shows the source and date. `rate` lines in the book win over downloaded rates. The demo books carry their own `rate` lines so the demo works offline.
7. **Tax set-aside per month = `tax_reserve` share from the profile.** Claude suggests the share from `tax/<country>.md` during onboarding; the engine adds the estimated tax on realized trading gains. A full income-tax calculator per country is out of scope for v1.
8. **Stablecoins are treated like currencies** (USDT, USDC), not as assets with lots. Spending or swapping a stablecoin is not a taxable disposal in the engine.
9. **FIFO for every country.** The UK uses share pooling and same-day/30-day rules, the US allows specific identification: the tax notes say FIFO is an approximation.
10. **New `goal` line type** added to FORMAT v1: onboarding asks for a goal and the dashboard shows goals as jars.
11. **No analytics in the app.** "We store nothing" must be literally true.
12. **Work was split by file ownership** (engine and instructions / site and app), one owner per file, and every module was reviewed by someone who didn't write it. Tax research ran two countries at a time.
13. **The old `privacy/fix-finances/CONTEXT.md`** (an earlier draft with a custom connector) is ignored; the newer context from Downloads is the source.
14. **Demo person:** Alex, a fictional US freelance designer; the portrait is AI-generated (no real person). Real users pick their own photo in Settings; it stays on the device.
