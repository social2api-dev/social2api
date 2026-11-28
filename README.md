# Social2API SDK and Chinese social monitoring CLI

Search REDnote notes, read Douyin keyword index trends, and collect public WeChat Channels videos through Social2API. The weekly CLI runs two equal, adjacent periods and preserves source responses, coverage, warnings, and the upstream request ledger.

## Install

Node.js 22.13 or later

```sh
npm install https://github.com/social2api-dev/social2api/releases/download/v0.1.1/social2api-dev-sdk-0.1.1.tgz
```

Python 3.10 or later

```sh
python -m pip install https://github.com/social2api-dev/social2api/releases/download/v0.1.0/social2api_sdk-0.1.0-py3-none-any.whl
```

## First report

```sh
npx social2api-weekly --keyword 城市骑行 --channels-account 城市骑行 \
  --since 2026-11-21 --until 2026-11-27 --out cycling-demo
```

The default demo uses synthetic data and zero upstream attempts. The command writes a Markdown summary, CSV, two snapshots, and an attempt ledger. Exit code 2 means partial coverage and the output directory still contains the evidence. Use a new directory for each run.

For live data, set `SOCIAL2API_API_KEY` to a console key scoped to all three hosted tasks and add `--mode live --max-requests 16`. The default reservations per period are 3 for REDnote, 2 for Douyin, and 3 for Channels. Use `--plan` to inspect both periods and reserved attempts with zero network requests, or set `--rednote-requests`, `--douyin-requests`, and `--channels-requests` explicitly. Wallet, key, and account limits also apply. Keep private snapshots outside public source control.

## SDK examples

```js
import { Social2API } from '@social2api-dev/sdk';
const api = new Social2API();
const { rows, requestCount } = await api.run('rednote', { query: '城市骑行', limit: 2 });
console.log(rows.length, requestCount);
```

```python
from social2api import Social2API

api = Social2API()
demo = api.run("rednote", {"query": "城市骑行", "limit": 2})
print(len(demo["rows"]), demo["requestCount"])
```

[Documentation](https://social2api.com/docs/) · [Live prices and billing status](https://social2api.com/prices.json) · [Weekly report](https://social2api.com/tools/chinese-social-weekly-report/) · [Local MCP](https://github.com/social2api-dev/social2api-mcp)
