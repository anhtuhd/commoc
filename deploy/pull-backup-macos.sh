#!/bin/bash
# Pull only the database and media, never the server's secrets or authentication keys.
set -euo pipefail
umask 077
export PATH=/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin
dest="$HOME/.local/share/commoc/backups"
identity="$HOME/.config/commoc/backup.agekey"
config="$HOME/.codex/vps/oracle-vps/config"
mkdir -p "$dest" "$(dirname "$identity")"
command -v age >/dev/null
command -v age-keygen >/dev/null
command -v python3 >/dev/null
if [[ ! -f "$identity" ]]; then
  if [[ -n "$(find "$dest" -name '*.tar.age' -print -quit)" ]]; then
    echo "Restore the missing backup identity first." >&2
    exit 1
  fi
  age-keygen -o "$identity" 2>/dev/null
fi
recipient=$(age-keygen -y "$identity")
oracle(){
  ssh -F "$config" -o StrictHostKeyChecking=yes -o BatchMode=yes -o ConnectTimeout=20 \
    -o ServerAliveInterval=20 -o ServerAliveCountMax=3 oracle-vps \
    'set -eu; test "$(whoami)@$(hostname)" = ubuntu@free-vps-singapore; cd /opt/commoc; sudo -n bash -se'
}
stamp=$(oracle <<'REMOTE'
cd /opt/commoc/backups
find . -mindepth 2 -maxdepth 2 -type f -name SHA256SUMS -printf '%h\n' | sed 's|^\./||' | grep -E '^[0-9]{8}T[0-9]{6}Z$' | sort | tail -1
REMOTE
)
[[ "$stamp" =~ ^[0-9]{8}T[0-9]{6}Z$ ]]
target="$dest/$stamp.tar.age"
verify(){
 age -d -i "$identity" "$1" | python3 -c '
import sys,tarfile,hashlib
hashes={}
manifest={}
with tarfile.open(fileobj=sys.stdin.buffer,mode="r|") as archive:
 for item in archive:
  if not item.isfile() or item.name not in ("SHA256SUMS","database.dump","media.tar.gz"):
   raise ValueError("Unexpected backup entry")
  data=archive.extractfile(item)
  if item.name=="SHA256SUMS":
   for line in data:
    digest,name=line.decode().strip().split()
    manifest[name]=digest
  else:
   h=hashlib.sha256()
   for block in iter(lambda:data.read(1048576),b""):h.update(block)
   hashes[item.name]=h.hexdigest()
while sys.stdin.buffer.read(1048576):pass
if set(hashes)!={"media.tar.gz","database.dump"} or hashes!=manifest:
 raise ValueError("Backup checksum mismatch")
'
}
if [[ ! -f "$target" ]]; then
 partial=$(mktemp "$dest/.partial.XXXXXXXX")
 trap 'rm -f "$partial"' EXIT
 oracle <<REMOTE | age -r "$recipient" > "$partial"
cd /opt/commoc/backups/$stamp
sha256sum --status -c SHA256SUMS
tar cf - SHA256SUMS database.dump media.tar.gz
REMOTE
 verify "$partial"
 mv "$partial" "$target"
else
 verify "$target"
fi
printf 'Verified database and media in %s\n' "$target"
