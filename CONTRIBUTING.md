# Contributing

1. Install Node 24 or newer and run `npm ci`.
2. Write a test that fails, and commit it (`test: …`).
3. Write the least code that passes, and commit it (`feat: …` or `fix: …`).
4. Tidy up while the tests stay green (`refactor: …`).
5. Run `npm run check` before you push. It checks formatting, lint, types and unit
   tests. CI also synthesises the stack and runs the integration tests.

Because of step 2, some commits on `main` fail their tests on purpose. The commit that follows makes
them pass. When `git bisect` stops at one of these, use `git bisect skip`.

Commit messages follow [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/).
