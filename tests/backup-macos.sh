#!/bin/bash
# Entirely synthetic. Replace the SSH function before running any part of the script.
set -euo pipefail
umask 077
export HOME=$(mktemp -d)
export COPYFILE_DISABLE=1
mkdir "$HOME/dummy"
printf 'synthetic database\n' > "$HOME/dummy/database.dump"
printf 'synthetic media\n' > "$HOME/dummy/media.tar.gz"
(cd "$HOME/dummy" && shasum -a 256 database.dump media.tar.gz > SHA256SUMS)
python3 - "$HOME" <<'PY'
from pathlib import Path
import sys
src=Path('deploy/pull-backup-macos.sh').read_text()
fixture=src[:src.index('oracle(){')]+'''oracle(){
 if grep -q 'find ' ;then
   echo 20261226T000000Z
 else
   tar -C "$HOME/dummy" -cf - SHA256SUMS database.dump media.tar.gz
 fi
}
'''+src[src.index('stamp=$(oracle'):]
assert 'ssh ' not in fixture
Path(sys.argv[1]+'/fixture.sh').write_text(fixture)
PY
bash "$HOME/fixture.sh"
bash "$HOME/fixture.sh"
mv "$HOME/.local/share/commoc/backups/20261226T000000Z.tar.age" "$HOME/valid.tar.age"
echo 'bad' >> "$HOME/dummy/database.dump"
if bash "$HOME/fixture.sh" > "$HOME/result" 2>&1; then exit 1; fi
grep -q 'checksum mismatch' "$HOME/result"
test ! -e "$HOME/.local/share/commoc/backups/20261226T000000Z.tar.age"
echo 'PASS local synthetic fixtures, duplicate pull, corrupted media/database rejected'
