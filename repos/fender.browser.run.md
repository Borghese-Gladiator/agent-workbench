## setup
```sh
export CI=true SKIP_DIRENV_NIX_ENFORCEMENT=true
direnv allow .
yarn install --immutable
```

## start
url: http://localhost:8080
ready: /

## test
```sh
export CI=true SKIP_DIRENV_NIX_ENFORCEMENT=true
direnv exec . sh ${AWB_HOME:-$HOME/.awb}/repos/fender-jest-proof.sh {report} {tests}
```

## checks
```sh
CI=true SKIP_DIRENV_NIX_ENFORCEMENT=true direnv exec . yarn constraints
CI=true SKIP_DIRENV_NIX_ENFORCEMENT=true direnv exec . yarn exec turbo check-types --filter=[origin/master]...
CI=true SKIP_DIRENV_NIX_ENFORCEMENT=true direnv exec . yarn exec turbo lint --filter=[origin/master]
CI=true SKIP_DIRENV_NIX_ENFORCEMENT=true direnv exec . yarn exec turbo format --filter=[origin/master]
CI=true SKIP_DIRENV_NIX_ENFORCEMENT=true direnv exec . yarn exec turbo check-cycles --filter=[origin/master]
CI=true SKIP_DIRENV_NIX_ENFORCEMENT=true direnv exec . yarn exec turbo prune-package --filter=[origin/master]
```

`[origin/master]` selects each package that the branch changes. The `...` on `check-types` adds every package that depends on them, as `fender.md` says.

The setup allows this worktree's `.envrc`, so `turbo`, `yarn` and `node` from nix are on PATH in your shell.
Do not run `yarn install` again: it is done. If `turbo` is not found, run `eval "$(direnv export bash)"` first.

`CI=true` and `SKIP_DIRENV_NIX_ENFORCEMENT=true` are needed in a new worktree. Keep them in both blocks.

Proof tests are jest + React Testing Library tests. The proof script reads the package from each test file and runs that package's `jest.config.ts`.
Write each test as `.awb-proof/c<N>.test.ts` (JSX is allowed: the runner copies it to `src/__awb_proof__/c<N>.test.tsx` in the package).
Import package code with `../<package path>/src/...`, for example `../client/shared/filter-builder/src/...`. The runner rewrites that prefix.
Import workspace packages by name, for example `@klaviyo/testing-react-utils`, `@klaviyo/api-mock-factories`.
Follow the style of the existing tests next to the code under test.

## stack
http: fender http://localhost:8080/
fix: yarn dev in fender
http: tilt http://localhost:10350/
fix: s2a-login, then make up in app

## browser proof

This file adds a `## start` section to `fender.run.md` with the URL of the running local app (app and fender), so a browser claim gets the full app, a video and a screenshot.
The proof does not start the app. Start it first: `make up` in app and `yarn dev` in fender.
The site is `http://localhost:8080`. Log in with the local test account first, in the test.

How to reach each screen:
- Find the route of the screen in the package: search for its path in the `routes` file or the `<Route path=...>` of the app that mounts it.
- Open that path, for example `/dashboard` or `/reports/<report id>`.
- A screen that needs data (a report, a list, a flow) needs rows: insert them with the `## insert` command of `app.run.md`, then open the path.
- To reach an error state, ask for a record that does not exist, or use `page.route` to make the API call fail.
- A screen behind a click (a modal, a drawer, a tab) opens from its parent page: open the page, then click through it in the test.
