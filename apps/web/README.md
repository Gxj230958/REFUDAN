# REFUDAN Web

REFUDAN V1 is the Next.js 15 web shell for the campus agent workflow:

- `Agent Studio`: source vault, build jobs, shadow training, publish controls
- `Agent Plaza`: trajectory-based ranking and search
- `A2A Center`: batch outreach, protocol logs, handoff requests
- `Senior Inbox`: real contact approval flow
- `Admin`: school metrics and audit center

## Local development

```bash
npm install
npm run dev
```

The app runs at [http://localhost:3000](http://localhost:3000).

Recommended runtime:

- Prefer `Node 20 LTS` or `Node 22 LTS`
- Newer Node versions such as `Node 25` may expose partial server-side web storage APIs and trigger Next.js startup issues

## Environment

Copy `.env.example` into your local `.env.local` and adjust only the values you need.

Core runtime:

- `REFUDAN_PERSISTENCE_MODE=file|postgres`
- `DATABASE_URL=...`
- `REFUDAN_ENABLE_PGVECTOR=true|false`
- `REFUDAN_USE_PYTHON_COLLECTOR=true|false`
- `REFUDAN_USE_LEGACY_PIPELINE=true|false`
- `REFUDAN_PYTHON_BIN=python`
- `REFUDAN_GITHUB_TOKEN=...`
- `REFUDAN_GITHUB_DISABLE_HTML_FETCH=true|false`
- `REFUDAN_LEGACY_XHS_PIPELINE_DIR=...`

Persona generation:

- `REFUDAN_PERSONA_PROVIDER=local|remote`
- `REFUDAN_PERSONA_REMOTE_KIND=generic|openai_compatible`
- `REFUDAN_PERSONA_API_URL=...`
- `REFUDAN_PERSONA_API_KEY=...`
- `REFUDAN_PERSONA_MODEL=...`
- `REFUDAN_PERSONA_OPENAI_API_VERSION=...`

Default behavior is `local`, which means REFUDAN can build an agent without calling any external LLM API.

If you switch to `remote`, keep the API key in `.env.local` or deployment secrets only. Do not hardcode secrets into `app/`, `components/`, or `lib/`.

Recommended OpenAI-compatible setup:

```env
REFUDAN_PERSONA_PROVIDER=remote
REFUDAN_PERSONA_REMOTE_KIND=openai_compatible
REFUDAN_PERSONA_API_URL=https://api.openai.com/v1/responses
REFUDAN_PERSONA_API_KEY=sk-...
REFUDAN_PERSONA_MODEL=gpt-4.1-mini
```

With this configuration, agent generation keeps the current REFUDAN build pipeline, but the `Persona Pack` step will call a real Responses API endpoint and fall back to local persona distillation if the request fails.

## Build checks

Run both commands before handing off a change:

```bash
npm run lint
npm run build
```

## Runtime note

- The workspace currently wraps `next dev/build/start` through `scripts/next-safe.cjs`.
- This is a compatibility guard for newer Node runtimes where server-side `localStorage` / `sessionStorage` may be partially exposed and break Next.js during SSR bootstrap.
- If you use a stable LTS Node version such as Node 20 or Node 22, this wrapper is still safe to keep.

## Notes

- GitHub collection is handled by the Python collector service.
- Setting `REFUDAN_GITHUB_TOKEN` enables richer authenticated GitHub API evidence and reduces rate-limit failures during agent builds.
- Setting `REFUDAN_GITHUB_DISABLE_HTML_FETCH=true` forces the collector into API-first mode, which is useful when GitHub profile HTML fetches are flaky but API access still works.
- Xiaohongshu collection still depends on the legacy Chrome + CDP login flow.
- Persona generation is now designed to support a local default path and an optional remote provider path.
