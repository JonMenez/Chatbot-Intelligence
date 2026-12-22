# AGENTS.md

Instructions for AI coding agents working in this repository.

## Project

RAG chatbot: an Express + LangChain backend (Groq LLMs, local HuggingFace embeddings, ChromaDB)
and a React 19 + Vite + Tailwind frontend, orchestrated with Docker Compose.
Architecture rules and constraints live in [AI_GUIDELINES.md](AI_GUIDELINES.md). Read it before changing code.

## Setup & commands

The backend is pinned to Node 20.19 (`backend/.nvmrc`, `backend/Dockerfile`, CI).

```bash
# Backend: install and run tests (vitest, tests in backend/test/)
cd backend && npm ci && npm test

# Frontend: install, lint and build
cd frontend && npm ci && npm run lint && npm run build

# Full stack: ChromaDB (8000), backend (3001), frontend (5173)
docker compose up --build
```

- Environment: copy `backend/.env.example` to `backend/.env` and `frontend/.env.example` to `frontend/.env`.
- CI (`.github/workflows/ci.yml`) runs `npm ci` and `npm test` in `backend/` on every push to `main` and on every pull request.
  Frontend lint and build are local checks only.

## Hard rules

- Backend is pinned to Node 20.19 for now; a move to Node 22 is deferred until after v0.
- Do not use `--legacy-peer-deps` and do not add an `.npmrc`. Dependencies must install cleanly with `npm ci`.
- The backend image must be `node:20.19-slim` (glibc). Never use an alpine image for the backend:
  musl breaks the ONNX runtime used for embeddings.
- Keep the RAG fallback answer exactly as written:
  *"I don't have enough information in the knowledge base to answer this accurately."*
- Never commit `.env` files, API keys or other secrets.

See [AI_GUIDELINES.md §3](AI_GUIDELINES.md#3-strict-operating-rules) and
[§4](AI_GUIDELINES.md#4-rag-implementation-standards) for the full rationale.

## How to work

1. Propose a plan first and wait for approval before editing files.
2. Work in small steps and have each step reviewed before moving on.
3. Run the backend tests (`cd backend && npm test`) before each commit.
4. Make one atomic commit per working change.
5. Use Conventional Commits in English, e.g. `feat(backend): ...`, `fix(backend): ...`, `docs: ...`, `ci: ...`.

## How to finish

When a task is done, report:

1. **Diff summary**: which files changed and why.
2. **Tests run**: the exact commands and their results.
3. **PR description**: a title in Conventional Commit style, plus a summary, the motivation and how it was tested.
