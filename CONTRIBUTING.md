# How work gets into this repository

## Branches

`dev` is the main line and should always build. `main` holds what was released. Nothing is committed to either
directly: every change comes in through a pull request.

| Branch | For | Example |
|---|---|---|
| `feature/<name>` | something new | `feature/shared-list` |
| `fix/<name>` | a bug | `fix/missing-prices` |
| `chore/<name>` | tooling, dependencies | `chore/type-check` |
| `docs/<name>` | documentation only | `docs/price-files` |
| `release/0.X.Y` | a version while it is tested | `release/0.1.2` |

- Start from an up-to-date `dev`. One topic per branch, small enough to review in one sitting.
- Names are lowercase with hyphens.
- A branch dies when it is merged. The next piece of work starts from `dev` under a new name.

## Versions

The number, `0.X.Y`, moves only when a version is released, not in every pull request.

- Y goes up by one for an ordinary release: `0.1.1` → `0.1.2`. Most releases are this.
- X goes up by one only for a real step in what the app can do, such as finishing one of the parts in
  `docs/TASKS.md`: `0.1.4` → `0.2.0`.
- The first number moves only when the owner says so.

A release starts from `dev` as `release/0.X.Y`. Only fixes go in while it is tested. The owner approves its merge into
`main` and its publishing; then it is tagged `v0.X.Y` and `main` is merged back into `dev`.

## Commits

A short subject in the imperative, in English ("Keep the list usable offline"), then a body saying why if it isn't
obvious.

## Pull requests (including your own)

1. Run the checks from the repository root: `npm run check` (it arrives with the first code).
2. Push the branch and open a pull request into `dev`. The template asks what changed, how it was checked, and what
   publishing it needs.
3. Read the diff before merging, as if someone else had written it.
4. **Into `dev`**: Claude may squash and merge it once the checks passed and the change was tried, and says afterwards
   what went in. **Into `main`**: only after the owner approves, with a merge commit.

## Secrets

Never commit keys or `.env` files, and never put a secret in a pull request or a chat.

- On a computer: `.dev.vars` for the Worker and `.env.local` for the app. Git ignores both.
- In git: only the names, without values, in `.dev.vars.example` and `.env.example`.
- On the live Worker: `npx wrangler secret put <NAME>`.
- The app is public to whoever installs it, so it may hold only Supabase's publishable key. The secret key, which
  bypasses row level security, belongs to the Worker alone.
- If a secret reaches git, replace it at the service first. Deleting the commit is not enough.
