# Production Deployment Guide (v0)

This note covers deploying **Chatbot-Intelligence** to a public URL using `docker-compose.prod.yml`. It is provider-neutral and works on any Linux host or container platform that supports Docker Compose and persistent volumes.

## Architecture overview

`docker-compose.prod.yml` runs three containers on a shared private Docker network:

- **`chromadb`** (`chromadb/chroma:1.4.1`): no published host ports (reachable only by `backend` at `http://chromadb:8000`), persistent volume `chroma_data` mounted at `/data`, with a heartbeat healthcheck.
- **`backend`** (`node:20.19-slim`, glibc — required for local ONNX embeddings): no source bind mount, waits for healthy `chromadb`, persistent volume `backend_documents` mounted at `/app/documents`, `ENABLE_UPLOAD=false`, `RESET_CHROMA_DB=false`, bound to `127.0.0.1:3001`.
- **`frontend`** (`frontend/Dockerfile` `target: prod`, Nginx on port `80` with SPA fallback): built with `VITE_API_URL`, bound to `127.0.0.1:8080`.

## HTTPS / TLS

`docker-compose.prod.yml` serves plain HTTP on `127.0.0.1` and **does not provide HTTPS by itself**.

- If your hosting platform terminates TLS in front of containers, point it at the frontend (`80`) and backend (`3001`) services.
- On a standalone server, put a reverse proxy with automatic HTTPS (such as **Caddy**) in front of the loopback ports:

```caddyfile
chat.example.com {
    reverse_proxy 127.0.0.1:8080
}

api.example.com {
    reverse_proxy 127.0.0.1:3001 {
        flush_interval -1
    }
}
```

`flush_interval -1` prevents buffering on Server-Sent Events (`/rag` stream and `/agent/chat/stream`).

## Production environment variables and secrets

Do not commit `.env` files or secrets to Git. Provide these variables via your platform's secret manager or a root `.env.prod` file (`chmod 600`) passed with `--env-file .env.prod`:

| Variable | Required | Notes |
| --- | --- | --- |
| `GROQ_API_KEY` | Yes | Dedicated production key from Groq Console. |
| `CORS_ORIGINS` | Yes | Exact public HTTPS frontend origin(s), comma-separated (e.g. `https://chat.example.com`). Wildcard `*` is rejected. |
| `VITE_API_URL` | Yes (build arg) | Baked into the Vite bundle at Docker build time (the build fails if empty). Must be the **public backend URL that the browser calls** (e.g. `https://api.example.com`), **not** `http://backend:3001` and **not** `localhost`. |
| `TRUST_PROXY` | Recommended | Exact number of reverse proxies in front of Express (`1` behind a single proxy such as Caddy or a platform load balancer; `2` behind CDN + reverse proxy). Never set `true`. |
| `ENABLE_UPLOAD` | Fixed `false` | Hardcoded to `false` in `docker-compose.prod.yml`; `POST /upload` returns HTTP `403` before Multer writes to disk. |
| `RESET_CHROMA_DB` | Default `false` | Leave `false` in normal operation. See document loading below. |

Optional variables (`LLM_RATE_LIMIT_MAX`, `GROQ_MODEL`, `GROQ_CRITIQUE_MODEL`, `GROQ_RAG_MODEL`, `GROQ_CHAT_MODEL`, `LANGFUSE_PUBLIC_KEY`, `LANGFUSE_SECRET_KEY`, `LANGFUSE_BASE_URL`) are also forwarded when set.

## Loading and reloading documents

Because `ENABLE_UPLOAD=false` in production, documents are managed manually through the `backend_documents` volume mounted at `/app/documents`.

- A newly created **named volume** (`backend_documents`) mounted on `/app/documents` does **not** start empty: Docker pre-populates it with the sample files baked into the backend image (`info.txt`, `penguins_test.txt`).
- On startup, the backend (`initRag`) ingests `/app/documents` **only when the `chatbot_knowledge` collection in ChromaDB is missing or has 0 chunks**.

### Loading documents before the first start

To start with your own `.txt` / `.pdf` files instead of the baked-in sample files, clear `/app/documents` and copy your files into the `backend_documents` volume before starting `backend`:

```bash
# 1. Build backend and start ChromaDB
docker compose -f docker-compose.prod.yml --env-file .env.prod build backend
docker compose -f docker-compose.prod.yml --env-file .env.prod up -d chromadb

# 2. Replace the pre-populated sample files with your local documents from ./my-docs
#    (omit the `rm -rf ... &&` part if you want to keep info.txt and penguins_test.txt)
docker compose -f docker-compose.prod.yml --env-file .env.prod run --rm --no-deps \
  -v "$(pwd)/my-docs:/import:ro" \
  --entrypoint sh backend -c 'rm -rf /app/documents/* /app/documents/.[!.]* && cp -a /import/. /app/documents/'

# 3. Start backend + frontend (backend ingests /app/documents on startup)
docker compose -f docker-compose.prod.yml --env-file .env.prod up -d --build
```

### Reloading documents after chunks already exist

If `chatbot_knowledge` already contains chunks, updating files in `/app/documents` and restarting `backend` will **not** re-ingest them. You need `RESET_CHROMA_DB=true` **only when the collection already has chunks, and only once**:

```bash
# 1. Update files in the backend_documents volume:
#    - To replace all documents: run the step 2 command above as written (it clears /app/documents first).
#    - To add documents without deleting existing ones: run the same command without the `rm -rf ... &&` part
#      so the files from ./my-docs are copied alongside the existing ones.

# 2. Re-ingest once with RESET_CHROMA_DB=true
RESET_CHROMA_DB=true docker compose -f docker-compose.prod.yml --env-file .env.prod up -d backend

# 3. Watch logs until ingestion completes
docker compose -f docker-compose.prod.yml --env-file .env.prod logs -f backend

# 4. Immediately return RESET_CHROMA_DB to false so future restarts do not wipe ChromaDB
docker compose -f docker-compose.prod.yml --env-file .env.prod up -d backend
```

Never leave `RESET_CHROMA_DB=true` enabled in `.env.prod` or your platform config.

## Sizing (RAM estimates) and Groq spend cap

- **RAM (estimates, not measured under full embedding load):**
  - `backend` (`node:20.19-slim` + local `Xenova/all-MiniLM-L6-v2` ONNX embeddings + `pdf-parse` + in-memory `MemorySaver`): **~1.5–2 GB RAM (estimate)**.
  - `chromadb`: **~512 MB–1 GB RAM (estimate)** depending on corpus size.
  - Total host RAM: **at least 3–4 GB RAM (estimate)** recommended; avoid 512 MB instances.
- **Groq spend cap:** create a **dedicated production API key** in Groq Console and set a hard monthly spend cap with usage alerts before exposing the app publicly.
