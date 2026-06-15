# Setup and Deployment Guide

This guide is the operational source of truth for running the project locally and deploying it. The recommended local database setup is **Option A: PostgreSQL in Docker**.

## Requirements

| Tool | Version |
| --- | --- |
| Docker | Current stable Docker Desktop/Engine |
| Python | 3.12+ |
| Node.js | 20+ |
| PostgreSQL client tools | Optional, only needed to run `psql` manually |
| Chrome/Chromium | Optional, for extension testing |

## Local Setup: Full Docker Compose

Run every service from the repository root:

```bash
docker compose up --build
```

Published ports:

| Component | Host |
| --- | --- |
| Frontend | http://localhost:5173 |
| Backend | http://localhost:8000 |
| API docs | http://localhost:8000/docs |
| PostgreSQL | `localhost:5433` |

Compose uses the internal database URL `postgresql://postgres:postgres@postgres:5432/newsguard` for the backend. From the host machine, use `postgresql://postgres:postgres@localhost:5433/newsguard`.

Verify:

```bash
docker compose ps
curl http://localhost:8000/health
```

Logs:

```bash
docker compose logs -f backend
docker compose logs -f postgres
docker compose logs -f frontend
```

Stop services:

```bash
docker compose down
```

Reset the database volume when you intentionally want a clean database:

```bash
docker compose down -v
```

## Local Setup: Manual App + Docker Database

Use this mode when developing backend/frontend code locally while PostgreSQL stays in Docker.

### 1. Start PostgreSQL

```bash
docker run -d --name newsguard_db ^
  -e POSTGRES_DB=newsguard ^
  -e POSTGRES_USER=postgres ^
  -e POSTGRES_PASSWORD=postgres ^
  -p 5433:5432 ^
  -v postgres_data:/var/lib/postgresql/data ^
  postgres:15-alpine
```

Database URL:

```text
postgresql://postgres:postgres@localhost:5433/newsguard
```

### 2. Run Migrations

```bash
psql "postgresql://postgres:postgres@localhost:5433/newsguard" -f database/migrations/001_create_posts_table.sql
psql "postgresql://postgres:postgres@localhost:5433/newsguard" -f database/migrations/002_create_predictions_table.sql
```

If `psql` is not installed on the host, run it through Docker:

```bash
docker exec -i newsguard_db psql -U postgres -d newsguard < database/migrations/001_create_posts_table.sql
docker exec -i newsguard_db psql -U postgres -d newsguard < database/migrations/002_create_predictions_table.sql
```

### 3. Start Backend

```bash
cd backend
py -3.12 -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
$env:DATABASE_URL="postgresql://postgres:postgres@localhost:5433/newsguard"
$env:CHECKPOINT_PATH="models/reintel_final_model.pth"
uvicorn app:app --host 0.0.0.0 --port 8000 --reload
```

For macOS/Linux:

```bash
cd backend
python3.12 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
export DATABASE_URL="postgresql://postgres:postgres@localhost:5433/newsguard"
export CHECKPOINT_PATH="models/reintel_final_model.pth"
uvicorn app:app --host 0.0.0.0 --port 8000 --reload
```

### 4. Start Frontend

```bash
cd frontend
npm install
$env:VITE_API_BASE_URL="http://localhost:8000"
npm run dev
```

For macOS/Linux:

```bash
cd frontend
npm install
VITE_API_BASE_URL="http://localhost:8000" npm run dev
```

## Model Files

The backend expects the trained checkpoint at:

```text
backend/models/reintel_final_model.pth
```

You can override it:

```bash
$env:CHECKPOINT_PATH="D:\path\to\reintel_final_model.pth"
```

The checkpoint must include:

- `model_state_dict`
- `meta_cols`
- `tokenizer_config`
- `scaler`

## Data Import

```bash
python scripts/import_arrow.py ^
  --arrow database/reintel_test_dataset/reintel_test_dataset ^
  --db-url "postgresql://postgres:postgres@localhost:5433/newsguard" ^
  --output-dir uploads/images
```

Expected result:

- Rows are inserted into `posts`.
- Images are extracted to `uploads/images` when available.
- Engagement and metadata fields are calculated during import.

## Environment Reference

| Variable | Used by | Example |
| --- | --- | --- |
| `DATABASE_URL` | Backend, import script | `postgresql://postgres:postgres@localhost:5433/newsguard` |
| `CHECKPOINT_PATH` | Backend | `backend/models/reintel_final_model.pth` |
| `CORS_ORIGINS` | Backend | `http://localhost:5173` |
| `RATE_LIMIT_REQUESTS` | Backend | `12` |
| `RATE_LIMIT_PERIOD` | Backend | `60` |
| `VITE_API_BASE_URL` | Frontend | `http://localhost:8000` |

## Chrome Extension

1. Start the backend.
2. Open `chrome://extensions`.
3. Enable Developer mode.
4. Load `chrome_extension/` as an unpacked extension.
5. Open an article page and click Analyze.

The extension posts to `http://localhost:8000/predict`.

## API Smoke Tests

```bash
curl http://localhost:8000/health
curl http://localhost:8000/posts
curl -X POST http://localhost:8000/predict ^
  -H "Content-Type: application/json" ^
  -d "{\"title\":\"Test\",\"content\":\"This is a test article\"}"
```

## Build Checks

Backend syntax check:

```bash
python -m compileall backend
```

Frontend production build:

```bash
npm --prefix frontend run build
```

## Production Checklist

- Set `CORS_ORIGINS` to trusted domains only.
- Move secrets to the deployment platform secret manager.
- Use HTTPS in front of both frontend and API.
- Use persistent PostgreSQL storage with automated backups.
- Add monitoring for API latency, error rate, and container restarts.
- Keep model checkpoints outside the image if they are large or updated frequently.
- Consider PgBouncer when the API has many workers.
- Add authentication before exposing write or admin workflows.

## Troubleshooting

| Problem | Check |
| --- | --- |
| Backend cannot connect to DB | Confirm the DB URL uses `localhost:5433` on the host and `postgres:5432` inside Compose. |
| Tables are missing | Run migrations, or recreate the Compose volume so init scripts run again. |
| Frontend cannot call API | Confirm `VITE_API_BASE_URL=http://localhost:8000` and restart Vite after changing env. |
| Backend fails on startup | Confirm `backend/models/reintel_final_model.pth` exists. |
| Image predictions always say unavailable | Confirm submitted `image_url` is public and reachable from the backend container/process. |
| Docker reports port conflict | Stop the existing service on `5173`, `8000`, or `5433`, or change the compose port mapping. |

## Deployment Options

### Single VPS

1. Install Docker.
2. Clone the repo.
3. Place the model checkpoint in `backend/models/`.
4. Configure `.env` or platform environment variables.
5. Run `docker compose up -d --build`.
6. Put Nginx/Caddy in front for TLS and domains.

### Managed Cloud

Use separate services:

- PostgreSQL: managed database.
- Backend: container service with `DATABASE_URL` and `CHECKPOINT_PATH`.
- Frontend: static hosting or container.
- Uploads/model artifacts: object storage or mounted persistent volume.

Keep the same API contract. The frontend only needs `VITE_API_BASE_URL` updated at build time.
