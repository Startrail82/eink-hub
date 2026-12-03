# Fork features (deploy branch)

The `deploy` branch of this fork combines the features below on top of the upstream release.
Since v0.11.0 every feature so far is merged upstream: `deploy` is upstream plus the fork files (this file, `compose.yaml`, `apps/web/src/lib/fork.ts`).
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
| FR10 | Canvas resolution follows the chosen or detected panel size (28.5" no longer stays 1200x1600) | `fix/canvas-resolution-from-size` |

When a feature is merged into `deploy`, raise `FORK_FEATURE` in `apps/web/src/lib/fork.ts`.
Changes are always made in the feature branch first and then merged into `deploy`, never directly in `deploy`.

## Working agreement

- Every fix and feature is applied cumulatively to `deploy`, so all additions stay usable whatever the maintainer does with the upstream PRs.
- Each feature also gets its own branch, based on `upstream/main`, and its own PR for the maintainer. Never mix features in one upstream PR.

## Database migrations

Never add a database migration that only exists in `deploy`. Migrations are numbered, and a
database that ran a fork-only migration under a number upstream later uses for another one skips
the upstream migration: the column is missing and every pull answers 500
(`no such column`). This happened with `show_weather` (upstream v15) after the dropped weather bar
had used v15. A new migration belongs in the feature branch, based on `upstream/main`, so the number
is the one the pull request gets.

Check a database before a rollout: `PRAGMA user_version` and `PRAGMA table_info(<table>)`. A missing
column that upstream's migration adds can be added by hand with the same `ALTER TABLE`.
