#!/usr/bin/env bash
set -euo pipefail

release="$GITHUB_SHA-$GITHUB_RUN_ID-$GITHUB_RUN_ATTEMPT"
local_image="octopus-app:$GITHUB_SHA"
image="$REPOSITORY:$release"

validate_inputs() {
    if [[ ! "$INSTANCE_ID" =~ ^i-[0-9a-f]+$ ]]; then
        echo "Invalid instance ID" >&2
        return 1
    fi

    if [[ ! "$REPOSITORY" =~ ^[0-9]{12}\.dkr\.ecr\.us-east-1\.amazonaws\.com/octopus-app$ ]]; then
        echo "Invalid ECR repository" >&2
        return 1
    fi

    if [[ ! "$release" =~ ^[0-9a-f]{40}-[0-9]+-[0-9]+$ ]]; then
        echo "Invalid release" >&2
        return 1
    fi
}

publish_image() {
    local registry architecture
    registry=$(cut -d/ -f1 <<< "$REPOSITORY")

    docker load -i /tmp/octopus.tar

    architecture=$(docker image inspect --format '{{.Architecture}}' "$local_image")

    if [[ "$architecture" != amd64 ]]; then
        echo "Expected amd64, got $architecture" >&2
        return 1
    fi

    aws ecr get-login-password |
        docker login --username AWS --password-stdin "$registry"

    docker tag "$local_image" "$image"
    docker push "$image"
}

start_deployment() {
    local bundle parameters

    # Send only tracked runtime files. The server keeps its own .env.
    bundle=$(git archive --format=tar.gz HEAD \
        compose.yaml .env.example mongodb/init.js nginx/nginx.conf \
        scripts/setup.sh scripts/validate.sh scripts/deploy.sh | base64 -w0)

    # Convert the remote commands into the JSON format required by SSM.
    parameters=$(jq -Rs '{commands: [.], executionTimeout: ["480"]}' <<REMOTE
set -eu
cd /opt/octopus
echo '$bundle' | base64 -d | tar --overwrite -xz
bash scripts/deploy.sh '$image'
REMOTE
    )

    echo "Starting deployment via SSM. Command ID follows"

    aws ssm send-command \
        --document-name AWS-RunShellScript \
        --instance-ids "$INSTANCE_ID" \
        --parameters "$parameters" \
        --timeout-seconds 60 \
        --query Command.CommandId \
        --output text
}

wait_for_deployment() {
    local attempt result

    for attempt in {1..60}; do
        echo "Checking deployment ($attempt/60)"

        result=$(aws ssm get-parameter \
            --name /octopus/deployment-status \
            --query Parameter.Value \
            --output text)

        if [[ "$result" == "$release:success" ]]; then
            echo "Deployment verified"
            return 0

        elif [[ "$result" == "$release:failed" ]]; then
            echo "Deployment failed" >&2
            return 1
        fi

        sleep 10
    done

    echo "Deployment timed out" >&2
    return 1
}

validate_inputs
publish_image
start_deployment
wait_for_deployment