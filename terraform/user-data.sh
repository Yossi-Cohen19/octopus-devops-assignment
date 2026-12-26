#!/bin/bash
set -euo pipefail
export DEBIAN_FRONTEND=noninteractive

apt-get -o Acquire::Retries=5 update
apt-get -o Acquire::Retries=5 -o DPkg::Lock::Timeout=180 install -y \
  docker.io docker-compose-v2 curl jq openssl make
systemctl enable --now docker

snap wait system seed.loaded
snap list aws-cli >/dev/null 2>&1 || snap install aws-cli --classic
snap list amazon-ssm-agent >/dev/null 2>&1 || snap install amazon-ssm-agent --classic
snap start --enable amazon-ssm-agent

install -d -m 0750 /opt/octopus
docker compose version
/snap/bin/aws --version
touch /opt/octopus/.host-ready