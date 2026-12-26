#!/bin/sh
# Daily copy of the player database. Keeps 14 days.
set -eu
umask 077
db=/opt/waroflight/data/.env.profiles.sqlite
dir=/opt/waroflight/backups
# sqlite3 would create a missing database as root and lock the site out of it.
[ -s "$db" ] || exit 0
mkdir -p "$dir"
file="$dir/profiles-$(date +%F).sqlite"
sqlite3 -readonly "$db" ".backup '$file'"
test "$(sqlite3 "$file" 'PRAGMA integrity_check')" = ok
gzip -f "$file"
find "$dir" -name 'profiles-*.sqlite.gz' -mtime +14 -delete
