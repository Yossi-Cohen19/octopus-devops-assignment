#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."

url=http://127.0.0.1

fail() {
    echo "[FAIL] $*" >&2
    exit 1
}

get() {
    curl -fsS --connect-timeout 3 --max-time 10 "$url$1"
}

# Verify container health.
for service in mongodb app-01 app-02 nginx; do
    id=$(docker compose ps -q "$service")

    [[ -n "$id" ]] || fail "$service is missing"

    health=$(docker inspect -f '{{.State.Health.Status}}' "$id")

    [[ "$health" == healthy ]] || fail "$service is $health"

    echo "[PASS] $service is healthy"
done

# Check each replica directly so NGINX cannot hide a failure.
for service in app-01 app-02; do
    docker compose exec -T "$service" node -e '
        fetch("http://127.0.0.1:3000/ready", {
            signal: AbortSignal.timeout(8000)
        })
        .then(response => process.exit(response.status === 200 ? 0 : 1))
        .catch(() => process.exit(1))
    ' || fail "$service is not ready"

    echo "[PASS] $service is ready"
done

# Verify readiness through NGINX.
get /ready |
    jq -e '.status == "ready" and .database == "connected"' >/dev/null ||
    fail "Application is not ready"

echo "[PASS] Application is ready"

# Read the current apple quantity directly from MongoDB.
db_qty=$(docker compose exec -T mongodb mongosh --quiet --eval '
    const env = process.env;
    const database = db.getSiblingDB(env.MONGODB_DATABASE);

    database.auth(
        env.MONGODB_APP_USERNAME,
        env.MONGODB_APP_PASSWORD
    );

    print(database.fruits.findOne({ name: "apples" }).qty);
') || fail "MongoDB query failed"

[[ "$db_qty" =~ ^[0-9]+$ ]] || fail "Invalid MongoDB quantity"

# Compare the database, API and rendered HTML.
api_qty=$(get /api/apples | jq -er '.qty') ||
    fail "API request failed"

html=$(get /) || fail "Page request failed"

[[ "$html" == *'Hello, World!'* ]] || fail "Missing greeting"

html_qty=$(printf '%s' "$html" | tr -d '[:space:]' |
    sed -n 's/.*id="apple-quantity">\([0-9][0-9]*\)<\/span>.*/\1/p')

[[ "$db_qty" == "$api_qty" && "$db_qty" == "$html_qty" ]] ||
    fail "Quantity mismatch: database=$db_qty API=$api_qty HTML=$html_qty"

echo "[PASS] Database, API and HTML agree on $db_qty apples"

# Verify that both replicas receive traffic.
first=0
second=0

for ((i=0; i<20; i++)); do
    replica=$(get /health |
        jq -er 'select(.status == "healthy") | .instance') ||
        fail "Health request failed"

    case "$replica" in
        app-01) first=$((first + 1)) ;;
        app-02) second=$((second + 1)) ;;
        *) fail "Unexpected replica: $replica" ;;
    esac
done

(( first && second )) || fail "Only one replica received traffic"

echo "[PASS] Requests served: app-01=$first app-02=$second"