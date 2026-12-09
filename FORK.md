# Fork features (deploy branch)

The `deploy` branch of this fork combines the features below on top of the upstream release.
`deploy` is the latest upstream (v1.0.0 and later) plus the fork files (this file, `compose.yaml`, `apps/web/src/lib/fork.ts`); every feature so far is merged upstream.
The version in the bottom left shows `FR<n>`: the highest feature number included.

| FR | Feature | Branch |
| --- | --- | --- |
| FR1 | Photo location in the Immich caption (merged upstream) | `feat/photo-location` |
| FR2 | AI image collections (merged upstream) | `feat/ai-collections` |
| FR3 | Several schedules per Canvas, with a weekly overview (merged upstream) | `feat/multiple-schedules` |
| FR4 | Weather as a source, behind a provider interface (merged upstream) | `feat/weather` (branch deleted) |
| FR5 | Weather bar on weather pictures (dropped: upstream has the weather label on photos) | branch deleted |
| FR6 | Weather of a later hour (dropped: upstream has the hours-ahead setting) | branch deleted |
| FR7 | Negative prompt per ComfyUI collection (merged upstream, v0.11.0) | `feat/ai-negative-prompt` (branch deleted) |
| FR8 | Random choices in prompts (merged upstream, v0.11.0) | `feat/ai-random-choice` (branch deleted) |
| FR9 | Only pick pictures that suit the Canvas (merged upstream) | `feat/match-orientation` |
| FR10 | Canvas resolution follows the chosen or detected panel size (merged upstream; the maintainer's own implementation in PR #50 replaced the fork version) | `fix/canvas-resolution-from-size` (branch deleted) |
| FR11 | One interface for dynamic sources (`Source` with `fill` and `browse`), and its developer guide (merged upstream, #53) | `refactor/dynamic-source-interface` (branch deleted) |
| FR12 | Collections for your own pictures, Sources page for Immich and AI (dropped: the maintainer chose a single Collections menu, see FR14) | branch deleted |
| FR13 | Weather report as a dynamic source, first version (replaced by FR15) | branch rewritten |
| FR14 | Uploads as a source, hand-picked and automatic collections, menu "Collections" (merged upstream, #54, v1.0.0) | `feat/uploads-as-source` |
| FR15 | Weather report source, settings in Settings > Photo sources and a card in New collection (merged upstream, #72, step 3 of issue #52 / #66) | `feat/weather-report-source` |

When a feature is merged into `deploy`, raise `FORK_FEATURE` in `apps/web/src/lib/fork.ts`.
Changes are always made in the feature branch first and then merged into `deploy`, never directly in `deploy`.

## Working agreement

Goal: smooth flow with as little manual work as possible for the owner. Claude does the git and PR work end to end.

For every fix or feature:

1. Make it in its own branch with a clear, descriptive name (`fix/canvas-resolution-from-size`, `feat/weather-bar`): the Conventional Commit type, a slash, and what it does in a few words. Never a random or generated name or code. Base it on the latest upstream release tag (`git fetch upstream --tags`), one feature per branch.
2. Check it: `npm test`, `npm run build`, and `node scripts/check-commits.mjs <base>..HEAD`. Every commit in the branch is a Conventional Commit (`fix(scope): ...`), because the upstream `commit-messages` check rejects anything else.
3. Push the branch to the fork and open the PR for the maintainer (head `Startrail82:<branch>`, base `yayitazale:main`), filled in from the upstream PR template. If the branch no longer merges cleanly into upstream `main`, merge `upstream/main` into it.
4. Merge the same branch into `deploy` right away, so the owner's own server always runs the latest upstream release plus all own work. When upstream publishes a new release, merge it into `deploy` as well. Raise `FORK_FEATURE` in `apps/web/src/lib/fork.ts` and add a row to the table above.
5. Merges into `deploy` are normal merges (no force-push). Never rewrite `deploy`.
6. Tell the owner what was done and what is left. Only what a session cannot do is left to the owner.

Known limits of a Claude session: it cannot push to or open PRs in `yayitazale/eink-hub` when the fork is attached (same repository name), and it cannot delete remote branches. For the upstream PR, start a session with `yayitazale/eink-hub` as source, or open the compare link by hand.

## Database migrations

Never add a database migration that only exists in `deploy`. Migrations are numbered, and a
database that ran a fork-only migration under a number upstream later uses for another one skips
the upstream migration: the column is missing and every pull answers 500
(`no such column`). This happened with `show_weather` (upstream v15) after the dropped weather bar
had used v15. A new migration belongs in the feature branch, based on `upstream/main`, so the number
is the one the pull request gets.

Check a database before a rollout: `PRAGMA user_version` and `PRAGMA table_info(<table>)`. A missing
column that upstream's migration adds can be added by hand with the same `ALTER TABLE`.
