# PolyProvision API

Express API in front of Supabase. Setup and scripts are in the root README; copy `.env.example` to
`.env`.

## CORS

`CORS_ORIGIN` lists the browser origins allowed to call the API, separated by commas, for example
`https://app.example.com,http://localhost:5173`. When it is unset or blank, only the Vite dev server
(`http://localhost:5173`) is allowed.

## Requests

- `GET /health` is public. Every `/api` route needs `Authorization: Bearer <Supabase access token>`,
  and reads and writes only that user's rows. A user id sent in a body or query is ignored.
- Bodies are JSON objects of at most 32 KB. Unknown fields are ignored.
- Ids are UUIDs. Date-times are ISO 8601 with a time zone (what `toISOString()` produces); a bare
  `YYYY-MM-DD` is also accepted where a date-time is expected.
- Ranges and allowed values are in `services/validators.ts`.

## Errors

Every error has the same shape:

```json
{ "error": { "code": "invalid_request", "message": "calories must be a whole number from 0 to 20000" } }
```

| Status | `code`                           |
| ------ | -------------------------------- |
| 400    | `invalid_request`, `invalid_json` |
| 401    | `unauthorized`                   |
| 403    | `forbidden`                      |
| 404    | `not_found`                      |
| 409    | `conflict`                       |
| 413    | `payload_too_large`              |
| 415    | `unsupported_media_type`         |
| 500    | `internal_error`                 |

A 500 never describes what went wrong. Look up the response's `X-Request-Id` header in the logs.

## Logs

One JSON object per line on stdout (errors on stderr), ready for CloudWatch Logs. Each request logs:

```json
{"time":"2026-12-03T20:15:04.120Z","level":"info","msg":"request","request_id":"…","method":"GET","route":"/api/menu","status":200,"duration_ms":84.2}
```

`route` is the route pattern (`/api/meal-logs/:logId`), or `unmatched`. Tokens, headers, bodies,
query strings and user ids are not logged. Unexpected errors add an `"level":"error"` line with the
same `request_id` and the stack trace.
