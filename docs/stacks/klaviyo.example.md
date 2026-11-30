# Klaviyo local stack

Copy this file to `$AWB_HOME/stacks/klaviyo.md`. Change the paths, the gate name and the checks. The daemon runs it with `awb validate klaviyo`.

## repos
- app: ~/Klaviyo/Repos/LOCAL_worktrees/app/<branch>
- fender: ~/Klaviyo/Repos/LOCAL_worktrees/fender/<branch>
- seed: ~/GitHub/klaviyo-local-seed

## services

### backend
cwd: app
ready: http://www.local-klaviyo.com:8080/status/check
timeout: 600
```sh
direnv exec . make worktree-up
```

### frontend
cwd: fender
ready: http://local-klaviyo.com:4000
timeout: 300
```sh
yarn dev -cdL
```

## seed
cwd: seed
```sh
bin/seed account --email validate@test.com --password 'Test1234!' --company-name "Validate Co" >&2
bin/seed list | sed -n 's/.*\([A-Za-z0-9]\{6\}\).*Validate Co.*/company=\1/p' | head -1
```

## workarounds

### Statsig gate
cwd: seed
```apply
bin/seed fender-flags --gate discount_affinity --on && bin/seed fender-flags --apply
```
```undo
bin/seed fender-flags --unapply
```

## checks

### Trial active
```sh
cd {repo.app} && direnv exec . bin/django shell -c "print('plan=trial')"
```
Log in at `http://www.local-klaviyo.com:8080`. Open the Personalization page. The banner must not show. Take one screenshot.

### Trial cancelled
Log in. Open the page that has the conditions. The upgrade banner must show below the conditions. Take one screenshot.

### No access
Log in. Open the page. The banner must not show. Take one screenshot.

## Notes

- Use `make worktree-up` from an app worktree. Do not use `make services-up` from a worktree.
- Only one Conductor can use port 4000. For a second stack, add `-- --port 4001` to the `yarn dev` command.
- `fender-flags --apply` needs a clean git state in the fender worktree. Run it before any edit.
- `CHANNEL_AFFINITY_API_ARGO_URL` has no local stub server. Add a workaround that sets it if a check needs it.
