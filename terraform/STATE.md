# Terraform Remote State

The application infrastructure uses an Amazon S3 backend with native
Terraform state locking.

Remote state is required only for AWS provisioning. The local Docker
Compose environment works independently of AWS.

## Design

| Component | Configuration |
| --- | --- |
| Backend | Amazon S3 |
| Region | us-east-1 |
| State key | octopus/terraform.tfstate |
| State locking | S3 native lockfile |
| Encryption | SSE-S3 |
| Versioning | Enabled |
| Public access | Blocked |

Terraform 1.10 or later is required for native S3 state locking.
No DynamoDB table is required.

## Bootstrap

The bootstrap configuration manages the S3 bucket separately from
the application infrastructure.

The bucket must exist before Terraform can initialize the S3 backend.

The bootstrap configuration uses local state. Keep a secure backup of
that state for future bucket management.

## New AWS environment

Run all commands from the repository root.

### 1. Verify AWS credentials

```bash
aws sts get-caller-identity
```

```bash
export TF_VAR_account_id=$(aws sts get-caller-identity \
  --query Account \
  --output text)
```

### 2. Create the state bucket

```bash
terraform -chdir=terraform/bootstrap init

terraform -chdir=terraform/bootstrap plan

terraform -chdir=terraform/bootstrap apply
```

Review the proposed changes before confirming.

### 3. Retrieve the bucket name

```bash
BUCKET=$(terraform -chdir=terraform/bootstrap output -raw bucket_name)

echo "$BUCKET"
```

The bucket name is supplied during backend initialization, allowing
each AWS environment to use its own bucket.

### 4. Initialize the application backend

```bash
terraform -chdir=terraform init \
  -backend-config="bucket=$BUCKET" \
  -backend-config="allowed_account_ids=[\"$TF_VAR_account_id\"]"
```

### 5. Validate the infrastructure

Configure the remaining Terraform variables as described in the
[main README](../README.md).

```bash
terraform -chdir=terraform validate

terraform -chdir=terraform plan \
  -lock-timeout=30s
```

Review the plan before provisioning AWS resources.

## Existing environment

When working with an existing deployment, use its existing bucket
name and AWS account.

Skip bucket creation and initialize the backend using the commands
in step 4.

Verify the state before applying changes.

```bash
terraform -chdir=terraform state list

terraform -chdir=terraform plan \
  -lock-timeout=30s
```

## Migrating existing local state

Before migrating an existing deployment, back up the local state
and ensure that no other Terraform operation is running.

After creating the bucket, run the following command instead of
the standard backend initialization.

```bash
terraform -chdir=terraform init \
  -migrate-state \
  -backend-config="bucket=$BUCKET" \
  -backend-config="allowed_account_ids=[\"$TF_VAR_account_id\"]"
```

Confirm the migration after verifying the source and destination.

Verify that the managed resources and outputs match the previous
state and that Terraform reports no unexpected changes.

## State management

- Never commit Terraform state files, backups or saved plans.
- Keep the bootstrap state backed up securely.
- Use S3 versioning to retain previous state snapshots.
- Keep state locking enabled during Terraform operations.
- Avoid concurrent infrastructure changes.
- Review the active AWS account before applying changes.

The state bucket has deletion protection through Terraform's
`prevent_destroy` lifecycle rule.

Destroying the application infrastructure leaves the independently
managed state bucket in place.