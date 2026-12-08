# Contributing

Bug reports, ideas and pull requests are welcome. This page covers what you need to send a change; [CONTRIBUTING.md](https://github.com/yayitazale/eink-hub/blob/main/CONTRIBUTING.md) in the repository says the same in short.

## Report a bug or suggest an idea

Open an [issue](https://github.com/yayitazale/eink-hub/issues). For a bug, include the hub version (at the bottom of the sidebar, or `GET /api/health`), the frame model and firmware, whether it is a push or pull frame, and the relevant container logs (`docker compose logs eink-hub`).

For a larger change, opening an issue first lets us agree on the approach before you spend time on it.

## Send a pull request

1. Fork the repository and create a branch from `main`, named after the change: `feat/blurred-border`, `fix/pull-queue`, `docs/immich-setup`.
2. Keep the pull request to one thing. Small ones are reviewed and merged much faster.
3. Write your commit messages, and the pull request title, as [Conventional Commits](#commit-messages).
4. Check that `npm run build` and `npm test` pass.
5. Open the pull request against `main`. Say what it changes and why, and how you tested it: on which frame model, or with a Virtual frame or the `fake-frame` simulator.

Don't change version numbers or edit `CHANGELOG.md`: that happens when we cut a release.

### What the pull request checks

Every pull request runs these checks, and all must pass before it can be merged:

- `commit-messages`: every commit follows the format below.
- `test`: both apps build and the test suite passes.
- `npm-audit`: no known vulnerable dependencies.
- `docker-build`: the Docker image builds (it is not published).
- `docs-build`, when you touch the docs: this website builds.

## Commit messages

The changelog is generated from the commits, so each one needs a prefix a machine can read: [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/). Keep the description short, in the imperative mood. The scope in parentheses is optional.

```
feat(immich): add "on this day" collections
fix(pull): queue photos sent while the frame is asleep
docs: explain the Immich setup
```

| Prefix | Use it for | Changelog section |
| --- | --- | --- |
| `feat` | A new feature | Added |
| `fix` | A bug fix | Fixed |
| `perf` | A speed improvement | Performance |
| `refactor` | A change that keeps the behaviour | Changed |
| `docs` | Documentation only | Documentation |
| `chore`, `build`, `ci`, `test`, `style` | Tooling, dependencies, tests | Maintenance |
| `revert` | Undoing an earlier commit | Reverted |

For a breaking change, add `!` before the colon (`feat(api)!: …`) or a `BREAKING CHANGE:` line in the body, and explain in the pull request what users have to do.

Pull requests are merged with a merge commit, so your commits reach `main` as you wrote them. A commit that doesn't follow the format would be left out of the changelog, so the `commit-messages` check rejects it; reword it (`git rebase -i`) and force-push your branch.

Each of your commits appears in the changelog with `by @you`, and your first merged pull request is listed under **New contributors**.

## Run it locally

You need Node 22.

```bash
npm ci
npm run dev:server          # API on :8080 (tsx watch, data in apps/server/data)
npm run dev:web             # UI on :5173, proxies /api to :8080
npm run fake-frame          # simulated BLOOMIN8 on :8090 (add it as 127.0.0.1:8090)
npm test                    # vitest
npm run build               # type-check and build both apps
```

No hardware? Add a **Virtual frame** in the UI and open its kiosk link (on :8080, or through the dev UI's proxy), or run the `fake-frame` simulator above to try BLOOMIN8 behaviour such as sleep and Bluetooth wake.

To build and run the Docker image from your checkout:

```bash
cp docker-compose.override.yml.example docker-compose.override.yml
docker compose up -d --build
```

This website lives in `docs-site/` (VitePress):

```bash
cd docs-site && npm install && npm run dev
```

## Code style and translations

Match the surrounding code: TypeScript everywhere, small modules, and comments that explain *why* rather than *what*.

UI text goes through `apps/web/src/i18n`, and API messages through `apps/server/src/i18n.ts` and `apps/server/src/locales`. Add every new key to every language; if you can't translate one, copy the English text and say so in the pull request. `npm test` checks that every language has every key, the same `{placeholders}` and the plural forms it needs.

English, Spanish and Basque are written by hand. The other languages were machine-translated and haven't been reviewed by native speakers, so corrections are very welcome. To add a language, see [CONTRIBUTING.md](https://github.com/yayitazale/eink-hub/blob/main/CONTRIBUTING.md#languages).

## Adding a new kind of frame

Everything brand-specific sits behind a driver in `apps/server/src/device/drivers/`:

| File | What it is |
| --- | --- |
| `types.ts` | The `FrameDriver` interface: capabilities, wake model, image format, `info()`, `show()`, `action()` |
| `bloomin8.ts` | Local REST API, push + Bluetooth wake |
| `switchbot.ts` | Cloud API, push through the vendor's cloud |
| `pull.ts` | Frames that poll the hub (Open Frame, TRMNL) |
| `index.ts` | `driverFor(frame)` |

A **push** frame (local or cloud API) needs a driver with `info()` and `show()`. A **pull** frame needs an endpoint in `apps/server/src/upstream/` that calls `servePull()` (`lib/pull.ts`) and formats its answer. The UI adapts to the driver's `capabilities`.

To add a weather service or an AI image generator, see [Adding a weather provider](/development/weather-providers) and [Adding an image provider](/development/image-providers).

## Releases

We publish a release when we decide there is enough to ship, and it includes everything merged into `main` since the previous one. Merging your pull request doesn't publish anything by itself: the Docker image and this website are updated with the next release.

Versions follow [Semantic Versioning](https://semver.org/). While the project is on 0.x, a breaking change bumps the minor number (0.3 to 0.4) rather than the major one.

## Known limitations

- Bluetooth wake is tested against a mocked BlueZ; verify it on real hardware and hosts.
- SwitchBot and TRMNL support is tested against mocks and the published protocols, not real devices yet.
- Pre-dithered uploads to BLOOMIN8 (`/image/dataUpload`) aren't used: the frame dithers JPEGs itself.
