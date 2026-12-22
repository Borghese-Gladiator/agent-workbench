## setup
```sh
direnv allow .
```

## test
```sh
direnv exec . sh ${AWB_HOME:-$HOME/.awb}/repos/k-repo-pants-proof.sh {report} {tests}
```

## checks
```sh
direnv exec . sh -c 'f=$(ls -d "$@" 2>/dev/null); [ -z "$f" ] || pants lint $f' _ {files}
direnv exec . sh -c 'f=$(ls -d "$@" 2>/dev/null | grep "\\.py$"); [ -z "$f" ] || pants check $f' _ {files}
```

Each check runs only on the changed files that still exist, as `AGENTS.md` says: `pants lint` and `pants check`.

Proof tests are pytest tests that Pants runs. Write each test as `.awb-proof/c<N>_test.py`.
The runner copies the files to a temporary package, so import the code by its normal path, for example `from klaviyo.<package> import ...`.
Follow the style of the existing tests next to the code under test.
