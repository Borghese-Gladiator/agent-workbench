# Klaviyo local stack

Copy this file to `$AWB_HOME/stacks/klaviyo.md`. Change the paths, the gate name and the checks. The daemon runs it with `awb validate klaviyo`.

## repos
- app: ~/Klaviyo/Repos/LOCAL_worktrees/app/<branch>
- fender: ~/Klaviyo/Repos/LOCAL_worktrees/fender/<branch>
- seed: ~/GitHub/klaviyo-local-seed

## preflight
cwd: seed
```sh
bin/seed doctor
```

## workarounds

### Statsig gate
cwd: seed
when: before
```apply
bin/seed fender-flags --gate discount_affinity --on && bin/seed fender-flags --apply
```
```undo
bin/seed fender-flags --unapply; bin/seed fender-flags --remove discount_affinity
```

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
python3 -c "import json;print('company=' + json.load(open('seed/.seeded-accounts.json'))['validate@test.com']['company_id'])"
```

## verify
cwd: seed
```sh
bin/seed verify --email validate@test.com --password 'Test1234!'
```

## checks

### Trial active
```sh
direnv exec . bin/django shell -c "print('plan=trial')"
```
Replace the setup above with a real plan change. The seed tool has no `--plan` option. Use `BillingPlanService().set_selected_plan(company, plan_key, BillingProductType.X)` in `bin/django shell`.

Log in at `http://www.local-klaviyo.com:8080`. Open the Personalization page. Assert with the accessibility snapshot that the banner does not show. Then take one screenshot.

### Trial cancelled
Log in. Open the page that has the conditions. Assert that the upgrade banner shows below the conditions. Then take one screenshot.

### No access
Log in. Open the page. Assert that the banner does not show. Then take one screenshot.

## Limits

- Run one validation at a time. The ports 8080 and 4000 are fixed, and the browser session is single. A second validation of the same recipe is refused.
- A command cannot flip a backend Statsig gate for the running server. Locally the gates default to false, and many gates turn on when `settings.DEBUG` is true. A backend gate needs its own workaround.
- `CHANNEL_AFFINITY_API_ARGO_URL` has no local stub server. Add a workaround that sets it if a check needs it.
- Only one Conductor can use port 4000. For a second stack, add `-- --port 4001` to the `yarn dev` command.

## Rules and gotchas

- Run local only. The seed tool refuses to run when `settings.DEBUG` is false.
- Do not destroy a company that you did not create.
- Use `http://www.local-klaviyo.com:8080`. The session cookie does not work on `localhost`.
- A route can be client-side only. If a direct visit gives a Django 404, load `/dashboard`, then call `history.pushState` with the route and dispatch a `popstate` event.
- The component library adds a suffix to `data-testid` values. Match them by prefix, for example `[data-testid^="my-input"]`.
- Use `make worktree-up` from an app worktree. Do not use `make services-up` from a worktree.
- `fender-flags --apply` needs a clean git state in the fender worktree. Run it before any edit. It is a `when: before` workaround, so the services build with the gate.
- If a seed succeeds but the data reads all-zero, Kafka or the liveloader is down. Run `docker start services-kafka-1`, then `docker restart services-liveloader-1`.
- The `undo` of the gate must run `--unapply` and then `--remove`. `--unapply` alone leaves the gate in `seed/.fender-gate-overrides.json`.
