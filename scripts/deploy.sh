#!/usr/bin/env bash
set -euo pipefail
cd /opt/octopus
export PATH="/snap/bin:$PATH" AWS_DEFAULT_REGION=us-east-1

image=${1:?Expected an ECR image}
release=${image##*:}
version=${release%%-*}
[[ "$version" =~ ^[0-9a-f]{40}$ ]]

report() {
    aws ssm put-parameter --name /octopus/deployment-status --type String \
        --value "$release:$1" --overwrite >/dev/null
}
trap 'report failed' EXIT

test -f .host-ready
mkdir -p app
registry=${image%%/*}
aws ecr get-login-password | docker login --username AWS --password-stdin "$registry"
docker pull "$image"
docker logout "$registry"
docker tag "$image" "octopus-app:$version"

export OCTOPUS_APP_VERSION="$version" OCTOPUS_BIND_IP=0.0.0.0
./scripts/setup.sh --prebuilt
docker compose exec -T nginx nginx -t
docker compose exec -T nginx nginx -s reload
curl -fsS --max-time 10 http://127.0.0.1/version |
    jq -e --arg sha "$version" '.version == $sha' >/dev/null

# Keep subsequent Compose commands on the deployed version.
umask 077
awk '!/^OCTOPUS_(APP_VERSION|BIND_IP)=/' .env > .env.next
printf 'OCTOPUS_APP_VERSION=%s\nOCTOPUS_BIND_IP=0.0.0.0\n' "$version" >> .env.next
mv .env.next .env
report success
trap - EXIT