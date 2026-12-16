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

The first line of `## test` stops a `bin/pytest` that runs another checkout's interpreter or imports another checkout's source.
Without it, a test can pass against the main checkout while the worktree code is broken.
