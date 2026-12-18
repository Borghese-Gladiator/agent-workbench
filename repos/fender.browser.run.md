## setup
```sh
export CI=true SKIP_DIRENV_NIX_ENFORCEMENT=true
direnv allow .
yarn install --immutable
```

## start
```sh
export CI=true SKIP_DIRENV_NIX_ENFORCEMENT=true
direnv exec . yarn workspace @klaviyo/storybook-studio exec storybook dev -p {port} --ci
```
url: http://127.0.0.1:{port}
ready: /iframe.html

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

## browser proof

This file adds the Storybook `## start` block to `fender.run.md`, so a browser claim gets a real page and a screenshot.
The site is `http://127.0.0.1:{port}` in the proof run.
A story opens at `/iframe.html?id=<story id>`. Read the story id from the `title` and the story name in the `*.stories.tsx` file.
To reach a screen, open its story. If a claim needs a flow, open one story, then click through it in the test.
Set `STORY_PATHS` to one or more packages to start faster, for example `STORY_PATHS=client/shared/filter-builder`.
