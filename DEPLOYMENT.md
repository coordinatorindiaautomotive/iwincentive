# Incentive Master — Netlify + Supabase Setup Guide

Complete production setup with **zero npm dependencies**. All database keys stay safely on the server inside Netlify Functions.

---

## Step 1: Set up Supabase Database & Storage

1. Create a free project at [supabase.com](https://supabase.com).
2. Open **SQL Editor → New query**, paste the full contents of [`supabase/schema.sql`](supabase/schema.sql), and click **Run**.
   - Creates tables: `app_meta`, `app_users`, `ledger_rows`, `bank_accounts`, `bank_requests`, `reconciliation_logs`.
   - Enables Row Level Security (locks out direct public access).
   - Creates the **private** Storage bucket `bank-proofs` (3 MB max; JPG, PNG, PDF).
3. Open another **New query**, paste [`supabase/seed.sql`](supabase/seed.sql), and click **Run**.
   - Creates initial logins (change passwords immediately after first login!):
     - `ADMIN` / `admin123` (Administrator)
     - `JAIPUR` / `jaipur123` (Branch user)
     - `SIKAR` / `sikar123` (Branch user)
     - `ALWAR` / `alwar123` (Branch user)
   - Inserts optional sample ledger rows for `WRJ0105277` (you can replace them anytime from **Upload centre**).
4. Go to **Project Settings → API** and copy:
   - **Project URL** (`SUPABASE_URL`)
   - **`service_role` key** (`SUPABASE_SERVICE_ROLE_KEY`) — *keep this secret!*

---

## Step 2: Deploy to Netlify

1. Push this entire folder to a **GitHub** (or GitLab/Bitbucket) repository.
   *(Important: drag-and-drop deploys do NOT run Netlify Functions — connect via Git or Netlify CLI.)*
2. In **Netlify → Add new site → Import an existing project**, select your repo.
   - `netlify.toml` already configures:
     - Publish directory: `public`
     - Functions directory: `netlify/functions`
     - All `/api/*` routes
     - Scheduled keep-alive cron every 3 days (`scheduled-keepalive.mjs`) so Supabase Free Tier does not auto-pause.
3. Go to **Site configuration → Environment variables** and add:
   - `SUPABASE_URL` = your Supabase Project URL
   - `SUPABASE_SERVICE_ROLE_KEY` = your Supabase `service_role` key
   - `AUTH_SECRET` = a random 32+ character string (generate locally with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`)
4. Trigger a **Deploy** (or **Clear cache and deploy site**).

---

## Step 3: First Login & Security

1. Open your live Netlify URL and sign in as `ADMIN` / `admin123`.
2. Go to **Users** in the sidebar and immediately change the password for `ADMIN`, `JAIPUR`, `SIKAR`, and `ALWAR`.
3. Upload your real incentive Excel/CSV sheet from **Upload centre** (choose **Replace entire ledger** if you want to remove the sample `WRJ0105277` rows).

---

## Local Testing (optional)

```bash
npm install -g netlify-cli
cp .env.example .env   # fill in your Supabase keys
netlify dev
```

Open `http://localhost:8888`.
