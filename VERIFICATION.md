# Verification Checklist

Use this checklist before demo, handoff, or deployment.

## Configuration

- [ ] `backend/models/reintel_final_model.pth` exists.
- [ ] `.env` or shell env uses `DATABASE_URL=postgresql://postgres:postgres@localhost:5433/newsguard` for local manual runs.
- [ ] Frontend uses `VITE_API_BASE_URL=http://localhost:8000`.
- [ ] `CORS_ORIGINS` is restricted for production.

## Database

- [ ] PostgreSQL container is running.

```bash
docker ps
```

- [ ] Database accepts connections.

```bash
psql "postgresql://postgres:postgres@localhost:5433/newsguard" -c "select 1;"
```

- [ ] Required tables exist.

```bash
psql "postgresql://postgres:postgres@localhost:5433/newsguard" -c "\dt"
```

- [ ] Migrations have created `posts` and `predictions`.

## Backend

- [ ] Python files compile.

```bash
python -m compileall backend
```

- [ ] Backend starts without checkpoint or database errors.

```bash
cd backend
uvicorn app:app --host 0.0.0.0 --port 8000 --reload
```

- [ ] Health endpoint returns `{"status":"ok"}`.

```bash
curl http://localhost:8000/health
```

- [ ] Prediction endpoint returns a label and confidence.

```bash
curl -X POST http://localhost:8000/predict ^
  -H "Content-Type: application/json" ^
  -d "{\"title\":\"Test\",\"content\":\"This is a test article\"}"
```

- [ ] Post endpoints respond.

```bash
curl http://localhost:8000/posts
curl http://localhost:8000/stats
```

## Frontend

- [ ] Dependencies install.

```bash
npm --prefix frontend install
```

- [ ] Production build succeeds.

```bash
npm --prefix frontend run build
```

- [ ] Development server opens at http://localhost:5173.

```bash
npm --prefix frontend run dev
```

- [ ] Feed renders either imported posts or fallback sample data.
- [ ] Search/latest/trending actions call the backend without console errors.

## Docker Compose

- [ ] Full stack builds.

```bash
docker compose up --build
```

- [ ] All services are healthy/running.

```bash
docker compose ps
```

- [ ] Backend logs do not show database connection failures.

```bash
docker compose logs backend
```

## Data Import

- [ ] Import script runs against Docker database.

```bash
python scripts/import_arrow.py ^
  --arrow database/reintel_test_dataset/reintel_test_dataset ^
  --db-url "postgresql://postgres:postgres@localhost:5433/newsguard" ^
  --output-dir uploads/images
```

- [ ] Imported post count is greater than zero.

```bash
psql "postgresql://postgres:postgres@localhost:5433/newsguard" -c "select count(*) from posts;"
```

## Chrome Extension

- [ ] `chrome_extension/manifest.json` loads in Chrome Developer mode.
- [ ] Analyze button extracts title/content from an article-like page.
- [ ] Extension receives a response from `http://localhost:8000/predict`.
- [ ] Error states are visible when the backend is stopped.

## Known Manual Checks

- [ ] Remote image URL is reachable from the backend process/container.
- [ ] Large article text is clamped rather than crashing inference.
- [ ] Rate limit returns HTTP 429 after the configured threshold.
- [ ] `/posts/{post_id}` returns 404 for missing posts, not 500.
