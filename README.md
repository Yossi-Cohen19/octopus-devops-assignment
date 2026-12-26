# Octopus Apple Inventory

A containerized Hello World application that displays the current apple
quantity from MongoDB. A fresh installation starts with **5 apples**.

NGINX distributes requests between two Node.js replicas. Docker Compose
manages the local environment, while Terraform and GitHub Actions provide
an optional AWS deployment.

## Quick start

### Prerequisites

- Docker Engine with Linux containers
- Docker Compose v2 supporting `--wait`
- Docker Buildx
- Git, Bash, Make, OpenSSL, curl and jq
- Port 80 available on `127.0.0.1`

Local deployment requires no AWS credentials, Terraform installation
or local Node.js runtime.

### Installation

```bash
git clone https://github.com/Yossi-Cohen19/octopus-devops-assignment.git
cd octopus-devops-assignment

make setup
```

Open [http://127.0.0.1](http://127.0.0.1).

Alternatively, query the API.

```bash
curl -fsS http://127.0.0.1/api/apples | jq
```

Expected response on a fresh installation:

```json
{
  "name": "apples",
  "qty": 5,
  "rating": 3
}
```

The [setup script](scripts/setup.sh) generates local credentials,
builds the application image, starts the containers, validates NGINX
and runs integration checks.

Without Make, run `./scripts/setup.sh`.

Keep the generated `.env` file private and retain it with the MongoDB
volume. Two clones on the same Docker engine share the `octopus`
Compose project.

If the database volume exists but `.env` is missing, restore the original
credentials before starting the application.

## Architecture

```mermaid
flowchart TD
    Browser["Browser"] -->|"HTTP · Port 80"| N["NGINX"]

    N -->|"Frontend network"| A["app-01 · Node.js · 3000"]
    N -->|"Frontend network"| B["app-02 · Node.js · 3000"]

    A -->|"Internal backend network"| M[("MongoDB · 27017")]
    B -->|"Internal backend network"| M

    M --> V[("Persistent Docker Volume")]
```

### Components

| Component | Responsibility |
| --- | --- |
| NGINX | Reverse proxy, load balancing and upstream retries |
| Node.js | HTTP API and server-side HTML rendering |
| MongoDB | Persistent fruit inventory |
| Docker Compose | Container orchestration, networking and health checks |
| Terraform | AWS infrastructure provisioning |
| GitHub Actions | Automated testing and deployment |

### Design decisions

- Each component runs in its own Linux container.
- Both application replicas use the same Docker image.
- Only NGINX publishes a host port.
- MongoDB is isolated on an internal Docker network.
- Application containers run as a non-root user with read-only root filesystems.
- The application uses a dedicated read-only MongoDB account.
- MongoDB data persists across container restarts and recreation.
- Health checks coordinate service startup.

Docker Compose keeps the deployment reproducible on a single host.
Both replicas share the same host, proxy and database, which remain
single points of failure.

## Database

The [initialization script](mongodb/init.js) creates the application
user, seeds the inventory and creates a unique index on fruit names.

| ID | Name | Quantity | Rating | Microsieverts |
| --- | --- | ---: | ---: | ---: |
| 1 | apples | 5 | 3 | |
| 2 | bananas | 7 | 1 | 0.1 |
| 3 | oranges | 6 | 2 | |
| 4 | avocados | 3 | 5 | |

The application reads the current apple quantity from MongoDB on every
request. Existing inventory values are preserved during repeated
initialization.

## Operations

| Command | Purpose |
| --- | --- |
| `make setup` | Build, start and validate the environment |
| `make status` | Display container status |
| `make validate` | Run integration checks |
| `make test` | Run 17 application tests |
| `make logs` | Follow container logs |
| `make down` | Remove containers and networks while retaining database volumes |

### Endpoints

| Endpoint | Purpose |
| --- | --- |
| `/` | HTML inventory page |
| `/api/apples` | Current apple inventory |
| `/health` | Application liveness |
| `/ready` | MongoDB connectivity |
| `/version` | Application version and serving instance |
| `/nginx-health` | NGINX availability |

## Testing and validation

The project includes application tests using a simulated database
and integration checks against running containers.

```bash
make test
make validate
```

The [validation script](scripts/validate.sh) checks:

- Container health
- Database connectivity from each application replica
- Application readiness through NGINX
- Matching apple quantities in MongoDB, the API and HTML
- Traffic distribution across both replicas

### Load balancing

```bash
for i in {1..20}; do
    curl -fsS http://127.0.0.1/health | jq -r '.instance'
done | sort | uniq -c
```

Both replicas should receive requests.

### Failover demonstration

Stop one replica and verify that the remaining replica serves requests.

```bash
docker compose stop app-01

curl -fsS http://127.0.0.1/health | jq

curl -fsS http://127.0.0.1/api/apples | jq
```

Restore the replica and validate the environment.

```bash
docker compose up -d --no-deps --no-build --wait app-01

sleep 15

make validate
```

### Recorded results

- **Clean installation** — Provisioning completed in approximately
  40 seconds on Ubuntu 26.04 ARM64 with an empty Docker engine
  and prerequisites installed.
- **Persistence** — Changing the apple quantity from 5 to 17 updated
  both the API and HTML. The value remained 17 after stopping and
  recreating the environment. The original quantity was then restored.
- **Failover** — With `app-01` stopped, `app-02` successfully served
  all 100 test requests. Both replicas received traffic after recovery.

## CI/CD on AWS

```mermaid
flowchart TD
    PR["Pull Request"] --> CI["GitHub Actions"]
    Main["Push to main"] --> CI

    CI --> Tests["Application and integration tests"]
    CI --> TF["Terraform validation"]

    Tests --> Gate["Successful checks"]
    TF --> Gate

    Gate -->|"Main branch only"| CD["Deployment via OIDC"]

    CD -->|"Push tested image"| ECR["Amazon ECR"]
    CD -->|"Send deployment command"| SSM["AWS Systems Manager"]

    SSM --> EC2["Ubuntu EC2"]
    ECR -->|"Pull image"| EC2

    EC2 -->|"Report deployment status"| PS["Parameter Store"]
    PS -->|"Verify release ID"| CD
```

### Continuous integration

The [CI workflow](.github/workflows/ci.yml) runs on pull requests
to `main`, pushes to `main` and manual workflow dispatches.

Two jobs run in parallel.

**Build and Test**

- ShellCheck validation
- Node.js application tests
- Clean Docker Compose provisioning
- NGINX configuration validation
- Integration and load balancing checks
- Verification of all four MongoDB seed records

**Terraform Validation**

- Recursive formatting checks
- Provider initialization without backend access
- Validation of both infrastructure and bootstrap configurations

### Continuous deployment

After both jobs succeed on `main`, the
[CD workflow](.github/workflows/cd.yml) deploys the tested application
image to AWS.

1. Download the tested Docker image artifact.
2. Authenticate to AWS using GitHub OIDC.
3. Publish the image to ECR with a unique release tag.
4. Send runtime files and deployment commands through SSM.
5. Pull and deploy the image on EC2.
6. Verify application health and the deployed commit.
7. Report the deployment result through Parameter Store.

The [release script](scripts/release.sh) runs on the GitHub Actions
runner. The [deployment script](scripts/deploy.sh) runs on EC2.

Database credentials remain on the EC2 host.

A failed deployment or verification timeout fails the workflow.
Rollback is manual.

[View GitHub Actions runs](https://github.com/Yossi-Cohen19/octopus-devops-assignment/actions)

## AWS infrastructure

The [Terraform configuration](terraform/main.tf) provisions:

- Dedicated VPC and public subnet
- Internet Gateway and route table
- Security Group with restricted HTTP access
- Ubuntu 24.04 EC2 instance
- Encrypted EBS root volume
- Private ECR repository with immutable image tags
- Separate IAM roles for EC2 and GitHub Actions
- SSM Parameter Store for deployment status

The deployment uses `us-east-1` and a single `t3.small` instance.

HTTP access is restricted to a configured IPv4 address by default.
Public access can be explicitly enabled using `enable_public_access`.

The instance is managed through AWS Systems Manager without inbound SSH.

The EC2 host stores MongoDB data locally. Replacing or destroying the
instance may remove that data.

## Terraform remote state

| Directory | Responsibility | State |
| --- | --- | --- |
| `terraform/bootstrap/` | S3 backend provisioning | Local |
| `terraform/` | Application infrastructure | Amazon S3 |

The [S3 backend](terraform/backend.tf) uses:

- Native Terraform state locking
- S3 versioning
- Server-side encryption
- Public access blocking

The bucket name is supplied during initialization so each deployment
can use its own backend.

The application deployment workflow does not require access to
Terraform state.

<details>
<summary>Optional AWS provisioning instructions</summary>

### Prerequisites

- Terraform 1.10 or later
- AWS CLI with credentials for the intended account
- GitHub Actions OIDC provider in AWS IAM
- OIDC audience configured for `sts.amazonaws.com`

AWS resources incur charges.

### Backend initialization

For a new environment, follow the
[remote state guide](terraform/STATE.md) to create the S3 bucket.

For an existing environment, reuse the original bucket and preserve
the bootstrap state.

For migration from local state, follow the migration instructions
in the same guide before initializing the backend.

Set `BUCKET` to the correct bucket name and run:

```bash
export TF_VAR_account_id=$(aws sts get-caller-identity \
  --query Account \
  --output text)

terraform -chdir=terraform init \
  -backend-config="bucket=${BUCKET:?Set BUCKET first}" \
  -backend-config="allowed_account_ids=[\"$TF_VAR_account_id\"]"

terraform -chdir=terraform state list
```

### Infrastructure provisioning

Configure the remaining Terraform variables.

| Variable | Purpose |
| --- | --- |
| `TF_VAR_account_id` | Target AWS account |
| `TF_VAR_http_cidr` | Allowed IPv4 address with a `/32` prefix |
| `TF_VAR_github_subject` | GitHub OIDC subject for the main branch |
| `TF_VAR_enable_public_access` | Optional public HTTP access |

Forks must adapt the repository-specific OIDC validation in
[variables.tf](terraform/variables.tf).

```bash
terraform -chdir=terraform validate

terraform -chdir=terraform plan
```

Review the plan before applying changes.

For an existing deployment, stop if the state is unexpectedly empty
or Terraform proposes recreating infrastructure.

```bash
terraform -chdir=terraform apply
```

### GitHub Actions configuration

Configure the following repository variables using Terraform outputs.

| Terraform output | GitHub Actions variable |
| --- | --- |
| `instance_id` | `OCTOPUS_INSTANCE_ID` |
| `ecr_url` | `OCTOPUS_ECR_URL` |
| `deploy_role_arn` | `OCTOPUS_DEPLOY_ROLE_ARN` |

Wait for [host initialization](terraform/user-data.sh) to complete
and SSM to report the instance online before triggering deployment.

</details>

## AI usage disclosure

I used ChatGPT for architecture discussions, code and configuration
templates, Node.js implementation, test design, troubleshooting and
documentation.

I performed the local and cloud deployments and reviewed the results.