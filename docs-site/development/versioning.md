# Versioning & releases

Server and web always ship together in the same image, so they share **a
single version number**. The source of truth is the `VERSION` file at the
root; `scripts/release.mjs` propagates it to every other place that needs it:

| File | Purpose |
| --- | --- |
| `VERSION` | Source of truth. CI reads it to check the tag |
| `package.json`, `apps/*/package.json`, `package-lock.json` | npm `version` field |
| `apps/server/src/version.ts` | Returned by `/api/health` |
| `apps/web/src/lib/version.ts` | Shown in the sidebar (and in Settings on mobile) |

None of them is edited by hand.

## What the number means

[Semantic Versioning](https://semver.org/): `MAJOR.MINOR.PATCH`.

While we are on **0.x**, a breaking change bumps the *minor*, not the
*major* — SemVer 0.x promises no stability. The jump to **1.0.0** is reserved
for a stable public launch and is done by hand.

## Commit message format

The changelog is generated from the commits, so they need a prefix a machine
can read: [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/).
The description is short, in the imperative mood:

```
feat(immich): add "on this day" collections
fix(pull): queue photos sent while the frame is asleep
docs: document the release process
chore(deps): bump vite to 8
```

The scope in parentheses is optional.

| Prefix | Changelog section | Bumps the version |
| --- | --- | --- |
| `feat` | Added | minor (0.3.0 → 0.4.0) |
| `fix` | Fixed | patch (0.3.0 → 0.3.1) |
| `perf` | Performance | patch |
| `refactor` | Changed | patch |
| `docs` | Documentation | no |
| `chore`, `build`, `ci`, `test`, `style` | Maintenance | no |
| `revert` | Reverted | patch |

For a breaking change, add `!` before the colon (`feat(api)!: ...`) or a
`BREAKING CHANGE:` line in the body.

A commit that doesn't follow the format **doesn't appear in the changelog**.
That is what automatically drops the merge commits created when accepting a
pull request.

## The workflow

A tag **is not a branch**: it's a label pinned to one specific commit. Nobody
works on it or merges it. It goes at the end, not the beginning.

Day-to-day work doesn't change: branches from `main` and pull requests. There
is only one extra step, and only when you want to publish.

```
main    --*--------*------------*----------*-----
          |        ^            ^          ^
          |      merge        merge      release
          |                              (tag v0.4.0)
          +--o--o--+
         your branch
```

1. Branch from `main` (`feat/blurred-border`).
2. Commit using the format above (`feat: ...`, `fix: ...`).
3. Open a pull request and merge it into `main`.
4. Repeat 1-3 as often as you like.
5. When what has accumulated deserves a release, from `main`:
   `node scripts/release.mjs`.

**A tag isn't "an improvement", it's "a release"**, and it can group several
merged branches: you can merge four branches over two weeks and publish a
single `v0.4.0` that includes them all. The changelog lists them all, grouped
by type.

The maintainer decides when there is a release. Nothing is published
automatically, and even after running the script, the commit and tag stay
local until you `push` -- until then GitHub knows nothing and it can be undone
with no consequences.

Merges to `main` publish no image: only releases reach the registry. Every
pull request builds the Docker image without pushing it, and it can only be
merged once the tests and that build pass.

## Cutting a release

Before cutting it, **check the documentation is up to date** with what the
release brings: go through the commits since the last tag
(`git log $(git describe --tags --abbrev=0)..HEAD`) and make sure every new
feature, renamed setting or changed flow is reflected in these docs and the
README, and that the screenshots still match the UI. If anything is out of
date, update it in a `docs:` pull request and merge it first, so the docs ship
with the release.

Then, from `main`, with everything merged and no pending changes:

```bash
node scripts/release.mjs
```

The script checks the repository is clean, that you are on `main` and that it
matches `origin/main`; computes the next version from the commits since the
last tag; updates the version files; adds the new section to `CHANGELOG.md`;
**shows you the diff and waits for confirmation**; and creates the
`chore(release): vX.Y.Z` commit and the tag.

To force a specific number (for example the jump to 1.0.0):

```bash
node scripts/release.mjs 1.0.0
```

**The script doesn't push, on purpose.** Publishing is a deliberate act,
because the tag triggers the release build. Once reviewed:

```bash
git push origin main --follow-tags
```

To back out before pushing:

```bash
git tag -d vX.Y.Z
git reset --hard HEAD~1
```

## What GitHub does when the tag arrives

1. **`check-version`** fails the release workflow if the tag doesn't match `VERSION`.
   It's the safety net against tagging without bumping the version.
2. **`test`** builds both apps and runs the test suite.
3. **`build-image`** builds and publishes the image as `:vX.Y.Z` **and**
   `:latest` in `ghcr.io/yayitazale/eink-hub`, and also in
   `registry.gitlab.com/yayitazale/eink-hub` for installs from before the move
   to GitHub.
4. **`trivy-image`** scans that same image (informational, never blocks).
5. **`release`** creates the entry in GitHub's *Releases* tab, with the image and this version's section of `CHANGELOG.md` as its notes (`scripts/release-notes.mjs`). The hub's update notice links there.

Pushes to `main` without a tag only run the tests.
**Images, and `:latest`, only move when a tag is published**, so whoever
deploys by pulling `:latest` gets deliberately released versions and not
every merge.

Tags also rebuild this website on GitHub Pages (the `pages` job): the latest release at the
root and older releases under `/vX.Y.Z/`. Docs merged to `main` go live with
the next release, which can be a docs-only one; pull requests still check
the docs build (`docs-build`).

Pull requests run `commit-messages`, `test`, `npm-audit` and `docker-build` (plus `docs-build` when they touch
the docs or examples); they never publish an image.

## The changelog

`CHANGELOG.md` follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/)
and is generated by [git-cliff](https://git-cliff.org) using `cliff.toml`. The
script **inserts** the new section above the previous ones without
regenerating the rest, so what has already been published — including the
hand-written `0.1.0` entry — never changes.

Notes that commit messages can't carry (upgrade steps, removed settings) go by
hand under `## [Unreleased]` at the top. On release the script moves them into
the new version's section, after the generated entries.

Nothing needs installing: the script calls `npx git-cliff@2`.

### Contributor credits

git-cliff asks GitHub who wrote each commit. Entries by anyone other than the
maintainer end with `by @user`, and people whose first pull request is in the
release are listed under **New contributors**. Bots aren't credited, and
neither is the `claude` account, which GitHub gives to commits written by
Claude Code (author `noreply@anthropic.com`). In
`CHANGELOG.md` the mentions are links; on the GitHub Release they become plain
`@user` mentions, so GitHub shows the contributors with their avatars.

That lookup needs a token: `scripts/release.mjs` uses `GITHUB_TOKEN` if it is
set, otherwise `gh auth token`, and stops if there is neither (run
`gh auth login`).

Pull requests are merged with a merge commit, so their commits reach `main`
unchanged, and one that isn't a Conventional Commit would be missing from the
changelog. The `commit-messages` PR check (`scripts/check-commits.mjs`)
rejects them; the contributor rewords and force-pushes.

The workflows live in `.github/workflows/`: `ci.yml` (pull requests and
`main`), `docs.yml` (docs build on pull requests), `release.yml` (tags) and
`mirror-gitlab.yml`, which pushes every branch and tag to the read-only mirror
at [gitlab.com/yayitazale/eink-hub](https://gitlab.com/yayitazale/eink-hub).
