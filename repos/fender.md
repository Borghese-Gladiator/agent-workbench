- This repo is shared by the whole organization. Do not write `.awb/run.md` or any other awb file in it.
- The run file is `~/.awb/repos/fender.run.md`. Do not move it into the repo.
- It runs proof tests for more than one package. The proof script reads the package from each test file and runs that package's `jest.config.ts`. To use another package, import its code: `../client/shared/filter-builder/src/...`.
- In a new worktree, set `CI=true` and `SKIP_DIRENV_NIX_ENFORCEMENT=true`, and run `yarn exec turbo` with `--filter`.
- A change to a package `package.json` also changes `.pnp.cjs`, `yarn.lock` and `tsconfig.json`. Run these two commands for each changed package and each package that depends on it:
  - `yarn constraints`
  - `yarn exec turbo check-types --filter=@klaviyo/<package>...`
  The `...` includes every dependent package.
- A claim about a screen uses the Storybook browser path in the run file. Do not add a screenshot to a jest test.
