#!/bin/sh
# Prints every commit, PR and awb task of today. Run it from a git repo.
# Commits: local branches, without the commits of the remote default branch (the work of other people).
# With a GitHub login as the first argument, prints the commits and the PRs of that person today, from gh search.
today=$(date +%F)
person="$1"

if [ -n "$person" ]; then
  case "$person" in
    *[!A-Za-z0-9-]* | -*) echo "gather.sh: not a GitHub login: $person" >&2; exit 2 ;;
  esac
  if ! command -v gh >/dev/null 2>&1; then
    echo "- gh is not available"
    exit 0
  fi
  echo "## Commits of $person ($today)"
  if out=$(gh search commits --author "$person" --committer-date ">=$today" --limit 100 --json sha,url,commit,repository 2>/dev/null); then
    printf '%s' "$out" | node -e 'let s="";process.stdin.on("data",c=>s+=c).on("end",()=>{for(const c of JSON.parse(s||"[]"))console.log(`- ${c.repository?.fullName??c.repository?.name??""} ${String(c.sha).slice(0,7)} ${String(c.commit?.message??"").split("\n")[0]} ${c.url}`)})'
  else
    echo "- gh search failed"
  fi
  echo
  echo "## PRs of $person (updated $today)"
  if out=$(gh search prs --author "$person" --updated ">=$today" --limit 100 --json title,url,state,isDraft 2>/dev/null); then
    printf '%s' "$out" | node -e 'let s="";process.stdin.on("data",c=>s+=c).on("end",()=>{for(const p of JSON.parse(s||"[]"))console.log(`- ${p.title} ${p.url} state=${p.state} draft=${p.isDraft}`)})'
  else
    echo "- gh search failed"
  fi
  exit 0
fi

tasks=""
command -v awb >/dev/null 2>&1 && tasks=$(awb tasks --since 1d --json 2>/dev/null)

repos=$(git rev-parse --show-toplevel 2>/dev/null)
if [ -n "$tasks" ]; then
  repos=$(printf '%s\n%s\n' "$repos" "$(printf '%s' "$tasks" | node -e 'let s="";process.stdin.on("data",c=>s+=c).on("end",()=>{for(const t of JSON.parse(s))console.log(t.repo)})' 2>/dev/null)")
fi

echo "## Commits ($today)"
printf '%s\n' "$repos" | grep . | while read -r r; do
  [ -d "$r" ] && dirname "$(git -C "$r" rev-parse --path-format=absolute --git-common-dir 2>/dev/null)"
done | sort -u | while read -r repo; do
  main=$(git -C "$repo" symbolic-ref -q --short refs/remotes/origin/HEAD)
  git -C "$repo" log --branches --no-merges --max-count=500 ${main:+--not "$main"} \
    --date=format-local:%F --format="%ad%x09$(basename "$repo")%x09%h%x09%s" 2>/dev/null |
    awk -F '\t' -v d="$today" '$1 == d { print "- " $2 " " $3 " " $4 }' | sort -u
done

echo
echo "## PRs (updated $today)"
if command -v gh >/dev/null 2>&1; then
  gh search prs --author @me --updated ">=$today" --json title,url,state,isDraft \
    --template '{{range .}}- {{.title}} {{.url}} state={{.state}} draft={{.isDraft}}{{"\n"}}{{end}}' 2>/dev/null ||
    echo "- gh search failed"
else
  echo "- gh is not available"
fi

echo
echo "## awb tasks (last day)"
if [ -n "$tasks" ]; then
  printf '%s' "$tasks" | node -e 'let s="";process.stdin.on("data",c=>s+=c).on("end",()=>{for(const t of JSON.parse(s))console.log(`- ${t.title} status=${t.status}${t.pr_url?" "+t.pr_url:""}`)})'
else
  echo "- awb is not available"
fi
exit 0
