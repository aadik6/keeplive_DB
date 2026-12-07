# Database Keepalive

A lightweight, centralized connectivity-monitoring and keepalive utility for multiple **MongoDB Atlas** clusters and **Supabase** projects, powered by **Node.js (ES Modules)** and **GitHub Actions**.

> **Disclaimer:** This is a database keepalive and connectivity-monitoring utility, not a database backup system. Scheduled pings do not guarantee exemption from Supabase or MongoDB inactivity, billing, or suspension policies.

---

## 1. Project Overview

Free-tier cloud databases (such as MongoDB Atlas M0 clusters and Supabase Free projects) may pause after extended periods of inactivity. Instead of maintaining separate cron jobs per project, `database-keepalive` provides a single, secret-driven GitHub Actions workflow that periodically pings all configured databases and reports clear pass/fail status per target.

## 2. Features

- **Multi-cluster MongoDB Atlas support** via a single newline-separated secret (`MONGODB_URIS`), executing a lightweight `admin` `ping` command.
- **Multi-project Supabase support** via a single JSON array secret (`SUPABASE_PROJECTS`), calling a lightweight `keepalive_ping` RPC function over HTTPS.
- **Isolated failure handling** — one unreachable database does not stop remaining checks.
- **Strict timeouts & cleanup** — 10-second connection/request timeouts and guaranteed `MongoClient.close()` cleanup.
- **Credential-safe logging** — redacts URIs, passwords, API keys, and bearer tokens from logs.
- **Automated + Manual triggers** — runs every 8 hours via GitHub Actions cron and supports on-demand runs via `workflow_dispatch`.
- **Minimal dependencies** — only the official `mongodb` driver; uses Node's native `fetch` API for Supabase.

## 3. Repository Structure

```text
database-keepalive/
├── .github/
│   └── workflows/
│       └── keepalive.yml
├── scripts/
│   ├── mongodb.js
│   ├── supabase.js
│   ├── index.js
│   └── logger.js
├── package.json
├── package-lock.json
├── .gitignore
└── README.md
```

## 4. Local Installation

Prerequisites: **Node.js 22** (or >= 20 LTS) and **npm**.

```bash
git clone https://github.com/<your-username>/database-keepalive.git
cd database-keepalive
npm ci
```

## 5. Local Testing

Run syntax checks:

```bash
npm run check
```

To test against real databases locally without committing secrets, pass environment variables inline in your shell:

```bash
MONGODB_URIS="mongodb+srv://keepalive_user:YOUR_PASSWORD@cluster0.example.mongodb.net/?retryWrites=true&w=majority" \
SUPABASE_PROJECTS='[{"name":"Portfolio","url":"https://your-project.supabase.co","key":"YOUR_SUPABASE_PUBLISHABLE_OR_ANON_KEY"}]' \
npm start
```

> Never save credentials in a tracked file or commit `.env` files.

## 6. MongoDB Atlas Setup

1. Log in to **MongoDB Atlas** and select your cluster.
2. **Create a least-privilege database user** under **Database Access**:
   - Create a dedicated user (e.g., `keepalive_user`) with a strong random password.
   - Assign the minimal role needed to connect and ping (e.g., `read` on a single non-sensitive database or custom role with `clusterMonitor` / minimal privileges; avoid `atlasAdmin` or `readWriteAnyDatabase`).
3. **Configure Network Access** under **Network Access**:
   - GitHub-hosted Actions runners use dynamic IP addresses that change on every run.
   - Add `0.0.0.0/0` (Allow Access from Anywhere) to the IP Access List if you use standard GitHub-hosted `ubuntu-latest` runners, and rely on strong credentials + TLS.
   - If your organization requires strict IP allowlisting, use a self-hosted runner with a static egress IP instead.
4. **Copy the connection string** from **Connect -> Drivers -> Node.js** (e.g. `mongodb+srv://keepalive_user:<password>@cluster0.xxxxx.mongodb.net/?retryWrites=true&w=majority`).

## 7. Supabase Setup & SQL Function Creation

For **each** Supabase project you want to monitor:

1. Open your project in the **Supabase Dashboard**.
2. Go to **SQL Editor -> New query**.
3. Paste and run the following SQL to create the lightweight `keepalive_ping` function:

```sql
CREATE OR REPLACE FUNCTION public.keepalive_ping()
RETURNS integer
LANGUAGE sql
AS $$
  SELECT 1;
$$;

GRANT EXECUTE ON FUNCTION public.keepalive_ping() TO anon;
```

4. Go to **Project Settings -> API** and copy:
   - **Project URL** (e.g. `https://your-project-ref.supabase.co`)
   - **anon / publishable key** (do **not** use the `service_role` key).

## 8. GitHub Repository Creation

Initialize git locally (if not already initialized), commit your files, and push to a new GitHub repository:

```bash
git init
git add .
git commit -m "Initial commit: centralized database keepalive"
git branch -M main
git remote add origin https://github.com/<your-username>/database-keepalive.git
git push -u origin main
```

*(Recommended: make the repository **Private** for an extra layer of privacy, even though secrets are stored in GitHub Secrets.)*

## 9. GitHub Secrets Configuration

In your GitHub repository, go to **Settings -> Secrets and variables -> Actions -> New repository secret** and add:

### `MONGODB_URIS`

One MongoDB Atlas connection string per line:

```text
mongodb+srv://keepalive_user:pass1@cluster0.aaa.mongodb.net/?retryWrites=true&w=majority
mongodb+srv://keepalive_user:pass2@cluster0.bbb.mongodb.net/?retryWrites=true&w=majority
```

### `SUPABASE_PROJECTS`

A valid JSON array of objects with `name`, `url`, and `key`:

```json
[
  {
    "name": "Portfolio",
    "url": "https://project1.supabase.co",
    "key": "SUPABASE_PUBLISHABLE_OR_ANON_KEY_1"
  },
  {
    "name": "SchoolOS",
    "url": "https://project2.supabase.co",
    "key": "SUPABASE_PUBLISHABLE_OR_ANON_KEY_2"
  }
]
```

## 10. GitHub Actions Setup

The workflow is pre-configured in [`.github/workflows/keepalive.yml`](.github/workflows/keepalive.yml) with:

- `ubuntu-latest` runner
- Node.js `22` with `npm` cache
- `npm ci` for deterministic installs
- `timeout-minutes: 5`
- Minimum `contents: read` permission
- Secrets injected exclusively via `${{ secrets.MONGODB_URIS }}` and `${{ secrets.SUPABASE_PROJECTS }}`

No extra workflow configuration is needed once secrets are added.

## 11. Manual Workflow Execution

1. Open your repository on GitHub and click the **Actions** tab.
2. Select **Database Keepalive** in the left sidebar.
3. Click **Run workflow** -> **Run workflow**.
4. Open the completed run to inspect the **Run database keepalive checks** log output.

## 12. Automatic Schedule

The workflow uses the UTC cron expression `17 */8 * * *`, which runs **every 8 hours**:

| UTC Time | Nepal Time (NPT, UTC+05:45) |
| :--- | :--- |
| `00:17 UTC` | `06:02 NPT` |
| `08:17 UTC` | `14:02 NPT` |
| `16:17 UTC` | `22:02 NPT` |

*(Note: GitHub Actions scheduled workflows may experience slight queue delays during peak UTC hours.)*

## 13. Adding New MongoDB Clusters

1. Ensure the new cluster has a dedicated least-privilege user and network access configured.
2. In GitHub: **Settings -> Secrets and variables -> Actions -> `MONGODB_URIS` -> Update**.
3. Append the new `mongodb+srv://...` connection string on a new line and save.

## 14. Adding New Supabase Projects

1. Run the `keepalive_ping()` SQL function in the new project's Supabase SQL Editor.
2. In GitHub: **Settings -> Secrets and variables -> Actions -> `SUPABASE_PROJECTS` -> Update**.
3. Add a new `{ "name": "...", "url": "...", "key": "..." }` entry to the JSON array and save.

## 15. Troubleshooting Common Failures

| Symptom | Likely Cause | Fix |
| :--- | :--- | :--- |
| `MongoServerSelectionError` / timeout | IP not allowlisted in Atlas | Add `0.0.0.0/0` to Atlas Network Access (for GitHub-hosted runners) or verify cluster is not already paused. |
| `Authentication failed` on MongoDB | Wrong username/password or special chars | URL-encode special characters (like `@`, `:`, `/`, `#`) in the password inside the URI. |
| `HTTP 404` on Supabase | `keepalive_ping` function missing | Run the `CREATE OR REPLACE FUNCTION public.keepalive_ping()` SQL in that project's SQL Editor. |
| `HTTP 401` / `403` on Supabase | Invalid key or missing `GRANT EXECUTE` | Verify the `anon`/publishable key and ensure `GRANT EXECUTE ON FUNCTION public.keepalive_ping() TO anon;` was executed. |
| `SUPABASE_PROJECTS is not valid JSON` | Trailing comma or unescaped quotes | Validate the JSON array before saving the GitHub Secret. |
| `Neither MONGODB_URIS nor SUPABASE_PROJECTS is configured` | Secrets missing or misspelled | Verify exact secret names: `MONGODB_URIS` and `SUPABASE_PROJECTS`. |

## 16. Security Recommendations

- **Never commit `.env` files** or hardcode database credentials anywhere in the repository.
- **Never use `service_role` keys** for Supabase keepalive checks; use the `anon`/publishable key with `EXECUTE` permission scoped strictly to `public.keepalive_ping()`.
- **Use least-privilege MongoDB users** dedicated solely to keepalive monitoring.
- **Rotate credentials periodically** and immediately if a secret is ever exposed.
- **Keep the repository private** if you prefer not to expose workflow run metadata publicly.
