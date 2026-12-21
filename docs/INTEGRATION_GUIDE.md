# Using SEM in Any Project (Integration & Usage Guide)

This guide explains how to run **Secure Environment Manager (SEM v2)** and integrate it into any external project (Node.js/TypeScript, Python, Go, Docker, CI/CD, etc.) to **store** and **access** secrets and environment configurations.

---

## 1. Data Model & Concepts

SEM v2 organizes secrets in a strict multi-tenant hierarchy:

```text
Organization (tenant boundary, derived from your JWT / API key)
 └── Project (has a UUID `id` and a `slug`, e.g. `my-app`)
      └── Environment (has a UUID `id` and a `slug`, e.g. `development`, `staging`, `production`)
           └── Secrets (KEY = value, encrypted with AES-256-GCM envelope encryption)
```

- **Backend API (`@sem/api`)**: Runs on port `3001` by default (`http://localhost:3001`). Interactive OpenAPI/Swagger docs are available at `http://localhost:3001/api/docs` in non-production mode.
- **Web Dashboard (`frontend`)**: Runs on port `3000` (`http://localhost:3000`).

---

## 2. Start SEM & Create Credentials

### Start the Stack
```bash
cp .env.example .env
pnpm keys:generate
docker compose up --build -d
```
*(Or for bare-metal dev: `pnpm install && pnpm db:migrate && pnpm db:bootstrap && pnpm build && pnpm dev`.)*

### Set Up Your Project, Environment, and API Key
1. Open the Web Dashboard at `http://localhost:3000` and log in.
2. Create a **Project** (note its **UUID** and **slug**, e.g. `my-app`).
3. Inside the project, create **Environments** (e.g. `development`, `production`).
4. Create an **API Key** (format: `sem_<id>_<secret>`) with the scopes your external project needs:
   - Read-only app runtime: `secrets:read`
   - CI/CD or provisioning scripts: `secrets:read`, `secrets:write`, `secrets:export`
   - Deletion / rollback: `secrets:delete`, `history:read`

Store your API key securely in your external environment (e.g., `SEM_API_KEY` in GitHub Actions Secrets, Docker secrets, or your local shell).

---

## 3. Option A: TypeScript / Node.js SDK (`@sem/sdk`)

The `@sem/sdk` package (`packages/sdk`) provides a typed client (`SemClient`) with automatic JWT exchange and token refresh.

### Linking `@sem/sdk` in Another Project
Because `@sem/sdk` is currently a local workspace package, build it first and link or install it from the local path:

```bash
# Inside the SEM repository
pnpm --filter @sem/sdk build

# Inside your external project
pnpm add /path/to/Secure-Enviornment-Manager/packages/sdk
```

### Storing & Accessing Secrets with `SemClient`
> **Note:** `SemClient` methods take **UUIDs** for `projectId` and `environmentId`.

```typescript
import { SemClient } from '@sem/sdk';

const sem = new SemClient({
  baseUrl: process.env.SEM_URL ?? 'http://localhost:3001',
  apiKey: process.env.SEM_API_KEY, // sem_<id>_<secret>
  // Or use username + password:
  // username: process.env.SEM_USERNAME,
  // password: process.env.SEM_PASSWORD,
});

const PROJECT_ID = 'your-project-uuid';
const ENV_ID = 'your-environment-uuid';

// 1. Store (create or update) a secret
await sem.upsertSecret(PROJECT_ID, ENV_ID, 'DATABASE_URL', {
  value: 'postgres://user:pass@localhost:5432/mydb',
  description: 'Primary PostgreSQL connection string',
  is_sensitive: true,
});

// 2. Bulk replace secrets
await sem.bulkReplaceSecrets(PROJECT_ID, ENV_ID, {
  secrets: [
    { key: 'REDIS_URL', value: 'redis://localhost:6379', is_sensitive: true },
    { key: 'LOG_LEVEL', value: 'info', is_sensitive: false },
  ],
});

// 3. List secret metadata (keys, versions, sensitivity — without values)
const list = await sem.listSecrets(PROJECT_ID, ENV_ID);

// 4. Access a single decrypted secret
const dbSecret = await sem.getSecret(PROJECT_ID, ENV_ID, 'DATABASE_URL');
console.log(dbSecret.value);

// 5. Export all secrets in .env, json, yaml, or docker format
const envFileContent = await sem.exportSecrets(PROJECT_ID, ENV_ID, 'env');

// 6. Compare two environments
const diff = await sem.compareEnvironments(PROJECT_ID, ENV_ID, 'staging-env-uuid');

// 7. Delete a secret
await sem.deleteSecret(PROJECT_ID, ENV_ID, 'OLD_KEY');
```

---

## 4. Option B: REST API (Any Language, `curl`, or CI/CD)

Any language (Python, Go, Rust, Bash, etc.) can talk directly to the SEM REST API over HTTP/HTTPS.

### Step 1: Authenticate (`POST /api/v1/auth/login`)
Exchange your API key (or `username` + `password`) for an `access_token` (valid for 900 seconds) and `refresh_token`:

```bash
LOGIN_RES=$(curl -s -X POST http://localhost:3001/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{"api_key": "'"$SEM_API_KEY"'"}')

ACCESS_TOKEN=$(echo "$LOGIN_RES" | jq -r '.data.access_token')
```

To rotate an expiring token without re-sending credentials:
```bash
curl -s -X POST http://localhost:3001/api/v1/auth/refresh \
  -H "Content-Type: application/json" \
  -d '{"refresh_token": "'"$REFRESH_TOKEN"'"}'
```

### Step 2 (Recommended for App Startup): Fetch All Secrets by Slug
If you know your project slug and environment slug (no UUID lookup needed), use the **Remote Config** endpoint, which also supports `ETag` / `If-None-Match` caching:

```bash
curl -s http://localhost:3001/api/v1/remote/my-app/production \
  -H "Authorization: Bearer $ACCESS_TOKEN"
```

Response:
```json
{
  "success": true,
  "data": {
    "DATABASE_URL": "postgres://...",
    "REDIS_URL": "redis://..."
  }
}
```

#### Example: Python Loader
```python
import os
import requests

SEM_URL = os.environ.get("SEM_URL", "http://localhost:3001")
SEM_API_KEY = os.environ["SEM_API_KEY"]

# 1. Login
auth = requests.post(f"{SEM_URL}/api/v1/auth/login", json={"api_key": SEM_API_KEY}, timeout=10)
auth.raise_for_status()
token = auth.json()["data"]["access_token"]

# 2. Fetch all secrets for projectSlug/envSlug
res = requests.get(
    f"{SEM_URL}/api/v1/remote/my-app/production",
    headers={"Authorization": f"Bearer {token}"},
    timeout=10,
)
res.raise_for_status()
secrets = res.json()["data"]

# Inject into os.environ
os.environ.update(secrets)
```

### Step 3: Full CRUD & Export Endpoints (by UUID)

Find your `projectId` and `environmentId`:
```bash
# List projects
curl -s http://localhost:3001/api/v1/projects \
  -H "Authorization: Bearer $ACCESS_TOKEN"

# List environments in a project
curl -s http://localhost:3001/api/v1/projects/$PROJECT_ID/environments \
  -H "Authorization: Bearer $ACCESS_TOKEN"
```

Manage secrets:
- **Store / Update a secret**:
  ```bash
  curl -X PUT http://localhost:3001/api/v1/projects/$PROJECT_ID/environments/$ENV_ID/secrets/API_KEY \
    -H "Authorization: Bearer $ACCESS_TOKEN" \
    -H "Content-Type: application/json" \
    -d '{"value": "sk_live_example", "description": "Payment key", "is_sensitive": true}'
  ```
- **Bulk replace secrets**:
  ```bash
  curl -X POST http://localhost:3001/api/v1/projects/$PROJECT_ID/environments/$ENV_ID/secrets/bulk \
    -H "Authorization: Bearer $ACCESS_TOKEN" \
    -H "Content-Type: application/json" \
    -d '{"secrets": [{"key": "PORT", "value": "8080", "is_sensitive": false}]}'
  ```
- **Read a single secret**:
  ```bash
  curl -s http://localhost:3001/api/v1/projects/$PROJECT_ID/environments/$ENV_ID/secrets/API_KEY/value \
    -H "Authorization: Bearer $ACCESS_TOKEN"
  ```
- **Export as `.env`, `json`, `yaml`, or `docker`**:
  ```bash
  curl -s "http://localhost:3001/api/v1/projects/$PROJECT_ID/environments/$ENV_ID/secrets/export?format=env" \
    -H "Authorization: Bearer $ACCESS_TOKEN" | jq -r '.data.content' > .env
  ```
- **Delete a secret**:
  ```bash
  curl -X DELETE http://localhost:3001/api/v1/projects/$PROJECT_ID/environments/$ENV_ID/secrets/API_KEY \
    -H "Authorization: Bearer $ACCESS_TOKEN"
  ```
- **Version history & rollback**:
  - `GET /api/v1/projects/:projectId/environments/:environmentId/secrets/:key/versions`
  - `POST /api/v1/projects/:projectId/environments/:environmentId/secrets/:key/rollback/:version`

---

## 5. Defining a Project JSON Config (`sem.config.json`)

To avoid hardcoding project slugs, environment names, or UUIDs in code, define a non-secret `sem.config.json` file in the root of any project you want to connect to SEM:

```json
{
  "baseUrl": "https://dotenv.soundchan.ai",
  "organization": "default",
  "project": {
    "slug": "mcphub",
    "id": "optional-project-uuid-for-crud"
  },
  "environment": {
    "slug": "local",
    "id": "optional-environment-uuid-for-crud"
  },
  "keyspace": {
    "prefix": "",
    "required": [
      "DATABASE_URL",
      "REDIS_URL",
      "OPENAI_API_KEY"
    ]
  }
}
```

> [!WARNING]
> **Never put `SEM_API_KEY`, `DOTENV_SERVER_KEY`, or passwords inside `sem.config.json` if the file is committed to git.** Keep `sem.config.json` for non-secret routing metadata (`baseUrl`, `project`, `environment`, `keyspace`), and pass `SEM_API_KEY` via your `.env` or environment variables.

---

## 6. Migrating from SEM v1 (`DOTENV_SERVER_URL` / `DOTENV_SERVER_KEY`)

If your Python/Pydantic project previously fetched secrets like this:
- `DOTENV_SERVER_URL="https://dotenv.soundchan.ai/api/v1/mcphub/local"`
- `DOTENV_SERVER_KEY="..."`
- `httpx.get(url, headers={"Authorization": f"Bearer {api_key}"})` → flat `{ "KEY": "VALUE" }` dict

There are **3 differences** in SEM v2:

| | SEM v1 (Legacy) | SEM v2 (Current) |
|---|---|---|
| **Remote URL** | `/api/v1/<namespace>/<env>` | `/api/v1/remote/<projectSlug>/<environmentSlug>` |
| **Auth Header** | `Bearer <raw_api_key>` directly | Exchange `sem_<id>_<secret>` at `POST /api/v1/auth/login` for an ES256 `access_token`, then send `Bearer <access_token>` |
| **Response Shape** | `{ "KEY": "VALUE" }` | `{ "success": true, "data": { "KEY": "VALUE" } }` |

### Updated Python `fetch_remote_config` (with `sem.config.json` support)

```python
import json
import os
from pathlib import Path
import httpx


def load_sem_json_config(config_path: str = "sem.config.json") -> dict:
    path = Path(config_path)
    if not path.exists():
        return {}
    return json.loads(path.read_text(encoding="utf-8"))


def fetch_remote_config(
    base_url: str,
    api_key: str,
    project_slug: str,
    environment_slug: str,
) -> dict[str, str]:
    """
    Authenticates with SEM v2 using an API key and fetches all decrypted
    secrets for <project_slug>/<environment_slug>.
    """
    if not all([base_url, api_key, project_slug, environment_slug]):
        print("--> [Config] Skipping remote fetch. Missing SEM config or API key.")
        return {}

    base = base_url.rstrip("/")

    try:
        # 1. Exchange API key (sem_<id>_<secret>) for a short-lived ES256 JWT
        login_res = httpx.post(
            f"{base}/api/v1/auth/login",
            json={"api_key": api_key},
            timeout=5.0,
        )
        login_res.raise_for_status()
        access_token = login_res.json()["data"]["access_token"]

        # 2. Fetch decrypted secrets by projectSlug + environmentSlug
        remote_res = httpx.get(
            f"{base}/api/v1/remote/{project_slug}/{environment_slug}",
            headers={"Authorization": f"Bearer {access_token}"},
            timeout=5.0,
        )
        remote_res.raise_for_status()
        payload = remote_res.json()
        return payload.get("data", {})
    except (httpx.RequestError, httpx.HTTPStatusError, KeyError, json.JSONDecodeError) as e:
        print(f"--> [Config] WARNING: Failed to fetch remote config: {e}")
        return {}
```

You can then wire it in `get_settings()` using `sem.config.json` (with env fallback):

```python
sem_cfg = load_sem_json_config()
base_url = sem_cfg.get("baseUrl") or os.getenv("SEM_URL") or os.getenv("DOTENV_SERVER_URL", "")
project_slug = sem_cfg.get("project", {}).get("slug") or os.getenv("SEM_PROJECT", "")
env_slug = sem_cfg.get("environment", {}).get("slug") or os.getenv("SEM_ENV", "local")
api_key = os.getenv("SEM_API_KEY") or os.getenv("DOTENV_SERVER_KEY", "")

remote_data = fetch_remote_config(base_url, api_key, project_slug, env_slug)
```

---

## 7. Option C: Web Dashboard (`http://localhost:3000`)

For manual management without code:
- **Single secrets**: Add, edit, mask/reveal, copy, and delete variables.
- **Bulk `.env` import**: Paste a `.env` file to preview diffs (additions, updates, deletions) before applying.
- **Export**: Download `.env`, `JSON`, or `YAML` directly.
- **Compare**: View side-by-side diffs across `development`, `staging`, and `production`.
- **History**: Inspect point-in-time versions and roll back with one click.

---

## 8. Note on the CLI (`@sem-org/sem-cli`)

Currently, the TypeScript CLI in `cli/src/commands/` still targets legacy v1 endpoints (`/api/v1/:namespace/:environment` and default port `8070`) rather than the v2 `/api/v1/projects/:projectId/environments/:environmentId/secrets` and `/api/v1/remote/:projectSlug/:environmentSlug` endpoints. Until `cli/` is updated to v2 routes, use **`@sem/sdk`**, the **REST API**, or the **Web Dashboard** for external project integration.
