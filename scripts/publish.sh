#!/usr/bin/env bash
#
# Publish Pixel Doc to GitHub in one step.
#
#   1. gh auth login              # once, in your own terminal
#   2. ./scripts/publish.sh       # creates the repo, pushes, enables Pages, invites a collaborator
#
# Safe to re-run: it detects an existing remote/repo and only does what is missing.
#
set -euo pipefail

info() { printf '\033[36m▸ %s\033[0m\n' "$1"; }
ok()   { printf '\033[32m✓ %s\033[0m\n' "$1"; }
die()  { printf '\033[31m✗ %s\033[0m\n' "$1" >&2; exit 1; }

# Always run from the repository root, even if invoked from a sub-folder.
REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$REPO_ROOT"
git rev-parse --is-inside-work-tree >/dev/null 2>&1 || die "Not a git repository: $REPO_ROOT"

REPO_NAME="${REPO_NAME:-pixeldoc}"
COLLABORATOR="${COLLABORATOR:-}"
VISIBILITY="${VISIBILITY:-public}"

manual() {
  cat <<EOF

  Manual route (no GitHub CLI needed):
    1. Create a PUBLIC repo named "${REPO_NAME}": https://github.com/new
       (leave "Add a README", .gitignore and licence UNCHECKED)
    2. Run:
         git remote add origin https://github.com/<your-username>/${REPO_NAME}.git
         git push -u origin main
    3. Repo → Settings → Pages → Source: "GitHub Actions"
    4. Repo → Settings → Collaborators → Add people → ${COLLABORATOR} (Write)

EOF
}

if ! command -v gh >/dev/null 2>&1; then
  manual
  die "GitHub CLI (gh) is not installed: https://cli.github.com"
fi

if ! gh auth status >/dev/null 2>&1; then
  manual
  die "Not logged in. Run 'gh auth login' first, then re-run this script."
fi

OWNER="$(gh api user --jq .login)"
info "Authenticated as ${OWNER}"

if git remote get-url origin >/dev/null 2>&1; then
  ok "Remote 'origin' already configured: $(git remote get-url origin)"
else
  if gh repo view "${OWNER}/${REPO_NAME}" >/dev/null 2>&1; then
    info "Repo ${OWNER}/${REPO_NAME} exists — linking it"
    git remote add origin "https://github.com/${OWNER}/${REPO_NAME}.git"
  else
    info "Creating ${VISIBILITY} repo ${OWNER}/${REPO_NAME}"
    gh repo create "${OWNER}/${REPO_NAME}" --"${VISIBILITY}" --source=. --remote=origin \
      --description "Pixel Doc — a cozy pixel-art medical learning RPG (fictional educational cases)" >/dev/null
  fi
fi

info "Pushing main"
git push -u origin main

info "Enabling GitHub Pages (Actions source)"
gh api -X POST "repos/${OWNER}/${REPO_NAME}/pages" -f build_type=workflow >/dev/null 2>&1 \
  || gh api -X PUT "repos/${OWNER}/${REPO_NAME}/pages" -f build_type=workflow >/dev/null 2>&1 \
  || info "Pages may already be enabled — check Settings → Pages"

if [ -n "${COLLABORATOR}" ]; then
  info "Inviting ${COLLABORATOR} as a collaborator (push access)"
  gh api -X PUT "repos/${OWNER}/${REPO_NAME}/collaborators/${COLLABORATOR}" \
    -f permission=push >/dev/null && ok "Invitation sent to ${COLLABORATOR}"
fi

ok "Done"
printf '\n  Repo:  https://github.com/%s/%s\n' "${OWNER}" "${REPO_NAME}"
printf '  Game:  https://%s.github.io/%s/   (live after the first Pages run, ~1 min)\n\n' "${OWNER}" "${REPO_NAME}"
