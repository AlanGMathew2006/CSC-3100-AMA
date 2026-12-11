# PolyProvision Terraform Infrastructure

This folder contains Terraform configuration for PolyProvision
AWS infrastructure.

## Sprint 4 scope

This foundation establishes:

- Terraform and AWS provider version requirements
- Shared project variables and standard tags
- Naming conventions for future resources
- Validation and formatting commands

This configuration intentionally creates no AWS resources yet.

## Sprint 5 deployment

The Sprint 5 AWS resources were created by hand in the AWS Console,
not with this Terraform:

- S3 and CloudFront for the mobile app's web build (Expo web export)
- ECR, ECS Fargate and an Application Load Balancer for the Express API
- IAM task execution role and security groups
- CloudWatch Logs

They are documented in [docs/DEPLOYMENT.md](../docs/DEPLOYMENT.md).
Don't add Terraform for these resources without importing the existing
ones first (`terraform import`). Otherwise Terraform would try to create
duplicates with the same names.

## Validate locally

From the repository root:

```powershell
cd infra
terraform init -backend=false
terraform fmt -check
terraform validate
```
