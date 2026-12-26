# Octopus Apple Inventory

A Hello World page displays the current apple count from MongoDB. A fresh installation shows **5 apples**. NGINX distributes requests between two Node.js replicas, each running in its own container.

## Quick start

The local demo runs without AWS credentials or Terraform. Install Git, Bash, Make, OpenSSL, curl, jq and Docker with Buildx and Compose v2 supporting `--wait`. Use Linux containers and make sure port 80 is free on `127.0.0.1`.

```bash
git clone https://github.com/Yossi-Cohen19/octopus-devops-assignment.git
cd octopus-devops-assignment
make setup
```

Open [http://127.0.0.1/](http://127.0.0.1/) or query the API.

```bash
curl -fsS http://127.0.0.1/api/apples | jq
```

A fresh database returns the following record.

```json
{ "name": "apples", "qty": 5, "rating": 3 }
```

[Setup](scripts/setup.sh) generates credentials in `.env`, builds the application image, starts four containers and runs [integration checks](scripts/validate.sh). Without Make, use `./scripts/setup.sh`.
Keep `.env` private and retain it with the MongoDB volume. Two clones on the same Docker engine share the `octopus` Compose project. If the data volume exists but `.env` is missing, restore the original file or use a clean Docker engine.

## Architecture

```mermaid
flowchart TD
    Browser["Browser"] -->|"HTTP · port 80"| N["NGINX"]
    N -->|"frontend"| A["app-01 · Node.js · 3000"]
    N -->|"frontend"| B["app-02 · Node.js · 3000"]
    A -->|"internal backend"| M[("MongoDB · 27017")]
    B -->|"internal backend"| M
    M --> V[("mongodb_data volume")]
```

[Docker Compose](compose.yaml) publishes only NGINX. The replicas join both networks and run as the non-root `node` user with read-only root filesystems. MongoDB joins only the internal backend network.

[MongoDB initialization](mongodb/init.js) seeds apples, bananas, oranges and avocados, creates a unique index on fruit names and grants the application read-only access. Both [Express routes](app/src/app.js) read the current quantity on every request.

[NGINX](nginx/nginx.conf) can retry a request on the other replica if one becomes unavailable. The host, proxy and database are each single points of failure.

## Operations and tests

| Command | Purpose |
| --- | --- |
| `make setup` | Build, start and validate the stack |
| `make status` | Show container health and published ports |
| `make validate` | Compare MongoDB, API and HTML quantities and check both replicas |
| `make test` | Run 17 application tests with a simulated database |
| `make logs` | Follow service logs |
| `make down` | Remove containers and networks while keeping database volumes |

Use `/nginx-health` to check the proxy, `/health` for application liveness, `/ready` for database connectivity and `/version` for the running build. The `X-Served-By` response header identifies the application replica.

### Try a local failover

```bash
docker compose stop app-01
curl -fsS http://127.0.0.1/health | jq
curl -fsS http://127.0.0.1/api/apples | jq
docker compose up -d --no-deps --no-build --wait app-01
sleep 15
make validate
```

### Recorded results

- **Clean installation** — On Ubuntu 26.04 ARM64 with prerequisites installed and an empty Docker engine, `make setup` took about 40 seconds.
- **Persistence** — Changing the quantity from 5 to 17 updated both the API and HTML. The value remained 17 after `make down` and `make setup`. I then restored it to 5.
- **Failover** — With `app-01` stopped, `app-02` served all 100 test requests. Both replicas received traffic after recovery.

## CI/CD on AWS

```mermaid
flowchart TD
    PR["Pull request"] --> CI["Ubuntu runner · build and test"]
    Main["Push or manual run on main"] --> CI
    CI -->|"Successful main run"| Artifact["Tested image"]
    Artifact --> CD["GitHub Actions · OIDC"]
    CD -->|"Push immutable tag"| ECR["Amazon ECR"]
    CD -->|"Send deployment command"| SSM["Systems Manager"]
    SSM --> Host["EC2 · Docker Compose"]
    ECR -->|"Pull image"| Host
    Host -->|"Report result"| Status["Parameter Store"]
    Status -->|"Verify release ID"| CD
```

[CI](.github/workflows/ci.yml) runs ShellCheck, application tests and a fresh Compose installation. On `main`, [CD](.github/workflows/cd.yml) publishes the tested image to ECR using the commit SHA, run ID and attempt as the tag.

[The runner](scripts/release.sh) sends tracked runtime files to EC2 through SSM. [The host](scripts/deploy.sh) pulls the image, validates the stack, checks the running version and reports the result through `/octopus/deployment-status`. A failure or timeout fails the workflow. Rollback is manual.

[View a successful build and deployment](https://github.com/Yossi-Cohen19/octopus-devops-assignment/actions/runs/51988935118).

## Terraform and remote state

[Terraform](terraform/main.tf) provisions a dedicated VPC, a public subnet, one Ubuntu 24.04 AMD64 EC2 instance, an encrypted root disk, ECR and separate IAM roles for GitHub and EC2 in `us-east-1`. SSM provides management access without inbound SSH. HTTP access defaults to one IPv4 address. Replacing the host can remove local database data.

| Terraform directory | Manages | State location |
| --- | --- | --- |
| `terraform/bootstrap/` | Private S3 bucket, versioning, encryption and public access blocking | Local, backed up separately |
| `terraform/` | Application infrastructure | S3 at `octopus/terraform.tfstate` |

The [S3 backend](terraform/backend.tf) uses native state locking with `use_lockfile = true`. The bucket name is supplied during initialization. The application deployment workflow does not run Terraform or need access to the state bucket.

<details>
<summary>Optional AWS setup for infrastructure operators</summary>

Run commands from the repository root with Terraform 1.10+, the AWS CLI and credentials for the intended account. AWS resources incur charges.

**New environment** — Follow the [bootstrap instructions](terraform/STATE.md) once to create a unique bucket. Preserve the bootstrap state and bucket name privately.

**Existing environment** — Skip bootstrap. Obtain the original bucket name and confirm access to the intended AWS account. A new clone does not contain the bootstrap state.

**Existing local Terraform state** — Follow the migration instructions in the state guide before initialization. Back up the local state first.

For a fresh checkout, set `BUCKET` to the correct bucket name and initialize the backend.

```bash
export TF_VAR_account_id=$(aws sts get-caller-identity --query Account --output text)
terraform -chdir=terraform init -backend-config="bucket=${BUCKET:?Set BUCKET first}"
terraform -chdir=terraform state list
```

Before planning, set `TF_VAR_http_cidr` to an IPv4 address with a `/32` prefix and `TF_VAR_github_subject` to the exact GitHub OIDC subject for `main`. The AWS account must have a GitHub OIDC provider with audience `sts.amazonaws.com`. Forks must adapt the [repository-specific validation](terraform/variables.tf) to their own repository before deploying.

Run `terraform -chdir=terraform plan` and review the intended changes before applying. For an existing stack, stop if the state is unexpectedly empty or the plan proposes recreating resources.

After provisioning, configure these GitHub Actions repository variables.

| Terraform output | GitHub variable |
| --- | --- |
| `instance_id` | `OCTOPUS_INSTANCE_ID` |
| `ecr_url` | `OCTOPUS_ECR_URL` |
| `deploy_role_arn` | `OCTOPUS_DEPLOY_ROLE_ARN` |

Wait for [host initialization](terraform/user-data.sh) to complete and SSM to report the instance online before triggering the workflow on `main`.

</details>

## AI usage disclosure

I used ChatGPT for architecture discussions, code and configuration templates, Node.js implementation, test design, troubleshooting and documentation. I ran the local and cloud deployments and reviewed the results.