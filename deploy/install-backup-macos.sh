#!/bin/bash
set -euo pipefail
umask 077
label=cloud.pishare.commoc.backup
dir="$HOME/.local/share/commoc"
plist="$HOME/Library/LaunchAgents/$label.plist"
mkdir -p "$dir" "$(dirname "$plist")"
install -m 700 "$(dirname "$0")/pull-backup-macos.sh" "$dir/pull-backup.sh"
python3 - "$plist" "$label" "$dir" <<'PY'
import sys,plistlib
path,label,folder=sys.argv[1:]
with open(path,"wb") as out:
 plistlib.dump(dict(Label=label,ProgramArguments=["/bin/bash",folder+"/pull-backup.sh"],
   RunAtLoad=True,StartCalendarInterval={"Hour":4,"Minute":15},
   StandardOutPath=folder+"/backup.log",StandardErrorPath=folder+"/backup.err"),out)
PY
plutil -lint "$plist"
domain="gui/$(id -u)"
if launchctl print "$domain/$label" >/dev/null 2>&1; then launchctl bootout "$domain/$label"; fi
launchctl bootstrap "$domain" "$plist"
