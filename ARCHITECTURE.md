# Architecture

## System Overview

The project has four runtime surfaces:

- **FastAPI backend**: validates requests, calls the predictor, exposes post/stat APIs, and serves uploaded images.
- **PyTorch predictor**: preprocesses text, optional images, and metadata before running the multimodal model.
- **PostgreSQL database**: stores imported posts and prediction history.
- **React frontend and Chrome extension**: provide user-facing ways to browse posts and submit content for analysis.

```mermaid
flowchart LR
  FE[React Frontend] --> API[FastAPI Backend]
  EXT[Chrome Extension] --> API
  API --> P[Predictor]
  P --> M[MultiModel]
  P --> FC[Fact-check Helpers]
  API --> DB[(PostgreSQL)]
  API --> UP[uploads/]

  subgraph MultiModel
    TXT[PhoBERT Text Branch]
    IMG[ResNet18 Image Branch]
    META[Metadata MLP]
    FUSE[Gated Fusion + LayerNorm]
    CLS[REAL/FAKE Classifier]
    TXT --> FUSE
    IMG --> FUSE
    META --> FUSE
    FUSE --> CLS
  end
```

## Request Flow

1. The frontend or extension sends `title`, `content`, optional `image_url`, and optional `metadata` to `POST /predict`.
2. FastAPI validates non-empty text fields and forwards the request to `Predictor`.
3. `Predictor` rate-limits by client IP, normalizes text, builds metadata, fetches the image when present, and runs the model.
4. The response includes label, confidence, modality weights, fact-check summary, explanation messages, and image availability status.

## Data Flow

1. `scripts/import_arrow.py` reads Arrow/Parquet-style dataset artifacts.
2. Extracted records are inserted into `posts`.
3. Extracted images are written under `uploads/images`.
4. The frontend reads posts from `/posts`, `/posts/latest`, `/posts/trending`, and `/posts/search`.
5. Prediction history for imported posts is stored in `predictions` when `database.save_prediction()` is called by future workflows.

## Core Modules

| Module | Responsibility |
| --- | --- |
| `backend/app.py` | FastAPI setup, CORS, static uploads, routes, request validation. |
| `backend/predictor.py` | Runtime inference pipeline, text/image preprocessing, metadata features, rate limit, fact-check helpers. |
| `backend/model.py` | PyTorch multimodal model and checkpoint loading. |
| `backend/database.py` | PostgreSQL connection and query helpers. |
| `frontend/src/services/apiClient.js` | API client and frontend response normalization. |
| `scripts/import_arrow.py` | Dataset import into PostgreSQL and image extraction. |

## Configuration Boundaries

- Host database URL for local development: `postgresql://postgres:postgres@localhost:5433/newsguard`.
- Compose backend database URL: `postgresql://postgres:postgres@postgres:5432/newsguard`.
- Frontend API variable: `VITE_API_BASE_URL`.
- Backend checkpoint variable: `CHECKPOINT_PATH`.

## Model Contract

The checkpoint loaded by `load_multimodal_model()` must contain:

- `model_state_dict`
- `meta_cols`
- `tokenizer_config`
- `scaler`

The model returns:

- `logits`
- `gate_weights.text`
- `gate_weights.image`
- `gate_weights.meta`

The API maps class index `1` to `FAKE` and class index `0` to `REAL`.
