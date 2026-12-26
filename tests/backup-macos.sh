#!/bin/bash
# Use only a new offline PostgreSQL container and synthetic media. No production SSH or credentials.
set -euo pipefail
umask 077
export COPYFILE_DISABLE=1
sandbox=$(mktemp -d)
db=""
cleanup(){
  if [[ -n "$db" ]]; then docker stop -t 3 "$db" >/dev/null || true; fi
  rm -rf -- "$sandbox"
}
trap cleanup EXIT
db=$(docker run -d --rm --network none --tmpfs /var/lib/postgresql -e POSTGRES_PASSWORD="$(openssl rand -hex 20)" postgres:18-bookworm)
pg(){ docker exec -i "$db" "$@"; }
for attempt in {1..45}; do
 if pg pg_isready -h 127.0.0.1 -U postgres -q; then break; fi
 sleep 1
done
pg createdb -U postgres source_qa
pg createdb -U postgres restore_qa
pg psql -Xq -U postgres -d source_qa -v ON_ERROR_STOP=1 < backend/migrations/001.sql
pg psql -Xq -U postgres -d source_qa -v ON_ERROR_STOP=1 <<'SQL'
INSERT INTO orders (id,body) SELECT 'qa-'||n,jsonb_build_object('key','test-key-'||n,'number','MV-TEST-'||n,'total',n*10000) FROM generate_series(1,4) AS n;
SQL
mkdir -p "$sandbox/dummy" "$sandbox/media" "$sandbox/restored"
pg pg_dump -U postgres -d source_qa -Fc > "$sandbox/dummy/database.dump"
python3 - "$sandbox/media/test.png" <<'PY'
import base64,sys
from pathlib import Path
Path(sys.argv[1]).write_bytes(base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='))
PY
tar -C "$sandbox" -czf "$sandbox/dummy/media.tar.gz" media
(cd "$sandbox/dummy" && shasum -a 256 database.dump media.tar.gz > SHA256SUMS)
python3 - "$sandbox" <<'PY'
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
pull_fixture(){ HOME="$sandbox" bash "$sandbox/fixture.sh"; }
pull_fixture
pull_fixture
archive="$sandbox/.local/share/commoc/backups/20261226T000000Z.tar.age"
key="$sandbox/.config/commoc/backup.agekey"
clock_ms(){ python3 -c 'import time;print(time.monotonic_ns()//1000000)'; }
start=$(clock_ms)
age -d -i "$key" "$archive" | tar -xf - -C "$sandbox/restored"
(cd "$sandbox/restored" && shasum -a 256 -c SHA256SUMS && tar xzf media.tar.gz)
pg pg_restore -U postgres --exit-on-error -d restore_qa < "$sandbox/restored/database.dump"
check_db(){ pg psql -XAt -U postgres -d "$1" -v ON_ERROR_STOP=1 -c 'SELECT count(*),sum(total) FROM orders'; }
expected=$(check_db source_qa)
[[ "$expected" == '4|100000' && "$(check_db restore_qa)" == "$expected" ]]
[[ "$(shasum -a 256 < "$sandbox/media/test.png")" == "$(shasum -a 256 < "$sandbox/restored/media/test.png")" ]]
echo "PASS pg_restore PostgreSQL 18, 4 orders, amount and PNG checksum verified in $(($(clock_ms)-start)) ms"
mv "$archive" "$sandbox/valid.tar.age"
head -c 120 "$sandbox/valid.tar.age" > "$archive"
if pull_fixture > "$sandbox/result" 2>&1; then echo "Accepted truncated archive"; exit 1; fi
mv "$archive" "$sandbox/truncated.tar.age"
echo 'bad' >> "$sandbox/dummy/database.dump"
if pull_fixture > "$sandbox/result" 2>&1; then exit 1; fi
grep -q 'checksum mismatch' "$sandbox/result"
test ! -e "$archive"
echo 'PASS local synthetic fixtures, duplicate pull, corrupted media/database rejected'
