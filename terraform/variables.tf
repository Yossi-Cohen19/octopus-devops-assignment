variable "account_id" {
  type = string
  validation {
    condition     = can(regex("^[0-9]{12}$", var.account_id))
    error_message = "Enter a 12-digit AWS account ID."
  }
}

variable "http_cidr" {
  type = string
  validation {
    condition     = can(cidrnetmask(var.http_cidr)) && endswith(var.http_cidr, "/32")
    error_message = "Use one public IPv4 address with a /32 prefix."
  }
}

variable "github_subject" {
  type = string
  validation {
    condition     = can(regex("^repo:Yossi-Cohen19@[0-9]+/octopus-devops-assignment@[0-9]+:ref:refs/heads/main$", var.github_subject))
    error_message = "Expected the ID-based OIDC subject for the assignment's main branch."
  }
}