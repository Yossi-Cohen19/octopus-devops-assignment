# Octopus Apple Inventory

A Node.js application reads the apple count from MongoDB on every page request.
NGINX distributes requests between two Express replicas. Both serve the same
HTML page and identify themselves in the `X-Served-By` response header.

## Quick start

From the repository root, run the following command with Docker Engine,
Docker Compose v2 or later with `--wait`, Bash, OpenSSL, curl and jq installed.
Port 80 must be free on the loopback interface. Make is optional.

```bash
./scripts/setup.sh
```

Open [the inventory](http://127.0.0.1/). A fresh database contains five apples.
The first run generates local credentials in `.env`. Keep this file private
and preserve it while reusing the database volume.

## Architecture

```mermaid
flowchart TD
    Browser -->|"127.0.0.1:80"| N["NGINX"]
    N -->|"frontend"| A["app-01:3000"]
    N -->|"frontend"| B["app-02:3000"]
    A -->|"internal backend"| M[("MongoDB:27017")]
    B -->|"internal backend"| M
    M --> V[("Named data volume")]
```

Only NGINX publishes a host port. The replicas run as the node user with
a read-only root filesystem and use a read-only MongoDB account.
The two replicas tolerate a single application outage. The Docker host,
NGINX and the database are each single points of failure.

## Operations

| Command | Purpose |
| --- | --- |
| `make setup` | Build once, start services, wait for health and verify the stack |
| `make test` | Run the 17 Node.js tests with a simulated database |
| `make validate` | Compare MongoDB, API and HTML values and exercise both replicas |
| `make status` | Show service states and published ports |
| `make logs` | Follow the last 50 log lines per service |
| `make down` | Stop and remove containers and networks while retaining data |

Use `/nginx-health` for the proxy, `/health` for application liveness,
`/ready` for database connectivity, `/version` for build information and
`/api/apples` for the current record.

## AI Usage Disclosure

I used ChatGPT for architecture discussions, code and template generation,
test design, troubleshooting and documentation. I ran local checks and
reviewed the results during development.