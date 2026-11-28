import { buildWeeklyReport, weeklyReportColumns, weeklyReportTasks } from './weekly-report.mjs';
import { resultCsv } from './result-csv.mjs';

export const weeklyReportApi = '/api/workflows/chinese-social-weekly-report';
const DAY = 86_400_000;
const tasks = Object.keys(weeklyReportTasks);
const limits = { rednote: 3, douyin: 2, channels: 3 };
const stopCodes = new Set([401, 402, 403, 409, 429]);

export class WeeklyCollectionError extends Error {
  constructor(message, code = 'invalid_weekly_input', status = 400) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

function parseDate(value) {
  const date = typeof value === 'string' && /^\d{4}-\d\d-\d\d$/.test(value) ? new Date(value + 'T00:00:00Z') : new Date(NaN);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) throw new WeeklyCollectionError('请输入有效的 YYYY-MM-DD 日期。');
  return date.getTime();
}

const iso = (value) => new Date(value).toISOString().slice(0, 10);
function field(value, label, max) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max) throw new WeeklyCollectionError(`请填写有效的${label}。`);
  return value.trim();
}
function integer(value, name, low, high) {
  if (!Number.isInteger(value) || value < low || value > high) throw new WeeklyCollectionError(`${name}须为 ${low} 到 ${high} 的整数。`);
  return value;
}

export function planWeeklyCollection(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new WeeklyCollectionError('请提交周报 JSON 参数。');
  const mode = input.mode ?? 'demo';
  if (!['demo', 'live'].includes(mode)) throw new WeeklyCollectionError('请选择 demo 或 live。');
  const since = parseDate(input.since);
  const until = parseDate(input.until);
  const days = Math.round((until - since) / DAY) + 1;
  const chinaToday = iso(Date.now() + 8 * 60 * 60 * 1000);
  if (days < 1 || days > 31 || (mode === 'live' && input.until >= chinaToday)) {
    throw new WeeklyCollectionError('请使用 1 到 31 天的顺序日期。实时取数结束日须早于北京时间今天。');
  }
  const keyword = field(input.keyword, '小红书关键词', 120);
  const douyinKeywords = input.douyinKeywords ?? [keyword];
  if (!Array.isArray(douyinKeywords) || !douyinKeywords.length || douyinKeywords.length > 20) throw new WeeklyCollectionError('请提供 1 到 20 个抖音关键词。');
  const keywords = [...new Set(douyinKeywords.map((word) => field(word, '抖音关键词', 40)))];
  const account = field(input.channelsAccount, '视频号账号或官方分享链接', 400);
  const overrides = input.requestsByTask ?? {};
  if (typeof overrides !== 'object' || Array.isArray(overrides) || Object.keys(overrides).some((key) => !tasks.includes(key))) {
    throw new WeeklyCollectionError('每期请求预算只能指定 rednote、douyin 或 channels。');
  }
  const requestsByTask = { ...limits, ...overrides };
  for (const task of tasks) integer(requestsByTask[task], `${weeklyReportTasks[task]}每期请求数`, 1, 36);
  const maxRequests = mode === 'live' ? integer(input.maxRequests, '本次总请求预算', 1, 216) : 0;
  const totalReserved = mode === 'live' ? 2 * tasks.reduce((sum, task) => sum + requestsByTask[task], 0) : 0;
  if (totalReserved > maxRequests) throw new WeeklyCollectionError(`两期计划最多 ${totalReserved} 次上游尝试，超过总预算 ${maxRequests}。`, 'weekly_budget_exceeded');
  const periods = { previous: { since: iso(since - days * DAY), until: iso(since - DAY) }, current: { since: iso(since), until: iso(until) } };
  const scoped = {
    rednote: { query: keyword, limit: integer(input.rednoteLimit ?? 12, '笔记上限', 1, 100) },
    douyin: { keywords },
    channels: { account, limit: integer(input.channelsLimit ?? 2, '作品上限', 1, 20),
      commentsPerVideo: integer(input.commentsPerVideo ?? 0, '每条作品评论上限', 0, 50) },
  };
  const requests = Object.entries(periods).flatMap(([period, window]) => tasks.map((task) => ({
    period, request: { task, mode, params: { ...scoped[task], ...window }, ...(mode === 'live' ? { maxRequests: requestsByTask[task] } : {}) },
  })));
  return { schemaVersion: 1, mode, periods, maxRequests, totalReserved, requests };
}

export async function collectWeekly(plan, run) {
  const snapshots = { previous: { schemaVersion: 1, entries: {} }, current: { schemaVersion: 1, entries: {} } };
  const attempts = [];
  let stopped;
  for (const { period, request } of plan.requests) {
    const entry = { period, task: request.task, source: '/api/run', requested: request.params, budget: request.maxRequests ?? 0 };
    attempts.push(entry);
    if (stopped) {
      Object.assign(entry, { status: 'not_attempted', requestCount: 0, code: stopped });
      continue;
    }
    entry.observedAt = new Date().toISOString();
    let response, data;
    try {
      response = await run(request);
      data = await response.json();
    } catch {
      Object.assign(entry, { status: 'failed', requestCount: plan.mode === 'demo' ? 0 : null, code: 'network_or_invalid_response' });
      continue;
    }
    const count = Number.isSafeInteger(data?.requestCount) && data.requestCount >= 0 ? data.requestCount : null;
    Object.assign(entry, { httpStatus: response.status, requestCount: count, provider: data?.provider ?? null });
    if (!response.ok || count === null || count > (request.maxRequests ?? 0) || data?.task !== request.task || data?.mode !== plan.mode ||
        !Array.isArray(data?.rows) || !data.rows.every((row) => row && typeof row === 'object' && !Array.isArray(row)) || !Array.isArray(data?.columns) || !data.columns.length) {
      const code = typeof data?.code === 'string' && /^[a-z0-9_]{1,70}$/.test(data.code) ? data.code : `http_${response.status}`;
      Object.assign(entry, { status: 'failed', code });
      if ((stopCodes.has(response.status) && code !== 'run_budget_exhausted') || count > (request.maxRequests ?? 0)) stopped = code;
      continue;
    }
    snapshots[period].entries[request.task] = { request, result: data };
    const warnings = Array.isArray(data.warnings) ? data.warnings.filter((warning) => plan.mode !== 'demo' || warning !== '这些是合成样例，供查看字段格式和测试导出。') : [];
    Object.assign(entry, { status: warnings.length ? 'partial' : 'ok', rows: data.rows.length });
  }
  const report = buildWeeklyReport(snapshots.current, snapshots.previous, { allowPartial: true, mode: plan.mode });
  const requestCount = attempts.reduce((total, item) => total + (item.requestCount ?? 0), 0);
  return { schemaVersion: 1, status: attempts.every((item) => item.status === 'ok') ? 'complete' : 'partial',
    mode: plan.mode, maxRequests: plan.maxRequests, totalReserved: plan.totalReserved, periods: plan.periods,
    requestCount, unknownRequestCounts: attempts.filter((item) => item.requestCount === null).length,
    attempts, snapshots, report: { rows: report.rows, csv: resultCsv(weeklyReportColumns, report.rows) } };
}
