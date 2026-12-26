#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

for tool in docker curl jq openssl; do
    command -v "$tool" >/dev/null || {
        echo "Missing dependency: $tool" >&2
        exit 1
    }
done

docker compose version

docker info >/dev/null || {
    echo "Cannot access Docker Engine" >&2
    exit 1
}

# MongoDB only creates users when its data directory is empty.
if [[ ! -f .env ]]; then
    volumes=$(docker volume ls -q)

    if grep -Fxq octopus_mongodb_data <<< "$volumes"; then
        echo "Database exists. Restore the original .env before starting." >&2
        exit 1
    fi

    root_password=$(openssl rand -hex 24)
    app_password=$(openssl rand -hex 24)

    (
        umask 077
        set -C

        sed -e "s/^OCTOPUS_DB_ROOT_PASSWORD=.*/OCTOPUS_DB_ROOT_PASSWORD=$root_password/" \
            -e "s/^OCTOPUS_DB_APP_PASSWORD=.*/OCTOPUS_DB_APP_PASSWORD=$app_password/" \
            .env.example > .env
    )

    echo "Generated local credentials"
fi

chmod 600 .env

docker compose config --quiet

# AWS deployments use an image already pulled from ECR.
if [[ ${1:-} != --prebuilt ]]; then
    docker compose build app-01
fi

if ! docker compose up -d --no-build --wait \
    --wait-timeout "${STARTUP_TIMEOUT:-120}"; then
    docker compose ps -a
    exit 1
fi

# Validate and reload NGINX before running integration checks.
docker compose exec -T nginx nginx -t
docker compose exec -T nginx nginx -s reload

./scripts/validate.sh

echo "Ready at http://127.0.0.1"