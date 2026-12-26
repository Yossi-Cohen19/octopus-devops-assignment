variable "account_id" {
  description = "AWS account ID for infrastructure deployment"
  type        = string

  validation {
    condition     = can(regex("^[0-9]{12}$", var.account_id))
    error_message = "Enter a 12-digit AWS account ID."
  }
}

variable "http_cidr" {
  description = "Allowed IPv4 address for restricted HTTP access"
  type        = string

  validation {
    condition     = can(cidrnetmask(var.http_cidr)) && endswith(var.http_cidr, "/32")
    error_message = "Use one IPv4 address with a /32 prefix."
  }
}

variable "enable_public_access" {
  description = "Allow public HTTP access to the application"
  type        = bool
  default     = false
}

variable "github_subject" {
  description = "GitHub OIDC subject allowed to assume the deployment role"
  type        = string

  validation {
    condition     = can(regex("^repo:Yossi-Cohen19@[0-9]+/octopus-devops-assignment@[0-9]+:ref:refs/heads/main$", var.github_subject))
    error_message = "Expected the ID-based OIDC subject for the assignment's main branch."
  }
}