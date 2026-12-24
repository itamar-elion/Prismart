@CONTRIBUTING.md

## For Claude

- Before starting work: `git fetch`, and start a new branch from an up-to-date `dev`, named as in CONTRIBUTING.md.
  Finish with a pull request into `dev`. Never commit to `dev` or `main` directly.
- Merging, releases, deploys, changes to a live database and secrets on a live service each wait for the user's
  go-ahead, for that one time.
- Every pull request moves the app's version. Only the user moves its first number.
- Read the exact versioned docs of the Expo SDK in use before writing app code.
- Everything on screen is Hebrew, right to left: styles use start/end, never left/right.
- The plan and what "done" means for each step: `docs/TASKS.md`.
