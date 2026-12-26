# Octopus Apple Inventory

A Hello World page shows **5 apples** on a fresh installation. Each request reads the current quantity from MongoDB and renders it in HTML. NGINX distributes requests between two Node.js containers.

## Run locally

Use a Linux Docker engine with Buildx and Docker Compose v2 supporting `--wait`. The host needs Git, Bash, Make, OpenSSL, curl and jq. Free port 80 on `127.0.0.1` and allow outbound access to download images and dependencies. AWS credentials and a local Node.js installation are unnecessary.

```bash
git clone https://github.com/Yossi-Cohen19/octopus-devops-assignment.git
cd octopus-devops-assignment
make setup
```

Open [http://127.0.0.1/](http://127.0.0.1/). To check the same record from a terminal, run `curl -fsS http://127.0.0.1/api/apples | jq`.

```json
{ "name": "apples", "qty": 5, "rating": 3 }
```

[Setup](scripts/setup.sh) generates credentials in `.env` on first use, builds one image for both replicas, waits for all four containers and runs [validation](scripts/validate.sh). Without Make, run `./scripts/setup.sh` directly.

Keep `.env` private and retain it with the MongoDB volume. If setup detects an existing `octopus_mongodb_data` volume without its credentials, restore the original `.env` or use a clean Docker engine. Another clone on the same engine shares the `octopus` Compose project.

## Request path and network boundaries

```mermaid
flowchart TD
    Browser["Browser"] -->|"HTTP · host port 80"| N["NGINX"]
    N -->|"frontend"| A["app-01 · Node.js · 3000"]
    N -->|"frontend"| B["app-02 · Node.js · 3000"]
    A -->|"internal backend"| M[("MongoDB · 27017")]
    B -->|"internal backend"| M
    M --> V[("mongodb_data volume")]
```

[Compose](compose.yaml) publishes only NGINX. Both replicas join the frontend and backend networks. MongoDB joins only the internal backend. Each replica runs as the `node` user with a read-only root filesystem and a read-only database account.

[MongoDB initialization](mongodb/init.js) seeds apples, bananas, oranges and avocados and creates a unique index on fruit names. The [Express routes](app/src/app.js) share the same lookup for `/` and `/api/apples`. A missing apple record returns HTTP 404. A database outage returns HTTP 503.

[NGINX](nginx/nginx.conf) can retry a request against the other replica if one fails. The replicas share one host, one proxy and one database. A failure of any of those shared components can interrupt service.

## Verify and operate

| Command | What to expect |
| --- | --- |
| `make status` | Four healthy containers |
| `make validate` | Matching quantities in MongoDB, the API and HTML, with both replicas serving traffic |
| `make test` | 17 application tests using a simulated database |
| `make logs` | The last 50 log lines per service, followed by live output |
| `make down` | Containers and networks removed, database volumes retained |

Use `/nginx-health` to check the proxy, `/health` to identify the responding replica, `/ready` to verify database connectivity and `/version` to check the running build.

### Try a local failover

Run this on the local test stack. While `app-01` is stopped, expect `app-02` to answer and the inventory to remain available.

```bash
docker compose stop app-01
curl -fsS http://127.0.0.1/health | jq
curl -fsS http://127.0.0.1/api/apples | jq
docker compose up -d --no-deps --no-build --wait app-01
sleep 15
make validate
```

### Recorded checks

- **Clean installation** — On Ubuntu 26.04 ARM64 with an empty Docker engine and prerequisites installed, `make setup` took about 40 seconds. All 17 application tests passed.
- **Persistence** — I changed the apple quantity from 5 to 17. Both the API and HTML reflected the change. After `make down` and `make setup` the quantity was still 17. I then restored it to 5.
- **Failover** — With `app-01` stopped, `app-02` served all 100 test requests. Both replicas served traffic after recovery.

## AWS deployment

The local setup above is sufficient to evaluate the application. The [AWS deployment run](https://github.com/Yossi-Cohen19/octopus-devops-assignment/actions/runs/51984502517) also shows the build, integration checks and release of commit `17d8331`.

```mermaid
flowchart TD
    PR["Pull request"] --> CI["Ubuntu runner · test and validate"]
    Main["Push or manual run on main"] --> CI
    CI -->|"main only · successful checks"| Image["Tested image artifact"]
    Image --> CD["GitHub Actions · OIDC"]
    CD -->|"Push immutable tag"| ECR["Amazon ECR"]
    CD -->|"Send runtime files and command"| SSM["Systems Manager"]
    SSM --> EC2["Ubuntu EC2 · Docker Compose"]
    ECR -->|"Pull image"| EC2
    EC2 -->|"Report release result"| PS["Parameter Store"]
    PS -->|"Check matching release ID"| CD
```

[CI](.github/workflows/ci.yml) runs ShellCheck, the application tests and a fresh Compose deployment. On `main`, the [release job](.github/workflows/cd.yml) uses the tested image. [The runner](scripts/release.sh) tags it with the commit SHA, run ID and attempt, then sends the runtime configuration through SSM. Database credentials stay on the host.

[The EC2 deployment script](scripts/deploy.sh) pulls the image, reuses the setup checks, verifies the running version and reports the result to `/octopus/deployment-status`. A failure or timeout fails the job. Rollback is manual.

<details>
<summary>Infrastructure and deployment prerequisites</summary>

[Terraform](terraform/main.tf) provisions a dedicated VPC in `us-east-1`, one public subnet, an Ubuntu 24.04 AMD64 `t3.small` instance with an encrypted root disk, ECR and separate IAM roles for GitHub and EC2. The host is managed through SSM without inbound SSH. Only HTTP port 80 is allowed from the configured IPv4 address by default. The demo uses HTTP and keeps public access disabled.

1. Use Terraform 1.6 or later with AWS credentials for the target account. The account must already have the GitHub OIDC provider with audience `sts.amazonaws.com`.
2. Set `TF_VAR_account_id`, `TF_VAR_http_cidr` (one IPv4 address with `/32`) and `TF_VAR_github_subject`. The [input validation](terraform/variables.tf) expects this repository’s ID-based OIDC subject for `main`. Forks must adapt it to their own repository.
3. Run `terraform -chdir=terraform init` and `terraform -chdir=terraform plan`. Review the plan before applying it. AWS resources incur charges. Keep the local Terraform state private and preserve it for later updates and teardown.
4. After provisioning, map the Terraform outputs to GitHub Actions repository variables.

| Terraform output | Repository variable |
| --- | --- |
| `instance_id` | `OCTOPUS_INSTANCE_ID` |
| `ecr_url` | `OCTOPUS_ECR_URL` |
| `deploy_role_arn` | `OCTOPUS_DEPLOY_ROLE_ARN` |

Wait for [host initialization](terraform/user-data.sh) to finish before triggering the CI workflow on `main`. Terraform provisions the host separately from the application pipeline. The MongoDB volume survives container recreation, but replacing or destroying the EC2 host can remove the data.

</details>

## AI usage disclosure

I used ChatGPT for architecture discussions, code and configuration templates, Node.js implementation, test design, troubleshooting and documentation. I ran the local and cloud deployments and reviewed the results.
