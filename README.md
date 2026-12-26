# Kado Proxy (Vercel)

A tiny transparent proxy for `https://api.kado.so/v1`, deployed as a Vercel
serverless function at `api/v1/[...path].js`. It forwards method, headers and
body, streams the response back, and injects a fixed `safety_identifier`
into `POST /chat/completions` requests that don't already have one.

- **No API key is stored or committed.** Your Kado key is sent by OpenCode in
  the `Authorization` header at request time and passed straight through.
- `safety_identifier` is `sha256(KADO_SAFETY_SEED)` (hex). Set
  `KADO_SAFETY_SEED` in Vercel → Project → Settings → Environment Variables.
  If unset, it falls back to the original local seed so behaviour is unchanged.

## Live endpoint

```
https://YOUR-PROJECT.vercel.app/v1
```

Requests go to `/v1/...` (rewritten to `/api/v1/...` on Vercel). For example
`GET /v1/models`, `POST /v1/chat/completions`.

## Use in OpenCode

Point OpenCode's provider at the live `/v1` base URL and use **your own**
Kado key (placeholder below — never commit a real key):

```jsonc
// opencode.json
{
  "$schema": "https://opencode.ai/config.json",
  "provider": {
    "kado": {
      "npm": "@ai-sdk/openai-compatible",
      "name": "Kado",
      "options": {
        "baseURL": "https://YOUR-PROJECT.vercel.app/v1",
        "apiKey": "YOUR_KADO_API_KEY"
      },
      "models": {
        // Use a model id returned by GET /v1/models with your key, e.g.:
        "REPLACE_WITH_A_KADO_MODEL_ID": { "name": "Kado model" }
      }
    }
  }
}
```

Test the endpoint with your key:

```bash
curl https://YOUR-PROJECT.vercel.app/v1/models \
  -H "Authorization: Bearer YOUR_KADO_API_KEY"
```

## Local run

```bash
KADO_SAFETY_SEED=your-seed node new.mjs
# http://127.0.0.1:8787/v1 -> https://api.kado.so/v1
```

`new.mjs` is only a local wrapper around the same handler used on Vercel.

## Deploy

Push this repo to GitHub, then import it in Vercel (Add New → Project),
set `KADO_SAFETY_SEED`, and deploy. No build command or output directory
is needed.
