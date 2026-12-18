#!/bin/bash
# Task Monitor ↔ Claude — the one-paste connector.
#
# Task Monitor → Settings → AI → Claude on this Mac → Connect shows the line
# that runs this, with your own one-time code in it:
#
#   curl -fsSL https://<task monitor>/connect.sh | bash -s -- tmc_…
#
# It installs a small program in ~/.task-monitor/connector (no dependencies;
# Node only — and its own folder: the AI bridge's settings in ~/.task-monitor
# are never touched),
# signs it in as you, and tells Claude Code and the Claude desktop app about
# it. To take it all out again:
#
#   bash ~/.task-monitor/connector/connect.sh --uninstall
#
# Nothing here needs sudo, and nothing outside your home folder is touched.
set -euo pipefail

ARG="${1:-}"
DIR="${TM_CONNECTOR_DIR:-$HOME/.task-monitor/connector}"
FILES="tm.mjs transcript.mjs pair.mjs mcp.mjs hook.mjs setup.mjs"

say()  { printf '%s\n' "$*"; }
fail() { printf '  ✗ %s\n' "$*" >&2; exit 1; }

say ""
say "Task Monitor ↔ Claude"

NODE="$(command -v node || true)"
[ -n "$NODE" ] || fail "Node.js is not installed. Get it from https://nodejs.org, then paste the line again."
"$NODE" -e 'process.exit(Number(process.versions.node.split(".")[0]) >= 18 ? 0 : 1)' \
  || fail "Node.js 18 or newer is needed (you have $("$NODE" -v)). Update it from https://nodejs.org."

if [ "$ARG" = "--uninstall" ]; then
  [ -f "$DIR/setup.mjs" ] || fail "Nothing to remove: Task Monitor is not connected on this Mac."
  "$NODE" "$DIR/setup.mjs" uninstall
  # Only ever the connector's own folder — never ~/.task-monitor itself,
  # where the AI bridge keeps its settings.
  case "$DIR" in
    */connector) rm -rf "$DIR"; say "  ✓ Removed $DIR" ;;
  esac
  say "Done. This Mac is disconnected."
  exit 0
fi

[ -n "$ARG" ] || fail "Missing your connection code. Copy the whole line from Task Monitor → Settings."

# Where to download from: the app that made the code (it is inside the code).
ORIGIN="$("$NODE" -e '
  try {
    const c = JSON.parse(Buffer.from(process.argv[1].replace(/^tmc_/, ""), "base64url").toString("utf8"));
    if (!c.o) throw 0; process.stdout.write(c.o);
  } catch { process.exit(1); }' "$ARG")" \
  || fail "That is not a Task Monitor connection code. Copy the whole line again."

mkdir -p "$DIR/sessions" "$DIR/queue"
chmod 700 "$DIR"
say "  · Downloading the connector from $ORIGIN"
for f in $FILES; do
  curl -fsSL "$ORIGIN/connector/$f" -o "$DIR/$f.tmp" || fail "Could not download $f from $ORIGIN."
  mv "$DIR/$f.tmp" "$DIR/$f"
done
curl -fsSL "$ORIGIN/connect.sh" -o "$DIR/connect.sh" 2>/dev/null || true

"$NODE" "$DIR/pair.mjs" "$ARG" || exit 1
"$NODE" "$DIR/setup.mjs" install "$NODE"

say ""
say "Done. Work in Claude as usual: each session becomes a draft on your"
say "Task Monitor Dashboard, waiting for you to press Accept."
say "In Claude you can also ask: \"what are my tasks today?\""
