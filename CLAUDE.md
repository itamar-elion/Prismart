@CONTRIBUTING.md

## For Claude

- Before starting work: `git fetch`, and start a new branch from an up-to-date `dev`, named as in CONTRIBUTING.md.
  Finish with a pull request into `dev`. Never commit to `dev` or `main` directly.
- Merging a checked pull request into `dev` doesn't need asking; say afterwards what went in.
- Merging into `main`, releases, deploys, changes to a live database and secrets on a live service each wait for the
  user's go-ahead, for that one time.
- The Worker runs in the Cloudflare account of the resto-poc project. Before anything is created or deployed,
  `npx wrangler whoami` must show the account named in `worker/wrangler.toml`.
- Read the exact versioned docs of the Expo SDK in use before writing app code.
- Everything on screen is Hebrew, right to left: styles use start/end, never left/right.
- The plan and what "done" means for each step: `docs/TASKS.md`.
- Don't start a preview or a build unless the user asks for one: be sparing with them.
