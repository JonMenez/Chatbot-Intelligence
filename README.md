# Ethereal Intelligence

[![Backend CI](https://github.com/JonMenez/Chatbot-Intelligence/actions/workflows/ci.yml/badge.svg)](https://github.com/JonMenez/Chatbot-Intelligence/actions/workflows/ci.yml)

A document-grounded RAG chatbot and a tool-using LangGraph agent, built as a portfolio project to demonstrate practical AI engineering: local embeddings, a custom tool-loop breaker, and a self-critique pass.

**Live demo:** [https://chat.joangimenez.dev](https://chat.joangimenez.dev) (hosted with Docker Compose + Caddy on Oracle Cloud; preloaded sample documents, `POST /upload` disabled in production, 20 req/min rate limit).

## What it does

The React UI (`frontend/src/hooks/useChat.js`) exposes two modes:

- **RAG mode** — retrieve chunks from ChromaDB and answer only from that context, with source attribution and a heuristic confidence score.
- **Agent mode** (default) — a LangGraph ReAct agent that can search the knowledge base, list uploaded documents, or run a sanitized calculator, then send the draft answer through a self-critique pass.

### Implemented in this repository

- **RAG pipeline** (`backend/src/services/ragService.js`): `RecursiveCharacterTextSplitter` (chunk size 1000, overlap 200), top-5 similarity search with a 0.20 score threshold, and dictionary-based query expansion (`backend/src/services/queryExpander.js`).
- **Local embeddings + ChromaDB**: `Xenova/all-MiniLM-L6-v2` via `@langchain/community` Hugging Face Transformers embeddings; persistent collection `chatbot_knowledge` (cosine space). Chroma runs in Docker. Documents can also be ingested at runtime through `POST /upload`. Chunks are embedded and written to Chroma in sequential micro-batches of 8 to keep CPU/ONNX memory bounded on large PDFs.
- **LangGraph ReAct agent** (`backend/src/agents/mainAgent.js`): `createReactAgent` with three tools:
  - `search_knowledge_base` — `backend/src/tools/ragSearchTool.js`
  - `registry_tool` — `backend/src/tools/registryTool.js`
  - `calculator_tool` — `backend/src/tools/calculatorTool.js` (input is sanitized; the expression is then evaluated with `new Function`)
- **Loop-breaker and tool-call repair** — `postModelHook` in `backend/src/agents/mainAgent.js` (see below).
- **Self-critique pass** — `backend/src/services/selfCritiqueService.js`, invoked from `backend/src/services/agentService.js`.
- **SSE streaming** — in RAG mode, tokens are streamed as the model produces them (`answerWithRagStream`). In agent mode the flow is two-phase: the graph is invoked to completion, then the critiqued answer is streamed. The events the backend actually emits are `thinking`, `stream`, `final_response`, and `error`.
- **Prompt-level grounding** — anti-hallucination instructions in the RAG system prompt when context is missing or below the similarity threshold.
- **Optional Langfuse traces** — Langfuse v5 on OpenTelemetry (`@langfuse/otel` + `@langfuse/langchain`), configured in `backend/src/config/langfuse.js` and attached to agent runs in `agentService.js`. Tracing is enabled only when `LANGFUSE_PUBLIC_KEY` and `LANGFUSE_SECRET_KEY` are set; spans are batched and flushed on shutdown.
- **Rate limiting** — `express-rate-limit` in `backend/server.js`: 20 requests/min per IP shared across `/chat`, `/rag`, and `/agent/*`, and 5 requests/min per IP on `/upload`. Over the limit, the API returns `429` before any LLM, Chroma, or Multer work happens.
- **Tests and CI** — Vitest suite in `backend/test/` (`npm test`), run on every push to `main` and on pull requests by GitHub Actions (`.github/workflows/ci.yml`).
- **Session memory** — LangGraph `MemorySaver` keyed by `thread_id`. This is in-memory only and does not survive a process restart.

An LLM-as-a-judge helper (`evaluateRagResponse` in `ragService.js`) can score answer faithfulness, and a route is declared in `backend/src/routes/ragRoutes.js`, but **`server.js` does not mount `POST /rag/evaluate`**, so it is not reachable in the running app.

## Stack

| Layer | What this repository uses |
| --- | --- |
| Frontend | React 19, Vite, Tailwind CSS 4 (`frontend/`) |
| Backend | Express 5, Node 20.19 (`backend/server.js`) |
| Agent | LangGraph `createReactAgent` (ReAct) |
| LLMs | Groq. Agent default: `openai/gpt-oss-20b` (`GROQ_MODEL` in `mainAgent.js`). Self-critique default: `openai/gpt-oss-20b` (`GROQ_CRITIQUE_MODEL`). Direct RAG pipeline: `openai/gpt-oss-120b` (`GROQ_RAG_MODEL` in `ragService.js`). Plain chat: `openai/gpt-oss-120b` (`GROQ_CHAT_MODEL` in `chatService.js`). |
| Embeddings | Local `all-MiniLM-L6-v2` (Xenova / ONNX) |
| Vector store | ChromaDB (Docker), collection `chatbot_knowledge` |
| Observability | Optional Langfuse (v5, OpenTelemetry) |
| Testing | Vitest, GitHub Actions |

There is no MongoDB in this project.

## Loop-breaker and self-critique

**`postModelHook`** (`backend/src/agents/mainAgent.js`) runs after each model step, before tools execute. It:

1. Maps hallucinated tool names (for example `calc`, `search`, or `registry`) to the real tool names.
2. Normalizes arguments (a raw string becomes `{ expression }` or `{ query }` as required).
3. Detects a loop: if the model is about to call the same tool with the same arguments as an earlier call in the thread, the hook drops that call, injects the last tool result (or a short fallback), and forces a text reply so the agent does not hang.

The agent invocation also sets `recursionLimit: 20`. A small wrapper around the Groq client retries `400` / `tool_use_failed` errors up to three times.

**Self-critique** is a second Groq call after the agent produces a draft. Using the conversation and any tool results as context, it either leaves the draft unchanged or rewrites it. If the critique times out or fails, the original draft is returned. In streaming agent mode, the user sees this critiqued text — not the raw tokens from the tool-calling loop.

## Architecture

```mermaid
flowchart TD
    subgraph Frontend["Frontend"]
        UI["React UI"]
    end

    subgraph Backend["Backend / Express API"]
        API["Express API + Rate Limiting (20 req/min LLM, 5 req/min /upload)"]
        RAG["Direct RAG pipeline"]
        Agent["LangGraph ReAct agent"]
        Hook["postModelHook"]
        Tools["search_knowledge_base / registry_tool / calculator_tool"]
        Critique["Self-critique pass"]
        Embed["Local embeddings (all-MiniLM-L6-v2)"]
    end

    subgraph Storage["Storage"]
        Chroma["ChromaDB"]
    end

    subgraph External["External Services"]
        Groq["Groq API"]
        Langfuse["Langfuse (optional)"]
    end

    UI -->|"POST /rag, /agent/chat/stream, /upload"| API
    API -->|"POST /rag, /upload"| RAG
    API -->|"POST /agent/chat/stream"| Agent
    Agent --> Hook
    Hook --> Agent
    Agent --> Tools
    Tools --> RAG
    Agent --> Critique
    RAG --> Embed
    Embed --> Chroma
    RAG --> Chroma
    Agent -->|"openai/gpt-oss-20b"| Groq
    Critique -->|"openai/gpt-oss-20b"| Groq
    RAG -->|"openai/gpt-oss-120b"| Groq
    Agent -.-> Langfuse
    RAG -.->|"SSE tokens"| UI
    Critique -.->|"SSE thinking, stream, final_response"| UI
```

## Setup

### Requirements

- Node.js 20.19 for the backend (`backend/.nvmrc`). The backend `engines` field requires `>=20.16 <21 || >=22.3` because of `pdf-parse` v2; older Node 20 releases will fail. Run `nvm use` inside `backend/` and `frontend/`.
- npm 10+
- Docker and Docker Compose (required for ChromaDB)
- A Groq API key

### Environment files

Copy the examples and fill in values. Do not commit `.env` files.

```bash
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env
```

`GROQ_API_KEY` is required. Every other variable the code reads is optional and documented in those files. Docker Compose loads `backend/.env` and `frontend/.env`, and also sets `CHROMA_URL=http://chromadb:8000` on the backend service.

`TRUST_PROXY` controls Express' `trust proxy` setting, which rate limiting uses to resolve the client IP. Leave it at `false` (the default) when the backend is exposed directly, as in the Docker Compose setup; otherwise clients can spoof `X-Forwarded-For` to bypass the limits. Set it to `1` when the backend runs behind a single reverse proxy.

### Method 1: Docker Compose (recommended)

This starts the frontend, backend, and ChromaDB together.

```bash
# From the repository root
docker compose up -d --build
# Equivalent: docker-compose up -d --build
```

- UI: http://localhost:5173
- API: http://localhost:3001

Logs: `docker compose logs -f backend` (or `frontend` / `chromadb`). Stop with `docker compose down`.

If a container fails because of stale anonymous `node_modules` volumes or an ONNX / Alpine linking error, reset with `docker compose down -v` and rebuild. The backend image must stay on a glibc base (`node:20.19-slim`); Alpine will break the local embedding runtime.

For production deployments (`docker-compose.prod.yml`), see [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

### Method 2: Hybrid local mode (Node.js + Docker ChromaDB)

ChromaDB still has to run in Docker for RAG to work.

**Terminal 1 — ChromaDB (port 8000):**

```bash
docker run --name chatbot_chroma -p 8000:8000 -v "$(pwd)/chroma_data:/data" chromadb/chroma:1.4.1
```

**Terminal 2 — Backend (port 3001):**

```bash
cd backend
npm install
npm run dev
```

**Terminal 3 — Frontend (port 5173):**

```bash
cd frontend
npm install
npm run dev
```

Open http://localhost:5173.

Sample files for a first RAG query live in `backend/documents/` (`info.txt`, `penguins_test.txt`).

### Running tests

```bash
npm --prefix backend test
```

The suite needs no Groq key, ChromaDB, or network access: external services are mocked. The rate-limit test binds an HTTP server on `127.0.0.1`.

### Troubleshooting

- **`GROQ_API_KEY` missing:** add it to `backend/.env` and restart the backend. `GET /health` reports whether the key is configured and whether the Groq client initialized.
- **`ChromaConnectionError`:** start Chroma first (`docker compose up chromadb` or the `docker run` command above).
- **Frontend cannot reach the API:** confirm the backend is on port 3001 and that `VITE_API_URL` matches, then check the browser console.

## API endpoints

These are the routes `backend/server.js` actually mounts:

| Method | Path | Rate limit (per IP) | Description |
| --- | --- | --- | --- |
| `GET` | `/` | — | Static API status page |
| `GET` | `/health` | — | Server status, Groq readiness, and whether `GROQ_API_KEY` is set |
| `POST` | `/chat` | 20/min (shared LLM budget) | Plain chat completion (no RAG retrieval, no agent tools) |
| `POST` | `/rag` | 20/min (shared LLM budget) | Direct RAG QA. Set `stream: true` in the body to use SSE |
| `POST` | `/upload` | 5/min | Upload documents and ingest them into ChromaDB |
| `GET` | `/documents` | — | List files in the documents directory |
| `POST` | `/agent/chat` | 20/min (shared LLM budget) | LangGraph agent, JSON response (includes a self-critique pass) |
| `POST` | `/agent/chat/stream` | 20/min (shared LLM budget) | LangGraph agent, SSE (`thinking`, `stream`, `final_response`, `error`) |

Rate-limited requests receive `429` with a JSON `error` message and standard `RateLimit-*` headers.

`POST /rag/evaluate` is defined in `backend/src/routes/ragRoutes.js` but is **not** mounted by `server.js`.

## Known limitations / Roadmap

Current limitations of the running app:

- Agent SSE emits `thinking`, `stream`, `final_response`, and `error` only. The frontend has handlers for `tool_call`, but the backend does not send that event.
- The faithfulness eval helper and `POST /rag/evaluate` are not mounted on the running server.
- Conversation memory is in-process (`MemorySaver`) and is lost on restart.
- Rate limiting uses the in-memory store, so counters reset on restart and are not shared across multiple backend instances.
- CI covers the backend only; the frontend has no automated tests yet.

Other known gaps, for a later pass:

- Local `docker-compose.yml` runs the `dev` stage of `frontend/Dockerfile` (Vite dev server) and bind-mounts source directories; `docker-compose.prod.yml` builds the `prod` Nginx stage without source bind-mounts (`ENABLE_UPLOAD=false`, loopback-bound ports), leaving HTTPS/TLS termination to an external reverse proxy or hosting platform (see [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)).
- The `Discover` and `Profile` UI pages are placeholders.

Roadmap (not implemented here): mount and document the eval endpoint and publish a faithfulness table; stream intermediate tool events in agent mode; persist session memory; add frontend tests to CI.

## Demo

TODO: add a short GIF showing a document upload, a RAG question with sources, and an agent turn that uses a tool.

- Live demo: [https://chat.joangimenez.dev](https://chat.joangimenez.dev)

## Evaluation

TODO: add a faithfulness eval table from a small golden set (in-context, out-of-context, and hallucination cases). The scoring helper already lives in `evaluateRagResponse` (`backend/src/services/ragService.js`).

## License

MIT. See [LICENSE](LICENSE).
