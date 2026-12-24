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

- Start from an up-to-date `dev`. One topic per branch, small enough to review in one sitting.
- Names are lowercase with hyphens.
- A branch dies when it is merged. The next piece of work starts from `dev` under a new name.

## Versions

Once the app exists, `expo.version` in `mobile/app.json` goes up in every pull request into `dev`, counted from
`dev`'s version at the time it merges:

- a small change moves the third number: `0.1.1` → `0.1.2`;
- a large one moves the second and starts the third again at 1: `0.1.2` → `0.2.1`;
- the first number moves only when the owner says so.

## Commits

A short subject in the imperative, in English ("Keep the list usable offline"), then a body saying why if it isn't
obvious.

## Pull requests (including your own)

1. Run the checks from the repository root: `npm run check` (it arrives with the first code).
2. Push the branch and open a pull request into `dev`. The template asks what changed, how it was checked, and what
   publishing it needs.
3. Read the diff before merging, as if someone else had written it.
4. The owner approves. Then **squash and merge**, and delete the branch.

## Secrets

Never commit keys or `.env` files, and never put a secret in a pull request or a chat.

- On a computer: `.dev.vars` for the Worker and `.env.local` for the app. Git ignores both.
- In git: only the names, without values, in `.dev.vars.example` and `.env.example`.
- On the live Worker: `npx wrangler secret put <NAME>`.
- The app is public to whoever installs it, so it may hold only Supabase's publishable key. The secret key, which
  bypasses row level security, belongs to the Worker alone.
- If a secret reaches git, replace it at the service first. Deleting the commit is not enough.
