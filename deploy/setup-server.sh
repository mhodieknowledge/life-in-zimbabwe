#!/usr/bin/env bash
#
# One-time preparation of a fresh Ubuntu server for ZiMINDEX.
#
# Written for an Oracle Cloud "Always Free" Ampere (ARM) instance running
# Ubuntu 22.04 or 24.04, and safe on any Ubuntu VM. Run it once, as the
# default `ubuntu` user, after logging in over SSH:
#
#   bash setup-server.sh
#
# The Deploy workflow runs it for you on its first run, so doing it by
# hand is only needed when deploying without GitHub Actions.
#
# It is safe to run again. It:
#   - installs Docker and the compose plugin, and lets this user run them;
#   - opens ports 80 and 443 in the instance's own firewall (Oracle's
#     Ubuntu images ship iptables rules that reject everything but SSH —
#     opening them in the cloud console alone is not enough);
#   - adds 2 GB of swap, so a build never runs the machine out of memory;
#   - turns on automatic security updates;
#   - creates /opt/zimindex/app, where the deploy workflow puts the code.

set -euo pipefail

APP_DIR=/opt/zimindex/app
USER_NAME="${SUDO_USER:-$USER}"

say() { printf '\n\033[1m==> %s\033[0m\n' "$*"; }

# Never stop to ask: this also runs unattended from the Deploy workflow.
export DEBIAN_FRONTEND=noninteractive NEEDRESTART_MODE=a
APT="sudo -E apt-get -y -o Dpkg::Options::=--force-confdef -o Dpkg::Options::=--force-confold"

say "Updating packages"
$APT update
$APT upgrade
$APT install ca-certificates curl rsync unattended-upgrades iptables-persistent

say "Installing Docker"
if ! command -v docker >/dev/null 2>&1; then
  curl -fsSL https://get.docker.com | sudo sh
fi
sudo systemctl enable --now docker
sudo usermod -aG docker "$USER_NAME"

say "Opening ports 80 and 443 in the instance firewall"
open_port() {
  local proto=$1 port=$2 pos
  if sudo iptables -C INPUT -p "$proto" -m state --state NEW --dport "$port" -j ACCEPT 2>/dev/null; then
    return
  fi
  # Ahead of Oracle's catch-all REJECT rule, wherever it sits; appended
  # on images that have none.
  pos=$(sudo iptables -L INPUT --line-numbers -n | awk '$2 == "REJECT" { print $1; exit }')
  if [ -n "$pos" ]; then
    sudo iptables -I INPUT "$pos" -p "$proto" -m state --state NEW --dport "$port" -j ACCEPT
  else
    sudo iptables -A INPUT -p "$proto" -m state --state NEW --dport "$port" -j ACCEPT
  fi
}
open_port tcp 80
open_port tcp 443
open_port udp 443
sudo netfilter-persistent save

say "Adding swap"
if ! swapon --show | grep -q '/swapfile'; then
  sudo fallocate -l 2G /swapfile
  sudo chmod 600 /swapfile
  sudo mkswap /swapfile
  sudo swapon /swapfile
  grep -q '^/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab >/dev/null
fi

say "Turning on automatic security updates"
sudo dpkg-reconfigure -f noninteractive unattended-upgrades

say "Creating ${APP_DIR}"
sudo mkdir -p "$APP_DIR"
sudo chown -R "$USER_NAME:$USER_NAME" /opt/zimindex

cat <<EOF

Done. Log out and back in once, so '$USER_NAME' can run docker without sudo.

Next:
  1. Put the code in ${APP_DIR} (the Deploy workflow does this, or git clone).
  2. cp ${APP_DIR}/.env.example ${APP_DIR}/.env and fill it in.
  3. cd ${APP_DIR} && docker compose up -d --build

See docs/SELF-HOSTING.md for the full sequence.
EOF
