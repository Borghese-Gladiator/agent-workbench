# Shared run files

These files belong in `$AWB_HOME/repos/` (by default `~/.awb/repos/`). `awb` reads there, so no awb file goes into a Klaviyo repo.

Copy them:

```sh
mkdir -p "${AWB_HOME:-$HOME/.awb}/repos"
cp repos/*.md "${AWB_HOME:-$HOME/.awb}/repos/"
cp repos/*.sh "${AWB_HOME:-$HOME/.awb}/repos/"
chmod +x "${AWB_HOME:-$HOME/.awb}/repos/"*.sh
```

The files use `${AWB_HOME:-$HOME/.awb}` in place of a home path, so a teammate can use them.

| File | Use |
|---|---|
| `app.run.md`, `app.md` | `app` (Python/Django) |
| `fender.run.md`, `fender.md` | `fender` (React, jest) |
| `fender.browser.run.md` | a `fender` task with a browser claim. Copy it over `fender.run.md` for that task. |
| `k-repo.run.md`, `k-repo.md` | `k-repo` (Pants) |
| `fender-jest-proof.sh` | the jest proof run for one or more Fender packages |
| `k-repo-pants-proof.sh` | the Pants proof run for k-repo |
