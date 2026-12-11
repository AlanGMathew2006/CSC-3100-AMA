# Cloud architecture (AWS)

This document describes how PolyProvision's cloud hosting was set up, for tickets #22 (S3 and CloudFront), #23 (ECS Fargate), #24 (CloudWatch) and #26 (deployment documentation).

**Live app:** https://d3fb0orvkk0gia.cloudfront.net

## Goal

The mobile app (`apps/mobile`, Expo and React Native) and the Express API (`packages/express-backend`) are hosted on AWS so the app can be opened from a link.

The App Store and Play Store charge a fee and need review time. The Expo app can be exported as a website, so we host that build instead. On a phone it can be added to the home screen and then opens full screen like an installed app.

The resources are in **us-west-2 (Oregon)**; CloudFront is global. They were created in the AWS Console. Supabase still provides authentication and the Postgres database.

## Architecture

```mermaid
flowchart LR
  Phone["Phone or browser"]

  subgraph AWS["AWS"]
    CF["Amazon CloudFront<br/>HTTPS"]
    Fn["CloudFront Function<br/>page-route rewrite"]
    S3[("Amazon S3 (private)<br/>Expo web build")]
    subgraph VPC["VPC (us-west-2)"]
      ALB["Application Load Balancer<br/>port 80"]
      ECS["Amazon ECS on Fargate<br/>Express API, port 8000"]
    end
    ECR[("Amazon ECR<br/>API Docker image")]
    Logs[("Amazon CloudWatch Logs")]
  end

  Supabase[("Supabase<br/>Auth + Postgres with RLS")]

  Phone -->|"app files"| CF
  CF -->|"default path"| Fn --> S3
  CF -->|"/api/* and /health"| ALB --> ECS
  ECR -.->|"image pull"| ECS
  ECS -.->|"container logs"| Logs
  ECS -->|"queries as the signed-in user"| Supabase
  Phone -->|"sign-in"| Supabase
```

**How a request flows**

1. The phone loads the app from CloudFront over HTTPS. CloudFront reads the files from a private S3 bucket and caches them.
2. A page address without a file extension, such as `/profile`, is rewritten to `index.html` by a CloudFront Function. The app then handles the route itself.
3. The app calls the API on the **same address** (`/api/...`). CloudFront forwards `/api/*` and `/health` to the Application Load Balancer without caching, and the load balancer sends them to the API container on ECS Fargate.
4. The API checks the user's Supabase access token and queries Supabase as that user, so Row Level Security applies.

Because the frontend and the API share one HTTPS address, no custom domain, load balancer certificate or cross-origin setup is needed.

## AWS services used

| Service | Resource | Role in the architecture |
|---|---|---|
| Amazon S3 | `polyprovision-dev-web-<account-id>` | Stores the Expo web build. All public access is blocked. |
| Amazon CloudFront | one distribution | Public HTTPS address and cache. It reads S3 through Origin Access Control and forwards API paths to the load balancer. |
| CloudFront Functions | `polyprovision-spa-rewrite` | Sends page routes to `index.html`. |
| Amazon ECR | `polyprovision-dev-api` | Stores the API Docker image built from `Dockerfile.backend`. |
| Amazon ECS (Fargate) | cluster `polyprovision-dev`; service and task definition `polyprovision-dev-api` | Runs one API container: 0.25 vCPU, 0.5 GB, Linux/x86_64, port 8000. |
| Elastic Load Balancing | `polyprovision-api-alb`; target group `polyprovision-api-tg` | Receives API requests from CloudFront and sends them to healthy containers. |
| Amazon EC2 security groups | `polyprovision-alb-sg`, `polyprovision-api-sg` | Limit which traffic reaches the load balancer and the container. |
| AWS IAM | ECS task execution role | Lets ECS pull the image from ECR and write logs. |
| Amazon CloudWatch Logs | `/ecs/polyprovision-dev-api` | Collects the API container's output and errors. |

## Setup steps

### 1. Prepare the app for the web (code changes)

- Added `react-dom` and `react-native-web` to `apps/mobile`.
- Added the script `npm run export:web --workspace=apps/mobile`, which runs `expo export --platform web` and writes the site to `apps/mobile/dist`.
- Turned off meal reminder notifications on the web, because the notification API isn't available in browsers.
- Changed Google sign-in on the web to send the whole page to Google and back instead of opening a popup, since iPhone Safari blocks the popup (`apps/mobile/src/auth/AuthProvider.tsx`).
- Added `apps/mobile/public/` with:
  - a page template with mobile viewport settings and home-screen tags,
  - a web app manifest,
  - app icons.

### 2. Backend container (#23)

1. **ECR:** created the private repository `polyprovision-dev-api`, then built and pushed the image from `Dockerfile.backend` for `linux/amd64`.
2. **Security groups:**
   - `polyprovision-alb-sg` allows inbound TCP 80 only from the AWS managed prefix list `com.amazonaws.global.cloudfront.origin-facing`, so only CloudFront can reach the load balancer.
   - `polyprovision-api-sg` allows inbound TCP 8000 only from `polyprovision-alb-sg`. Outbound traffic is allowed so the container can reach ECR, CloudWatch and Supabase.
3. **Target group:** `polyprovision-api-tg`, target type IP, HTTP port 8000, health check path `/health`.
4. **Application Load Balancer:** `polyprovision-api-alb` is internet-facing in two Availability Zones with security group `polyprovision-alb-sg`. Its HTTP:80 listener forwards to `polyprovision-api-tg`.
5. **CloudWatch log group:** `/ecs/polyprovision-dev-api`.
6. **ECS task definition:** `polyprovision-dev-api`:
   - Fargate, 0.25 vCPU, 0.5 GB, Linux/x86_64.
   - Container port 8000; logs to the group above through the `awslogs` driver.
   - Environment variables:
     - `PORT`
     - `SUPABASE_URL`
     - `SUPABASE_PUBLISHABLE_KEY`
     - `CORS_ORIGIN`, set to the CloudFront address.

     The Supabase service-role key isn't given to the API.
7. **ECS service:** `polyprovision-dev-api` runs in cluster `polyprovision-dev`:
   - 1 desired task, with a public IP (no NAT gateway needed).
   - Security group `polyprovision-api-sg`.
   - Registered with target group `polyprovision-api-tg`, with a 60-second health check grace period.

### 3. Frontend hosting (#22)

1. **S3 bucket:** `polyprovision-dev-web-<account-id>`, with Block all public access turned on.
2. **CloudFront Function:** `polyprovision-spa-rewrite`, published and attached to the default behaviour as a viewer request:

   ```js
   function handler(event) {
     var request = event.request;
     var last = request.uri.split("/").pop();
     if (last.indexOf(".") === -1) request.uri = "/index.html";
     return request;
   }
   ```

3. **CloudFront distribution**, with two origins:
   - the S3 bucket, through Origin Access Control;
   - the load balancer, over HTTP only.

   Its behaviours:

   | Path | Origin | Cache policy | Origin request policy |
   |---|---|---|---|
   | `/api/*` | load balancer | CachingDisabled | AllViewerExceptHostHeader |
   | `/health` | load balancer | CachingDisabled | AllViewerExceptHostHeader |
   | Default (`*`) | S3 | CachingOptimized | none (function `polyprovision-spa-rewrite`) |

   - Viewers are redirected from HTTP to HTTPS.
   - The API behaviours allow all HTTP methods.
   - `AllViewerExceptHostHeader` passes the `Authorization` header and query strings to the API.
4. **Bucket policy:** the policy CloudFront generated allows `s3:GetObject` only to the CloudFront service principal for this distribution.
5. **Upload:** the contents of `apps/mobile/dist` were synced to the bucket, then the CloudFront cache was invalidated.

### 4. Authentication settings

- **Supabase:** the CloudFront address was added to Authentication → URL Configuration → Redirect URLs, so Google sign-in returns to the hosted app.

### 5. Monitoring (#24)

- **Logs:** the API container's logs go to CloudWatch Logs (`/ecs/polyprovision-dev-api`).
- **Metrics:** AWS collects these by default:
  - ECS CPU and memory;
  - load balancer request counts, 5xx errors and healthy host count;
  - CloudFront requests and error rates.
- **Alarms and dashboard:** _not set up yet._ The plan:
  - an alarm on the target group's `HealthyHostCount` below 1;
  - an alarm on the load balancer's `HTTPCode_Target_5XX_Count`;
  - a dashboard with those two and ECS CPU and memory.

## Security

- **Private storage:** the S3 bucket is not public. Only this CloudFront distribution can read it.
- **Network chain:** only CloudFront can reach the load balancer, and only the load balancer can reach the API container.
- **HTTPS:** users connect over HTTPS using CloudFront's certificate. The hop from CloudFront to the load balancer is HTTP inside AWS, a trade-off that avoids buying a domain for a certificate.
- **Secrets:** the app and the API use only the Supabase publishable key. Every `/api/...` route requires a valid Supabase access token, and Row Level Security protects every table.
- **Least privilege:** the ECS task uses only the managed execution role for pulling images and writing logs.

## Verification

- `GET https://d3fb0orvkk0gia.cloudfront.net/health` returns `{"status":"ok"}`. This shows CloudFront, the load balancer and the ECS task are connected.
- Opening a page route directly, such as `/profile`, loads the app. This shows the CloudFront Function works.
- The target group reports the ECS task as healthy.
- Sign-in, the dashboard, recommendations, Explore, Saved and Profile were tested on the hosted app in a desktop browser and on an iPhone, including from the home screen.
