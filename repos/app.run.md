## setup
```sh
direnv allow .
env -u VIRTUAL_ENV direnv exec . make worktree-setup
```

## test
```sh
direnv exec . make -s check-worktree-env || exit 1
direnv exec . env PYTEST_RSS_GROWTH_LIMIT_KB=1048576 PYTHONPATH=.:${AWB_HOME:-$HOME/.awb}/repos bin/pytest -p no:cacheprovider -p awb_app_django --runintegration --junitxml={report} {tests}
```

## checks
```sh
direnv exec . sh -c 'f=$(ls -d "$@" 2>/dev/null | grep "\\.py$"); [ -z "$f" ] || .venv/bin/ruff check $f' _ {files}
direnv exec . sh -c 'f=$(ls -d "$@" 2>/dev/null | grep "\\.py$"); [ -z "$f" ] || .venv/bin/black --check $f' _ {files}
direnv exec . sh -c 'f=$(ls -d "$@" 2>/dev/null | grep "^src/learning/.*\\.py$"); [ -z "$f" ] || .venv/bin/mypy $f' _ {files}
```

Each check runs only on the changed Python files that still exist. mypy runs only on `src/learning/`, the mypy scope of `AGENTS.md`.

The first line of `## test` stops a `bin/pytest` that runs another checkout's interpreter or imports another checkout's source.
Without it, a test can pass against the main checkout while the worktree code is broken.

## stack
http: tilt http://localhost:10350/
fix: s2a-login, then make up in app
containers: docker compose -p services ps -a --format json
fix: make up in app

## insert
```sh
direnv exec . env PYTHONPATH=src python manage.py shell
```

The test sends a Python script on stdin. The script uses the Django models to insert the rows.

## logs
```sh
docker compose -p services logs --no-color --timestamps --since {since}
```
