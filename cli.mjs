#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Social2API } from './index.mjs';

const strings = ['keyword', 'channels-account', 'since', 'until', 'mode', 'max-requests', 'rednote-requests', 'douyin-requests', 'channels-requests', 'out'];
const options = Object.fromEntries(strings.map((name) => [name, { type: 'string' }]));
Object.assign(options, { plan: { type: 'boolean' }, help: { type: 'boolean', short: 'h' } });

async function main() {
  const { values } = parseArgs({ options });
  if (values.help) {
    console.log('social2api-weekly --keyword WORD --channels-account ACCOUNT --since YYYY-MM-DD --until YYYY-MM-DD [--mode demo|live] [--max-requests N] [--plan] [--out NEW_DIRECTORY]');
    return;
  }

  const requestsByTask = Object.fromEntries(['rednote', 'douyin', 'channels']
    .filter((task) => values[task + '-requests'] !== undefined)
    .map((task) => [task, Number(values[task + '-requests'])]));
  const mode = values.mode ?? 'demo';
  const out = values.out ?? 'social2api-weekly';
  const input = {
    keyword: values.keyword, channelsAccount: values['channels-account'], since: values.since, until: values.until,
    mode, requestsByTask, maxRequests: Number(values['max-requests']), planOnly: Boolean(values.plan),
  };
  if (values.plan) {
    console.log(JSON.stringify(await new Social2API().weekly(input), null, 2));
    return;
  }

  const client = new Social2API();
  await client.weekly({ ...input, planOnly: true });
  if (mode === 'live' && !client.apiKey) throw new TypeError('Set SOCIAL2API_API_KEY before making live requests');
  await mkdir(out, { mode: 0o700 });
  const result = await client.weekly(input);
  const { snapshots, report, ...ledger } = result;
  const filename = (name) => join(out, name);
  const write = (name, content) => writeFile(filename(name), content, { mode: 0o600, flag: 'wx' });
  const format = (data) => JSON.stringify(data, null, 2) + '\n';
  const reportLines = ['# Social2API 中文社媒周报', '', `模式 ${result.mode} · 状态 ${result.status}`, '',
    `上游请求已确认 ${result.requestCount} 次 · 未知次数的子任务 ${result.unknownRequestCounts}`, '',
    '| 期间 | 任务 | 状态 | 返回行 | 已确认上游请求 |', '| --- | --- | --- | ---: | ---: |',
    ...result.attempts.map((row) => `| ${row.period} | ${row.task} | ${row.status} | ${row.rows ?? '—'} | ${row.requestCount ?? '未知'} |`), '',
    '差分见 report.csv。快照及任务记录保存在同一目录。', ''];
  await Promise.all([
    write('requests.json', format(ledger)), write('previous.json', format(snapshots.previous)),
    write('current.json', format(snapshots.current)), write('report.csv', report.csv), write('report.md', reportLines.join('\n')),
  ]);
  console.log(JSON.stringify({ status: result.status, mode: result.mode, requestCount: result.requestCount, out }));
  if (result.status === 'partial') process.exitCode = 2;
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
