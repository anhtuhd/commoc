#!/bin/bash
# Run interactively as root on Oracle. No key in process arguments, output or shell history.
set -euo pipefail
umask 077
[[ $(hostname) == free-vps-singapore && $(id -u) == 0 && -t 0 ]]
cd /opt/commoc
exec 9>/run/lock/commoc-release.lock
flock -n 9
cfg=secrets/api.env
[[ -f "$cfg" && ! -L "$cfg" ]]
read -rsp 'Khóa HMAC SePay (32–256 ký tự): ' key
echo
[[ "$key" =~ ^[a-zA-Z0-9_+/=.:-]{32,256}$ ]] || { echo 'Kiểm tra độ dài và ký tự của khóa.' >&2; exit 1; }
compose_api(){
 docker compose --env-file release.env -f compose.yml up -d --pull never --no-deps --force-recreate api
}
old=$(mktemp secrets/api.env.pre-sepay.XXXXXXXX)
cp "$cfg" "$old"
next=$(mktemp secrets/.api-env.XXXXXXXX)
trap 'rm -f "$next"' EXIT
sed '/^[[:space:]]*SEPAY_WEBHOOK_SECRET[[:space:]]*=/d' "$cfg" > "$next"
printf '\nSEPAY_WEBHOOK_SECRET=%s\n' "$key" >> "$next"
unset key
rollback(){
 trap - ERR HUP INT TERM
 cp "$old" "$cfg"
 compose_api
 exit 1
}
trap rollback ERR HUP INT TERM
mv "$next" "$cfg"
compose_api
for i in {1..30}; do
 if curl -fsS --max-time 3 http://127.0.0.1:3402/healthz >/dev/null 2>&1; then
  trap - ERR HUP INT TERM
  echo 'Đã nạp cấu hình API. Kiểm tra trạng thái SePay trong quản trị.'
  exit 0
 fi
 sleep 1
done
rollback
