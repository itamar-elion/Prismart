# Prices

`packages/prices` reads what the chains publish by law, for the branches in Jerusalem. It needs nothing but Node.

```
npm run prices -- osherad ramilevy carrefour shufersal --limit 1 --keep
```

That reads one branch of each and says what it found. `--keep` leaves the files and a report in `data/`, which git
ignores. Nothing is written to the database without `--save`. `npm run prices -- --help` lists the chains.

- Portals change without notice. A chain or a branch that fails is reported, and what was saved for it before stays.
- Files can be missing at night, while they are replaced. Run in the morning.
- Some chains list their branches for only part of the day (an old log shows Rami Levy near 20:05, Osher Ad near
  08:05). Until the list is up, `packages/prices/src/known-branches.json` stands in for it; `--branches` prints it.
- Clubs and cards are kept with each promotion. Coupons, gifts of another product and deals by weight are left out.

## Where the daily job runs: open

Cloudflare's free plan gives a Worker 10 ms of processor time, for a Workflow step too. Reading one branch takes more
than that. The job can run on a paid Workers plan, or somewhere else that can reach the portals.

Tried from GitHub on 2026-12-24: publishedprices, Shufersal and Bina answer. Carrefour's portal does not accept the
connection, probably because it is not from Israel. A push to a branch named `try-prices/...` runs it again; so does
the Run workflow button once the workflow is on the default branch.
