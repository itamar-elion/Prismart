# Prices

`packages/prices` reads what the chains publish by law, for the branches in Jerusalem. It needs nothing but Node.

```
npm run prices -- osherad ramilevy carrefour shufersal --limit 1 --keep
```

That reads one branch of each and says what it found. `--keep` leaves the files and a report in `data/`, which git
ignores. Nothing is written to the database without `--save`. `npm run prices -- --help` lists the chains.

- Portals change without notice. A chain or a branch that fails is reported, and what was saved for it before stays.
- Files can be missing at night, while they are replaced. Run in the morning.
- Rami Levy and Osher Ad put a list of their branches up only now and then. Without a list their price files cannot be
  matched to Jerusalem branches. Rami Levy's was there on Tuesday 2026-12-29 at 17:07 (its name says 16:49), and at no
  look since Thursday 2026-12-24 at 18:08; its Jerusalem branches are in `packages/prices/src/known-branches.json`,
  which stands in for the list. Osher Ad's file has been up since Sunday 2026-12-27, but with nothing in it, so that
  chain is not read yet. `npm run prices:lists` looks for both once and keeps what it finds in `data/lists`, which goes
  before `known-branches.json`. `log.txt` there says when it looked and what it saw.
- Super-Pharm's portal answers a computer in Israel (checked 2026-12-29 from the owner's), and sends one elsewhere a page
  that checks for a browser. That is reported as a failure and not got around. Its files come in pages, the newest first.
- Which chains must publish is on [the consumer authority's list](https://www.gov.il/he/pages/cpfta_prices_regulations).
  On 2026-12-29 Max Stock, Zol Stock and Lior Adika were not on it. Their prices come only from receipts
  (`docs/TASKS.md`, part 9).
- Clubs and cards are kept with each promotion. Coupons, gifts of another product and deals by weight are left out.

## Every day, on a computer at home

Until further notice the prices are updated from the owner's Windows computer, which every portal answers.

```
npm run prices:setup
```

It asks for the Supabase secret key (dashboard, Project Settings, API Keys, Secret keys), keeps it in `.env.local`,
which git ignores, and adds a task named "Prismart prices" to Windows: every day at 08:30 and 20:30. A run that was
missed because the computer was off starts when it is on again. It then runs once. `data/report.txt` says what the last
run found, and `npm run prices:stop` removes the task.

A second task, "Prismart branch lists", runs `npm run prices:lists` seven minutes past every hour. When both lists were
found it removes itself, and the next daily run reads both chains. Both tasks run the code that is in this folder, so
keep it on `dev`.

## The daily job on Cloudflare: the design, for later

Measured on 2026-12-24, from GitHub: 75 Jerusalem branches, 337,000 prices and 46,000 promotions in under three minutes,
nearly all of it waiting. Reading took 8.7 seconds of processor time, about 0.12 for a branch.

- **Plan:** Workers Paid, 5 dollars a month for the account. The free plan allows 10 ms of processor time a run, a tenth
  of one branch. The paid plan includes 30 million ms a month; this needs about 0.3 million.
- **Start:** a Cron Trigger in the morning starts a Workflow. Others look for the branch lists of Rami Levy and Osher
  Ad, at hours still to be found; a list is then remembered in the database instead of `known-branches.json`. Cron times
  are in UTC.
- **Work:** one step lists a chain's files, then one step for each branch downloads, reads and saves it. A step that fails
  is tried again alone. One file at a time: the largest seen is 9.2 MB unpacked, and a Worker has 128 MB.
- **Skip what is known:** a branch whose file name was already saved is not read again.
- **Save:** `save_branch_prices` in one call. Only prices that changed are written.
- **Secret:** the Supabase secret key, as a Worker secret. Never in git or the app.
- **Tell:** a branch that has not been updated for two days is shown as old in the app, and is not recommended.

**Open: Carrefour.** Its portal answers from a home in Israel (checked: 147 branches, four of them in Jerusalem) and not
from GitHub. Cloudflare can run a Worker near Tel Aviv (`"placement": { "region": "aws:il-central-1" }`; a cron run is not
placed, so it has to call the Worker through a service binding), but whether the portal then answers has to be tried with
one small Worker. If it does not: a computer in Israel runs `npm run prices -- carrefour --save` once a day.
