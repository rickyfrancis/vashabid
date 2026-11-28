#!/usr/bin/env bash
# Download the newest (or the given) worter db-* release into the read-only Wörter snapshot.
#   scripts/coord/snapshot_worter.sh [tag]
set -euo pipefail
source "$(dirname "$0")/env.sh"
tag=${1:-$(gh release list -R rickyfrancis/worter --limit 30 --json tagName --jq '[.[].tagName | select(startswith("db-"))][0]')}
tmp=$(mktemp -d)
gh release download "$tag" -R rickyfrancis/worter -p 'worter.db.gz' -p SHA256SUMS --dir "$tmp"
(cd "$tmp" && grep ' worter.db.gz$' SHA256SUMS | sha256sum -c -)
mkdir -p "$(dirname "$WORTER_SNAPSHOT")"
[ -f "$WORTER_SNAPSHOT" ] && chmod u+w "$WORTER_SNAPSHOT"
gunzip -c "$tmp/worter.db.gz" > "$WORTER_SNAPSHOT"
chmod 444 "$WORTER_SNAPSHOT"
echo "$tag" > "$(dirname "$WORTER_SNAPSHOT")/TAG"
rm -rf "$tmp"
sqlite3 "file:$WORTER_SNAPSHOT?mode=ro" 'PRAGMA integrity_check'
echo "snapshot: $tag at $WORTER_SNAPSHOT"
