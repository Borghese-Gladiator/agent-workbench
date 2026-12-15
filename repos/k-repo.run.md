## setup
```sh
direnv allow .
```

## test
```sh
direnv exec . sh ${AWB_HOME:-$HOME/.awb}/repos/k-repo-pants-proof.sh {report} {tests}
```

Proof tests are pytest tests that Pants runs. Write each test as `.awb-proof/c<N>_test.py`.
The runner copies the files to a temporary package, so import the code by its normal path, for example `from klaviyo.<package> import ...`.
Follow the style of the existing tests next to the code under test.
