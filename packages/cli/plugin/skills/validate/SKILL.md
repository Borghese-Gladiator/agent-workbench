---
name: validate
description: Use when the user asks for a full local validation run, an end-to-end check on a local stack, or to test a change in the browser with the real services. Starts the stack from a recipe, drives the browser through each check, and saves one screenshot for each check.
argument-hint: "<recipe name>"
---

# Validate

A recipe is the file `$AWB_HOME/stacks/<recipe>.md`. It names the repos, the services, the seed step, the workarounds and the checks. The daemon starts and stops the services. Do not start a service yourself.

The evidence is screenshots. Save one screenshot for each check. Do not record a video. Do not save a trace.

## Steps

1. Read the recipe. Read the `## repos` paths and make sure that each path is the worktree of the branch to test. If a path is wrong, stop and tell the user. Do not edit the recipe.
2. Run `awb validate <recipe>`. It starts the services in order, runs the seed step, and applies the workarounds. It prints the evidence folder, the checks, and the seed values.
3. For each check, in order:
   1. Run `awb validate setup "<check name>"` when the check has a setup command.
   2. Open the browser at the URL that the recipe gives. Log in with the seeded account.
   3. Do the actions in the check text.
   4. Look at the page. Take one screenshot of the result. Save it to `<folder>/screenshots/<check name in lowercase, with dashes>.png`.
   5. Write one line: the check name, `ok` or `not ok`, and what you saw.
4. Run `awb validate stop`. It undoes the workarounds, stops the services, and checks that each check has a screenshot.
5. Report the table that `awb validate stop` prints, the line for each check, and the evidence folder.

## Rules

- If the page differs from the check text, record `not ok` and take the screenshot anyway. Do not change the check to fit the page.
- If a step fails, still run `awb validate stop`. The workarounds must be undone.
- A workaround is for the local run only. Do not commit it. Do not put it in a PR.
- If a service does not start, read its log in `<folder>/stack/`. Report the last lines. Do not retry more than once.
- For the Klaviyo stack, use `http://www.local-klaviyo.com:8080` for the login. The session cookie does not work on `localhost`.
