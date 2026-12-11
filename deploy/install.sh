#!/usr/bin/env bash
# Run with sudo on docker-host. Safe to run again.
set -euo pipefail
cd "$(dirname "$0")"

STATE=/var/lib/crossword-deploy
KEY=$STATE/.ssh/id_ed25519

install -m 755 pull-deploy.sh /usr/local/bin/crossword-pull-deploy
install -m 644 crossword-deploy.service crossword-deploy.timer /etc/systemd/system/
install -d -o runner -m 700 "$STATE" "$STATE/.ssh"
# GitHub's published host key, so the first connection is not trusted blindly.
echo 'github.com ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIOMqqnkVzrm0SdG6UOoqKLsabgH5C9okWi0dh2l9GKJl' \
  >"$STATE/.ssh/known_hosts"
chown runner "$STATE/.ssh/known_hosts"
[ -f "$KEY" ] || runuser -u runner -- ssh-keygen -q -t ed25519 -N '' -C crossword-deploy@docker-host -f "$KEY"
systemctl daemon-reload

echo "Add this as a read-only deploy key (GitHub, repository Settings, Deploy keys):"
cat "$KEY.pub"
echo "Then run: sudo systemctl enable --now crossword-deploy.timer"
