# Hosted Xiaohongshu API contract

Use `POST https://social2api.com/api/run` with `Content-Type: application/json` to search public Xiaohongshu notes. This reference describes the HTTP request accepted by the hosted endpoint. The JavaScript and Python SDKs construct this request for you.

Source checked 2026-11-28. [Official OpenAPI 1.0.0](https://social2api.com/openapi.json) · [Hosted query reference](https://social2api.com/docs/api/run/) · [Xiaohongshu reference](https://social2api.com/docs/api/rednote-notes-search/)

| JSON field | Type | Required | Meaning |
| --- | --- | --- | --- |
| `task` | string | Yes | Set to `rednote` for Xiaohongshu note search. |
| `mode` | string | Yes | `demo` for synthetic data or `live` for the authenticated query. |
| `params` | object | Yes | Task-specific search parameters. |
| `params.query` | string | Yes | Search keyword, trimmed, 1–120 characters. |
| `maxRequests` | integer | Optional | Explicit upper bound on upstream attempts. Some SDK live entry points require the caller to supply an explicit budget. |

The HTTP demo accepts an anonymous request and uses zero upstream requests. Live use requires an authorized account or API key scoped to the task. SDK examples send the key in the `Authorization: Bearer <key>` header. Keep the key in your environment or secret manager.

```sh
curl -fsS https://social2api.com/api/run \
  -H 'Content-Type: application/json' \
  -d '{"task":"rednote","mode":"demo","params":{"query":"城市骑行","limit":2}}'
```

## HTTP 200 response

`columns` is an array of display column definitions. `rows` is an array of normalized note objects, including `id`, `title`, `author`, `publishedAt`, `likes`, `comments`, `snippet`, and `url` when present. Source URLs may be null in a demo or unavailable in the upstream result. `warnings` is an array of strings for notices or partial coverage. `requestCount` is an integer with the actual number of upstream attempts. It is 0 in demo mode.

Official catalog revision at verification `b1ae279952e07a26`.
