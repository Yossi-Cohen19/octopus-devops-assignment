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

for service in mongodb app-01 app-02 nginx; do
    id=$(docker compose ps -q "$service")
    [[ -n "$id" ]] || fail "$service is missing"
    health=$(docker inspect -f '{{.State.Health.Status}}' "$id")
    [[ "$health" == healthy ]] || fail "$service is $health"
    echo "[PASS] $service is healthy"
done

get /ready | jq -e '.status == "ready" and .database == "connected"' >/dev/null ||
    fail "Application is not ready"
echo "[PASS] Application is ready"

# Compare the current value across the database, API and rendered page.
db_qty=$(docker compose exec -T mongodb mongosh --quiet --eval '
    const env = process.env;
    const database = db.getSiblingDB(env.MONGODB_DATABASE);
    database.auth(env.MONGODB_APP_USERNAME, env.MONGODB_APP_PASSWORD);
    print(database.fruits.findOne({ name: "apples" }).qty);
') || fail "MongoDB query failed"

[[ "$db_qty" =~ ^[0-9]+$ ]] || fail "Invalid MongoDB quantity"
api_qty=$(get /api/apples | jq -er '.qty') || fail "API request failed"
html=$(get /) || fail "Page request failed"
[[ "$html" == *'Hello, World!'* ]] || fail "Missing greeting"
html_qty=$(printf '%s' "$html" | tr -d '[:space:]' |
    sed -n 's/.*id="apple-quantity">\([0-9][0-9]*\)<\/span>.*/\1/p')

[[ "$db_qty" == "$api_qty" && "$db_qty" == "$html_qty" ]] ||
    fail "Quantity mismatch: database=$db_qty API=$api_qty HTML=$html_qty"
echo "[PASS] Database, API and HTML agree on $db_qty apples"

# Check distribution without assuming an exact 50/50 split.
first=0
second=0
for ((i=0; i<20; i++)); do
    replica=$(get /health | jq -er 'select(.status == "healthy") | .instance') ||
        fail "Health request failed"
    case "$replica" in
        app-01) first=$((first + 1)) ;;
        app-02) second=$((second + 1)) ;;
        *) fail "Unexpected replica: $replica" ;;
    esac
done

(( first && second )) || fail "Only one replica received traffic"
echo "[PASS] Requests served: app-01=$first app-02=$second"