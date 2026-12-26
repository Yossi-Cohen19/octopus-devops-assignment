terraform {
  required_version = ">= 1.6"
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.0"
    }
  }
}

provider "aws" {
  region              = "us-east-1"
  allowed_account_ids = [var.account_id]
  default_tags {
    tags = { Project = "octopus", ManagedBy = "Terraform" }
  }
}

resource "aws_ecr_repository" "app" {
  name                 = "octopus-app"
  image_tag_mutability = "IMMUTABLE"
}

data "aws_ssm_parameter" "ubuntu" {
  name = "/aws/service/canonical/ubuntu/server/24.04/stable/current/amd64/hvm/ebs-gp3/ami-id"
}

resource "aws_instance" "demo" {
  ami                         = data.aws_ssm_parameter.ubuntu.value
  instance_type               = "t3.small"
  subnet_id                   = aws_subnet.public.id
  associate_public_ip_address = true
  vpc_security_group_ids      = [aws_security_group.web.id]
  iam_instance_profile        = aws_iam_instance_profile.host.name
  user_data                   = file("${path.module}/user-data.sh")
  user_data_replace_on_change = true
  depends_on                  = [aws_route_table_association.public, aws_iam_role_policy.host]
  tags                        = { Name = "octopus-demo" }

  metadata_options {
    http_tokens = "required"
  }

  root_block_device {
    volume_type = "gp3"
    volume_size = 20
    encrypted   = true
  }

  # A new Ubuntu release should not replace the host and its local data.
  lifecycle {
    ignore_changes = [ami]
  }
}