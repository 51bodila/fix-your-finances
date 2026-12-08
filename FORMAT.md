# The book: FORMAT v1

The book is one Google Doc called **My Finances** in the person's own Google Drive.
It is a journal: one line is one event. Claude and the app only ever **append lines at the end**.
Nobody rewrites, sorts or deletes old lines. A correction or a deletion is a new line too.
That way two writers can never break each other's data, and recording a coffee is one short line.

```
# My Finances (written by Claude and the app, format: fix-your-finances FORMAT v1)
profile | country=UA | currency=UAH | tax_country=UA | tax_reserve=5% | created=2026-12-08
account | id=mono | name=monobank black | type=card | currency=UAH
account | id=cash | name=Cash | type=cash | currency=UAH
category | id=food | name=Food | type=expense | limit=8000
category | id=cafe | name=Cafe | type=expense | limit=1500
category | id=salary | name=Salary | type=income
rule | match=coffee | category=cafe
goal | id=trip | name=Japan trip | target=60000 UAH | acc=savings | by=2027-06
balance | 2026-12-08 | account=mono | 12450.00 UAH | src=claude
op | 2026-12-08 18:20 | -4.00 EUR | coffee | cat=cafe | acc=cash | src=app | id=k3f9a2
op | 2026-12-08 19:05 | +1200.00 USD | client payment | cat=freelance | acc=mono | src=claude | id=p8x1c0
transfer | 2026-12-08 | 500.00 USDT | from=mono | to=bybit | src=claude | id=t2m7q4
trade | 2026-12-08 14:02 | BUY | BTC | 0.01 | price=90000 USDT | fee=0.9 USDT | acc=bybit | src=import | id=b5n3r8
pnl | 2026-12-08 | +120.00 USDT | BTCUSDT perp | fee=2.10 USDT | acc=bybit | class=futures | src=import | id=f4k2m1
rate | 2026-12-08 | EUR/UAH=48.10 | src=claude
fix | id=k3f9a2 | amount=-4.50 EUR
del | id=p8x1c0
summary | 2026-12 | written_by=app | at=2026-12-08T18:30 | lines=14 | currency=UAH | income=0.00 | spent=4.50 | net=-4.50 | tax_reserve=0.00 | left=9495.50
```

## Line shape

`type | field | field | ...`

- Fields are separated by ` | ` (space, pipe, space). A value never contains ` | ` (write `/` instead).
- Positional fields come first (date, amount, description...), then `key=value` fields in any order.
- Keys are lowercase ASCII. A key appears at most once per line.
- Lines starting with `#` are comments. Blank lines are ignored.
- Unknown types and unknown keys are kept and ignored, so newer writers never break older readers.
- Every writer ends every line with a newline (`\n`). One append can carry many lines.

## Values

| Value | Form | Examples |
|---|---|---|
| date | `YYYY-MM-DD`, optionally a space and `HH:MM` (24 h, the person's local time) | `2026-12-08`, `2026-12-08 18:20` |
| month | `YYYY-MM` | `2026-12` |
| amount | signed decimal with a dot, a space, then the currency. Minus = money out, plus = money in. No thousands separators | `-4.00 EUR`, `+1200 USD`, `0.01 BTC` |
| currency | ISO 4217 code or a crypto ticker, uppercase | `UAH`, `EUR`, `USD`, `GBP`, `INR`, `BTC`, `USDT` |
| id | 6 characters `[a-z0-9]`, unique in the book, random, never reused | `k3f9a2` |
| src | who wrote the line | `app`, `claude`, `bank`, `import` |
| percent | number with `%` | `5%`, `25%` |

## Types

### profile
`profile | country=UA | currency=UAH | tax_country=UA | tax_reserve=5% | created=2026-12-08`

| key | meaning |
|---|---|
| country | ISO 3166 alpha-2 of where the person lives |
| currency | main currency: every total is shown in it |
| tax_country | where taxes are paid (default: country) |
| tax_reserve | share of taxable income to set aside each month (Claude suggests it from `tax/<country>.md`) |
| name | first name or nickname for the greeting, only if the person gives it (optional) |
| tz | IANA time zone, e.g. `Europe/Kyiv` (optional) |
| lang | language for Claude's replies, e.g. `en`, `uk`, `ru` (optional) |
| created | date the book was created |

Later profile lines override earlier keys one by one.

### account
`account | id=mono | name=monobank black | type=card | currency=UAH`

`type`: `card`, `bank`, `cash`, `savings`, `exchange`, `broker`, `wallet`, `other`.
Optional: `bank=monobank`, `closed=yes`. Never write card or account numbers.
The same `id` again updates those keys.

### category
`category | id=food | name=Food | type=expense | limit=8000`

`type`: `expense` or `income`. `limit`: monthly limit in the profile currency (expense only, optional).
`taxable=no` on income that is not taxed (gifts, refunds, money from family). Default `yes`.
Optional `icon=` (one emoji). The same `id` again updates those keys.
There are no built-in categories: Claude builds them from the person's real life.

### budget
`budget | 2027-01 | cat=food | limit=7000`

A limit for one month only (the plan written by "close my month"). Wins over the category limit for that month.

### rule
`rule | match=coffee | category=cafe`

`match` is a case-insensitive word or phrase looked for in the description. Optional `acc=cash`.
For the same `match`, the later rule wins. Longer matches win over shorter ones.
`cat=` is accepted as a synonym of `category=`.

### goal
`goal | id=trip | name=Japan trip | target=60000 UAH | acc=savings | by=2027-06`

Something the person saves for. Progress = balance of the account `acc` (or, without `acc`, the sum of transfers with `goal=<id>`). `by` is optional. The same `id` again updates it; `done=yes` closes it.

### balance
`balance | 2026-12-08 | account=mono | 12450.00 UAH | src=claude`

The real balance of the account at the **end** of that day (every op of that day is included).
Today's balance = the last balance line + the ops dated after it. `acc=` is accepted as a synonym of `account=`.

### op
`op | 2026-12-08 18:20 | -4.00 EUR | coffee | cat=cafe | acc=cash | src=app | id=k3f9a2`

Positional: date, amount, description (free text). Keys: `cat`, `acc`, `src`, `id` (required), optional `bank_id` (the bank's own id), `note`.
One spend or one income. Minus = spent, plus = received.

### transfer
`transfer | 2026-12-08 | 500.00 USDT | from=mono | to=bybit | src=claude | id=t2m7q4`

Money moving between the person's own accounts: not income, not spending.
Optional `to_amount=19500.00 UAH` when the currency changes on the way, `fee=1.00 USDT`, `goal=trip`.

### trade
`trade | 2026-12-08 14:02 | BUY | BTC | 0.01 | price=90000 USDT | fee=0.9 USDT | acc=bybit | src=import | id=b5n3r8`

Positional: date, side (`BUY` or `SELL`), asset, quantity. Keys: `price` (per unit, with the quote currency), `fee` (with its currency), `acc`, `class` (`crypto`, `stock`, `fund`; default `crypto` on exchange and wallet accounts, `stock` on broker accounts), `id`.
Spot buys and sells. The engine matches lots first-in-first-out per asset.

### pnl
`pnl | 2026-12-08 | +120.00 USDT | BTCUSDT perp | fee=2.10 USDT | acc=bybit | class=futures | id=f4k2m1`

Realized result of futures, options or CFDs (no lots to match). Plus = profit.

### rate
`rate | 2026-12-08 | EUR/UAH=48.10 | src=claude`

A manual exchange rate for that day: 1 EUR = 48.10 UAH. It wins over the downloaded rate.

### fix
`fix | id=k3f9a2 | amount=-4.50 EUR`

Changes fields of the line with that id. Keys: `date`, `amount`, `desc`, `cat`, `acc`, `note`; for trades also `price`, `fee`, `qty`, `side`; for transfers `from`, `to`. If several fixes touch the same key, the last one wins.

### del
`del | id=p8x1c0`

Removes the line with that id from every total. It is final: to bring it back, write the line again with a new id.

### summary
`summary | 2026-12 | written_by=app | at=2026-12-08T18:30 | lines=412 | currency=UAH | income=... | spent=... | net=... | tax_reserve=... | left=... | c.food=6230.00 | c.cafe=880.00`

Month totals calculated by the engine, written by the app while it is open (when the month's totals change, at most once an hour, and on the first open of a new month). Amounts are in the profile currency. `c.<category>` = spent in that category.
`lines` = how many event lines the book had when the summary was written. If the book has more lines now, the summary is stale: Claude recalculates with the code tool, never in its head.

## How the engine reads the book

1. Strip a BOM, split on `\r\n` or `\n`, trim each line, skip blank and `#` lines.
2. **Markdown escapes.** Claude's Drive connector can return the doc as markdown (`\#`, `\_`, `\*`, `\[`...). The parser removes a backslash in front of any ASCII punctuation.
3. **Glued lines.** If a writer forgot the newline, two events stick together (`...id=k3f9a2op | 2026-...`). The parser splits before a known type word followed by ` | `.
4. All lines are read first, then `fix` and `del` are applied in book order (a fix can arrive before the line it fixes when two writers race).
5. **Duplicates.** A `src=bank` op and a manual op (`app` or `claude`) with the same amount and currency, dates at most 1 day apart, and the same account (or no account on the manual one) are one op: the bank line stays, it takes the manual category and description if it has none. Two lines with the same `bank_id` are one.
6. Money is held as integers in minor units (cents, kopecks; 8 decimals for crypto). No floating point arithmetic on money.
7. Currency conversion uses the rate of the line's date (or the nearest earlier day). Every converted total keeps its rate source and date.
8. Bad lines never stop the engine: they are listed as `unknown` with the reason, and everything else still counts.

## How to write to the book

- Append only. End every line with `\n`. Never rewrite, sort or delete earlier lines.
- New ids: random `[a-z0-9]{6}`, checked against the ids already in the book.
- Don't write empty keys. Don't write names of other people, card numbers, account numbers, keys or codes.
- `src=app` from the app, `src=claude` from Claude, `src=bank` from bank sync, `src=import` from a statement or CSV.
- **Claude (claude.ai, Claude app, Claude Code with Google connectors):**
  - create: Google Drive connector, create a file titled `My Finances` with the first lines as text content, content type `text/plain` (Drive turns it into a Google Doc);
  - append: Google Docs connector, batch update with one `insertText` request at `endOfSegmentLocation: {}` (the end of the body), text ending with `\n`;
  - read: Google Drive connector, read file content (plain text, cheaper than the Docs JSON).
  - Checked live on 2026-12-08: create, append (Latin and Cyrillic) and read all work.
- **The app:** Google Docs API `documents.batchUpdate` with the same `insertText` at `endOfSegmentLocation`; reads with Drive API `files.export` as `text/plain`.
