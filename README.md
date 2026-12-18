# Asset Management — Enterprise Digital Asset Management Platform

A production-ready, full-stack Enterprise Digital Asset Management (DAM) system built with **Next.js 16 (App Router)**, **React 19**, **TypeScript (strict mode)**, **Tailwind CSS v4**, **BoardUI**, **PostgreSQL**, **Prisma ORM 7**, and **Auth.js v5**.

## Core Capabilities

- **Role-Based & Granular Access Control**: Deny-by-default authorization across `Super Admin`, `Admin` (department-scoped), and `User` roles with layered rule evaluation (`DENY` overrides `ALLOW`, folder inheritance to subfolders, temporary time-bound grants, and last Super Admin protection).
- **Hierarchical Folder & File Management**: Unlimited nested folders with cycle/descendant move prevention, multi-file & folder-tree uploads, magic-byte signature validation, SVG script sanitization, duplicate handling (`skip`, `keep`, `replace`, `version`), version history & restoration, favorites, recent activity, and 30-day soft-delete trash recovery.
- **In-App Secure Previews**: Built-in previews for PDF, images (zoom & rotation), video, audio, plain text, CSV tables, XLSX spreadsheets (`exceljs`), and DOCX documents (`mammoth`) without exposing confidential documents to third-party preview services.
- **Storage Abstraction Layer**: Seamless switching between private local filesystem storage (`LOCAL_STORAGE_PATH` outside `public/`) and AWS S3-compatible object storage (short-lived signed URLs + encrypted config).
- **Governance, Auditing & Reporting**: Immutable audit trail with CSV export, department/user/folder quota enforcement, internal & optional policy-gated external sharing links, access request approvals, real-time notifications, 2FA (TOTP) with QR setup, encrypted SMTP delivery, and multi-format reports (CSV, Excel, PDF).
- **Theme & Accessibility**: Light, Dark, and System theme persistence via semantic BoardUI tokens with RTL direction support (`DirectionProvider`), progressive scroll fades, and responsive desktop/mobile navigation.

---

## Prerequisites

- **Node.js** >= 20.x (22 LTS recommended)
- **PostgreSQL** >= 15 (local instance, managed cloud Postgres, or `npx prisma dev` for development)
- **Docker & Docker Compose** (optional, for containerized deployment)

---

## Installation & Local Development Setup

### 1. Install dependencies

```bash
npm install
```

### 2. Configure environment variables

Copy `.env.example` to `.env` and populate secure secrets:

```bash
cp .env.example .env
```

Generate cryptographic keys before starting:

```bash
# AUTH_SECRET
openssl rand -base64 32

# SETTINGS_ENCRYPTION_KEY (64-character hex string)
openssl rand -hex 32
```

### 3. Database setup, Prisma client generation & seed

For Prisma ORM 7 (`prisma7.config.ts`), run:

```bash
# Generate Prisma client into src/generated/prisma
npx prisma generate --config=prisma7.config.ts

# Apply migrations to PostgreSQL
npm run db:migrate

# Seed roles, permissions, departments, storage quota, settings, and starter accounts
npm run db:seed
```

> **Development seed accounts** (configured via `SEED_*` environment variables in `.env` — change immediately or override in production):
> - Super Admin: `superadmin@company.local` / `ChangeMe!SuperAdmin2026`
> - Department Admin: `admin@company.local` / `ChangeMe!Admin2026`
> - Standard User: `user@company.local` / `ChangeMe!User2026`

### 4. Start development server

```bash
npm run dev
```

Visit `http://localhost:3000`.

---

## BoardUI Installation & Customization Notes

All UI components are source-owned under `src/components/` and installed via the official BoardUI CLI:

```bash
# Initialize BoardUI tokens and Tailwind CSS v4 integration
npx boardui@latest init

# Add individual free BoardUI primitives or blocks as needed
npx boardui@latest add button input select table modal drawer dropdown tabs pagination
```

All styling strictly uses BoardUI semantic tokens (`bg-background-*`, `text-text-*`, `border-border-*`, `chart-1`–`chart-5`) defined in `src/styles/theme.css` and composite typography helpers in `src/styles/typography.css`.

---

## Storage Configuration

### Option A: Private Local Storage (Self-Hosted / Development)

```env
STORAGE_PROVIDER="local"
LOCAL_STORAGE_PATH="./storage/private"
QUARANTINE_STORAGE_PATH="./storage/quarantine"
```

Files are never stored under `public/`. All reads stream through authenticated authorization handlers (`/api/files/[id]/content`).

### Option B: AWS S3 / MinIO / Cloudflare R2

```env
STORAGE_PROVIDER="s3"
S3_REGION="us-east-1"
S3_BUCKET="enterprise-assets-private"
S3_ENDPOINT="https://s3.example.com" # Leave blank for AWS S3; set for MinIO/R2
S3_FORCE_PATH_STYLE="true"          # Required for MinIO / self-hosted S3
S3_ACCESS_KEY_ID="your-access-key"
S3_SECRET_ACCESS_KEY="your-secret-key"
S3_SIGNED_URL_TTL_SECONDS=120
```

---

## SMTP Email Configuration

Configure defaults in `.env` or manage live in **Dashboard → Settings → Email & SMTP** (password stored AES-256-GCM encrypted using `SETTINGS_ENCRYPTION_KEY`):

```env
SMTP_HOST="smtp.company.com"
SMTP_PORT=587
SMTP_SECURE="false"
SMTP_USER="mailer@company.com"
SMTP_PASS="your-smtp-password"
SMTP_FROM_NAME="Asset Management"
SMTP_FROM_EMAIL="noreply@company.com"
```

---

## Verification & Testing

```bash
# TypeScript strict check
npx tsc --noEmit

# ESLint check
npm run lint

# Vitest unit & security integration suite (requires PostgreSQL)
npm test

# Playwright end-to-end tests
npx playwright install chromium
npm run test:e2e

# Production build verification
npm run build
```

---

## Docker Deployment

```bash
# Ensure .env defines AUTH_SECRET and SETTINGS_ENCRYPTION_KEY
docker compose up -d --build

# Run Prisma migrations and seed inside the running app container
docker compose exec app npx prisma migrate deploy --config=prisma7.config.ts
docker compose exec app npm run db:seed
```

To include a local **MinIO** S3-compatible service in Docker Compose:

```bash
docker compose --profile s3 up -d --build
```

---

## Self-Hosted Linux Deployment (PM2 + Nginx)

### 1. Build and launch with PM2

```bash
npm ci
npx prisma generate --config=prisma7.config.ts
npx prisma migrate deploy --config=prisma7.config.ts
npm run build

pm2 start npm --name "asset-management" -- start
pm2 save
pm2 startup
```

### 2. Nginx reverse proxy configuration

```nginx
server {
    listen 80;
    server_name assets.company.com;
    return 301 https://$host$request_uri;
}

server {
    listen 443 ssl http2;
    server_name assets.company.com;

    ssl_certificate     /etc/letsencrypt/live/assets.company.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/assets.company.com/privkey.pem;

    # Match MAX_UPLOAD_SIZE_MB setting
    client_max_body_size 300M;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

---

## Backup & Restore

### PostgreSQL database backup & restore

```bash
# Backup compressed dump
pg_dump -Fc --no-owner -h localhost -U asset_user asset_dam > backup-$(date +%F).dump

# Restore dump
pg_restore --clean --if-exists --no-owner -h localhost -U asset_user -d asset_dam backup-YYYY-MM-DD.dump
```

### Private file storage backup & restore

If using local filesystem storage, synchronize `LOCAL_STORAGE_PATH` alongside database dumps to preserve version consistency:

```bash
# Incremental archive of private asset objects
tar -czf storage-backup-$(date +%F).tar.gz ./storage/private

# Restore
tar -xzf storage-backup-YYYY-MM-DD.tar.gz -C ./
```
