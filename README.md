# Multimodal Fake News Detection

NewsGuard is a local-first platform for multimodal fake-news detection. It combines a FastAPI backend, a PyTorch text/image/metadata model, PostgreSQL storage, a React feed UI, and a Chrome extension for analyzing article-like pages.

## What Is Included

- FastAPI API for predictions, post browsing, search, statistics, and health checks.
- PyTorch multimodal model wrapper using PhoBERT text features, ResNet18 image features, and metadata features.
- PostgreSQL schema and import script for ReINTEL-style Arrow datasets.
- React + Vite frontend with a social-feed style interface.
- Chrome extension that extracts page content and sends it to the backend.
- Docker Compose stack for PostgreSQL, backend, and frontend.

## Project Layout

```text
.
|-- backend/
|   |-- app.py                  # FastAPI app and API routes
|   |-- database.py             # PostgreSQL query helpers
|   |-- model.py                # Multimodal PyTorch architecture
|   |-- predictor.py            # Inference, preprocessing, fact-check helpers
|   |-- requirements.txt
|   `-- models/                 # Put trained checkpoint files here
|-- chrome_extension/           # Manifest V3 extension
|-- database/
|   |-- migrations/             # PostgreSQL init SQL
|   `-- reintel_test_dataset/   # Small local dataset artifact
|-- frontend/
|   |-- src/
|   |-- package.json
|   `-- Dockerfile
|-- scripts/
|   `-- import_arrow.py
|-- docker-compose.yml
|-- Dockerfile                  # Backend image
|-- DEPLOYMENT.md
|-- ARCHITECTURE.md
`-- VERIFICATION.md
```

## Prerequisites

- Docker Desktop or Docker Engine.
- Python 3.12+ for manual backend development.
- Node.js 20+ for manual frontend development.
- A trained checkpoint at `backend/models/reintel_final_model.pth`.

## Quick Start With Docker Compose

```bash
docker compose up --build
```

Services:

| Service | URL |
| --- | --- |
| Frontend | http://localhost:5173 |
| Backend API | http://localhost:8000 |
| Swagger UI | http://localhost:8000/docs |
| PostgreSQL | `localhost:5433`, database `newsguard`, user `postgres`, password `postgres` |

Useful checks:

```bash
docker compose ps
curl http://localhost:8000/health
```

## Database: Option A Docker

Phu's local setup uses PostgreSQL in Docker. If you only need the database while running backend/frontend manually:

```bash
docker run -d --name newsguard_db ^
  -e POSTGRES_DB=newsguard ^
  -e POSTGRES_USER=postgres ^
  -e POSTGRES_PASSWORD=postgres ^
  -p 5433:5432 ^
  -v postgres_data:/var/lib/postgresql/data ^
  postgres:15-alpine
```

Connection string:

```text
postgresql://postgres:postgres@localhost:5433/newsguard
```

Apply migrations when using the standalone DB container:

```bash
psql "postgresql://postgres:postgres@localhost:5433/newsguard" -f database/migrations/001_create_posts_table.sql
psql "postgresql://postgres:postgres@localhost:5433/newsguard" -f database/migrations/002_create_predictions_table.sql
```

When using `docker compose up`, migrations are mounted into `/docker-entrypoint-initdb.d` and run automatically the first time the PostgreSQL volume is created.

## Manual Development

Backend:

```bash
cd backend
py -3.12 -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
$env:DATABASE_URL="postgresql://postgres:postgres@localhost:5433/newsguard"
$env:CHECKPOINT_PATH="models/reintel_final_model.pth"
uvicorn app:app --host 0.0.0.0 --port 8000 --reload
```

Frontend:

```bash
cd frontend
npm install
$env:VITE_API_BASE_URL="http://localhost:8000"
npm run dev
```

## Environment Variables

Copy `.env.example` when you need a shared local template.

| Variable | Default | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | `postgresql://postgres:postgres@localhost:5433/newsguard` | Backend database connection. |
| `CHECKPOINT_PATH` | `backend/models/reintel_final_model.pth` | Trained model checkpoint path. |
| `VITE_API_BASE_URL` | `http://localhost:8000` | Frontend API base URL. |
| `RATE_LIMIT_REQUESTS` | `12` | Requests allowed per client window. |
| `RATE_LIMIT_PERIOD` | `60` | Rate-limit window in seconds. |
| `CORS_ORIGINS` | `*` | Comma-separated allowed origins. |

## API Summary

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/health` | Health check. |
| `POST` | `/predict` | Run multimodal inference for submitted content. |
| `GET` | `/posts` | Paginated post list. |
| `GET` | `/posts/latest` | Latest posts. |
| `GET` | `/posts/trending` | Posts sorted by engagement. |
| `GET` | `/posts/search?q=...` | Search post text. |
| `GET` | `/posts/{post_id}` | Single post detail. |
| `GET` | `/posts/{post_id}/predictions` | Prediction history for a post. |
| `GET` | `/stats` | Aggregate counts. |

Example:

```bash
curl -X POST http://localhost:8000/predict ^
  -H "Content-Type: application/json" ^
  -d "{\"title\":\"Test title\",\"content\":\"Article body text\"}"
```

## Import Data

```bash
python scripts/import_arrow.py ^
  --arrow database/reintel_test_dataset/reintel_test_dataset ^
  --db-url "postgresql://postgres:postgres@localhost:5433/newsguard" ^
  --output-dir uploads/images
```

The script reads Arrow/Parquet-style data, extracts images when present, calculates metadata, and inserts posts into PostgreSQL.

## Chrome Extension

1. Open `chrome://extensions`.
2. Enable Developer mode.
3. Click Load unpacked.
4. Select `chrome_extension/`.
5. Keep the backend running at `http://localhost:8000`.

## Common Commands

```bash
docker compose up --build
docker compose logs -f backend
docker compose logs -f postgres
docker compose down
npm --prefix frontend run build
```

## Notes

- The default Docker Compose file does not require an NVIDIA runtime. PyTorch will use CUDA only when a GPU is available inside the container/runtime.
- Do not commit trained checkpoints, uploaded images, virtual environments, or local `.env` files.
- See [DEPLOYMENT.md](DEPLOYMENT.md) for deployment steps and [ARCHITECTURE.md](ARCHITECTURE.md) for the technical design.
