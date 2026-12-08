# Contributing to E-Ink Hub

Thanks for helping out! Bug reports, ideas and pull requests are all welcome.

## Reporting bugs and ideas

Open an issue on GitHub: https://github.com/yayitazale/eink-hub/issues

For bugs, include the hub version (shown at the bottom of the sidebar, or
`GET /api/health`), the frame model and firmware, the delivery mode (push or
pull), and the relevant container logs (`docker compose logs eink-hub`).

## Pull requests

1. **Fork** the project and create a branch from `main`, named after the
   change: `feat/blurred-border`, `fix/pull-queue`, `docs/immich-setup`…
2. Make your changes. Keep each PR focused on one thing — small PRs get
   reviewed and merged much faster.
3. Use **[Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/)**
   for commit messages and for the PR title:

   ```
   feat(immich): add "on this day" collections
   fix(pull): queue photos sent while the frame is asleep
   ```

   The changelog is generated from these commits, and each of yours is
   credited to your GitHub account (`by @you`), with a "New contributors"
   mention for your first merged PR. Pull requests are merged with a merge
   commit, so your commits land as they are: a PR check rejects any commit
   that doesn't follow the format, since it would be left out of the
   changelog. The full table of prefixes is in the
   [contributing guide](https://yayitazale.github.io/eink-hub/development/#commit-messages).
4. Check that it builds and the tests pass (see below).
5. Open a **pull request against `main`**. Describe what changes and why,
   and how you tested it (real frame model, or a Virtual frame / the simulator).
   The PR checks (commit messages, build, tests, `npm audit` and the Docker
   build) must be green.

Please **don't** bump version numbers or edit `CHANGELOG.md`: that happens when
we cut a release. We publish one when we decide there is enough to ship, and
it includes everything merged into `main` since the previous one.

## Local development

Requires Node 22.

```bash
npm ci
npm run dev:server          # API on :8080 (tsx watch, data in apps/server/data)
npm run dev:web             # UI on :5173, proxies /api to :8080
npm run fake-frame          # simulated canvas on :8090 (add it as 127.0.0.1:8090)
npm test                    # vitest
npm run build               # type-check and build both apps
```

No hardware? Add a **Virtual frame** in the UI and open its kiosk link, or
run the `fake-frame` simulator above for BLOOMIN8 behaviour (sleep, Bluetooth wake).

To build and run the Docker image from your checkout:

```bash
cp docker-compose.override.yml.example docker-compose.override.yml
docker compose up -d --build
```

## Code style

Match the surrounding code: TypeScript everywhere, small modules, comments
that explain *why* rather than *what*. UI strings go through the i18n files in
`apps/web/src/i18n`, and API messages through `apps/server/src/i18n.ts` with
`apps/server/src/locales`. Please add new keys to every language; if you can't
translate one, copy the English text and mention it in the PR. `npm test`
checks that every language has every key, the same `{placeholders}` and the
plural forms its language needs.

### Languages

English, Spanish and Basque are written by hand. Catalan, Galician, French,
German, Italian, Portuguese, Dutch, Polish, Czech, Russian, Japanese, Korean
and Simplified and Traditional Chinese were machine-translated and have not
been reviewed by native speakers: corrections are very welcome.

To add a language: create `apps/web/src/i18n/<code>.ts` (typed `Catalogue`) and
`apps/server/src/locales/<code>.ts`, register both in the two `i18n` index
files, and add `_few` / `_many` variants of the plural keys if
`new Intl.PluralRules('<code>')` needs them. Text drawn on the Canvas needs a
font with the right glyphs in the `Dockerfile`.

## License

By contributing you agree that your contributions are licensed under the
[MIT License](LICENSE) of this project.
