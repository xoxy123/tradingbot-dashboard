# Trading bot dashboard

https://xoxy123.github.io/tradingbot-dashboard/

Shows how much a small private trading bot has earned: profit so far, today and per day, its latest trades, what it holds
now, and how much is left before it may use real money. Until then it practises with pretend money, and the page says so.

## The numbers are locked

This repository is public, the numbers are not. A sender on the owner's Mac packs them every five minutes, locks them with
an access code (AES-256-GCM) and puts the locked file `live.bin` on the branch `data`. That branch always holds one commit
with one file. The page opens the file in the browser. The code stays in that browser and this page never sends it anywhere.

What that does not cover:

- GitHub keeps the older locked files too. If the code gets out, delete the repository and make it again, with a new code.
- GitHub shows when the file was last replaced, so anyone can see when the Mac is on.
- The owner's other pages under `xoxy123.github.io` share the browser's storage with this one and could read the code there.
- Older versions of the page stay in the history of `main`, with the words they had then.

The page can only show. It has no key to any account and cannot trade.

To open it on another device, press **Phone** on a device where it is already open and scan the square. Anyone who has the
code can see the numbers, so share it only with people who may.

## Files

| File | What it does |
| --- | --- |
| `index.html`, `app.mjs`, `style.css` | The page |
| `numbers.mjs` | Which part of the diary belongs to 24 hours, 7 days and so on |
| `charts.mjs` | The charts |
| `lock.mjs` | Fetches and opens the locked numbers |
| `qr.mjs` | Draws the square for the phone |
| `feedback.mjs`, `healthy.mjs`, `extras.css` | The Feedback and Healthy pages, saved in the browser only |
| `switch.mjs` | The list of the owner's other dashboards |
| `tests/` | `node --test tests/*.test.mjs` |

Pages publishes the branch `main` as it is. There is nothing to build. The typeface is DM Sans, see `dmsans-license.txt`.
