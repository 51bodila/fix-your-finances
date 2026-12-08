# Fix your finances

Claude becomes your personal accountant. You type "coffee 4" or drop in a bank statement. Claude writes it into a book that lives in your own Google Drive. An icon on your home screen shows the dashboard: where the money went, what is left, and roughly how much tax to set aside.

Works in any country. No sign-up. Free, apart from your Claude subscription.

Site and demo: https://ai-bookkeeping.fullist.dev

## Three steps

1. Paste the prompt. Paste this into Claude. It will ask a few short questions (or read your statements) and set up your book.

   ```
   Be my accountant. Read https://ai-bookkeeping.fullist.dev/start.md and follow it step by step.
   ```

2. Install the dashboard. Open https://ai-bookkeeping.fullist.dev/app on your phone and add it to your home screen. On iPhone: Share, then Add to Home Screen. Do this first, then open the icon and connect Google Drive.
3. Just type "coffee 4". In Claude or in the app. It is the same book.

Once a month say "close my month". Once a year say "taxes for the year".

## Privacy

We store nothing. No accounts. Your data lives in your Google Drive and on your device. Open source.

There is no server of ours that sees your money, and no analytics in the app. Claude only reads and writes the one Google Doc called "My Finances". Never paste passwords, card numbers or codes into a chat. The monobank key, if you use it, goes only into the app.

## How it works

The book is one Google Doc, one line per event (`op | 2026-12-08 | -4.00 EUR | coffee | cat=cafe ...`). Claude understands your words, sorts spending into categories built from your own life, and reads statements. Code does the math (totals, balances, FIFO for trades, tax estimates), so the numbers stay right even on a small model. The format is in [FORMAT.md](FORMAT.md).

## Honest limits

- Only monobank (and later US banks through SimpleFIN) sync by themselves. Revolut, PrivatBank and most European banks: send a statement once a month.
- Apple Pay on an iPhone cannot write into the home-screen icon. The card arrives through a connected bank, or you type it.
- Taxes are an estimate by your country's rules, not tax advice. Rates we could not check on an official page are marked "not verified".
- This is not financial advice. No promises about returns.
- Cash goes in by hand. It takes three seconds.
- Needs the Google Drive and Google Docs connectors in Claude. Which plans have them is not fully confirmed: see [prompts/connectors.md](prompts/connectors.md). Without them there is a copy-and-paste path.

## Repo map

| Path | What |
|---|---|
| `START.md` | what Claude does on the first run |
| `RULES.md` | daily rules, "close my month", yearly taxes |
| `FORMAT.md` | the book format |
| `skill/SKILL.md` | skill for claude.ai and Claude Code |
| `prompts/` | the prompt, statement, month, tax and project texts; connector notes; the totals snippet |
| `tax/` | tax notes per country: US, UK, DE, UA, IN, BG |
| `engine/` | the math, shared by the app and the tools |
| `app/`, `site/` | the dashboard and the site |
| `demo/` | demo books of made-up people |
| `docs/`, `DECISIONS.md`, `CHANGELOG.md`, `VERSION` | contract, why we chose what, history |

## Develop

```
node --test engine/test/
node scripts/dev.mjs
```

## License

MIT
