export const weeklyReportPath = "/tools/chinese-social-weekly-report/";
export const weeklyReportTasks = {
  rednote: "小红书",
  douyin: "抖音",
  channels: "微信视频号",
};
const day = 86_400_000;

export const weeklyReportColumns = [
  { key: "platform", label: "平台" },
  { key: "window", label: "请求日期" },
  { key: "observed", label: "本期结果" },
  { key: "comparison", label: "和上期对照" },
  { key: "provider", label: "原取数来源" },
  { key: "attempts", label: "上游尝试次数" },
  { key: "warnings", label: "覆盖提醒" },
];

function calendarDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d\d-\d\d$/.test(value)) return NaN;
  const millis = Date.parse(value + "T00:00:00Z");
  return Number.isFinite(millis) && new Date(millis).toISOString().startsWith(value) ? millis : NaN;
}

function period(request) {
  const { since, until } = request?.params ?? {};
  const start = calendarDate(since);
  const end = calendarDate(until);
  const days = (end - start) / day + 1;
  return days >= 1 && days <= 366 ? { since, until, start, end, days } : null;
}

const nonnegative = (value) => typeof value === "number" && Number.isFinite(value) && value >= 0;

function validateEntry(task, entry) {
  const result = entry?.result ?? entry;
  const request = entry?.result ? entry.request : null;
  const label = weeklyReportTasks[task];
  if (!result || result.task !== task || !["demo", "live"].includes(result.mode) ||
      !Array.isArray(result.rows) || !result.rows.every((row) => row && typeof row === "object" && !Array.isArray(row)) ||
      !Array.isArray(result.columns) || !result.columns.length ||
      !Number.isSafeInteger(result.requestCount) || result.requestCount < 0 ||
      (result.mode === "demo" && result.requestCount !== 0)) {
    throw new Error(label + "需要成功返回的取数结果 JSON。");
  }
  if (request && (request.task !== task || request.mode !== result.mode || !request.params ||
      typeof request.params !== "object" || Array.isArray(request.params))) {
    throw new Error(label + "的请求与结果不一致。");
  }
  return { request, result };
}

function readSnapshot(value, allowPartial = false) {
  if (value?.schemaVersion !== 1) throw new Error("请选择由本工具下载的本期材料 JSON。");
  const entries = Object.fromEntries(Object.keys(weeklyReportTasks).filter((task) => !allowPartial || value.entries?.[task]).map((task) => [task, validateEntry(task, value.entries?.[task])]));
  const modes = new Set(Object.values(entries).map(({ result }) => result.mode));
  if (modes.size > 1 || (!allowPartial && modes.size !== 1)) throw new Error("三份结果需要使用同一种模式。请分别汇总合成样例与实时数据。");
  return { schemaVersion: 1, entries, mode: modes.values().next().value };
}

function comparisonKey(task, params = {}) {
  if (task === "rednote" && params.query) return [params.query, params.limit ?? 25];
  if (task === "channels" && params.account) return [params.account, params.limit ?? 10, params.commentsPerVideo ?? 10];
  if (task === "douyin" && Array.isArray(params.keywords) && params.keywords.length) {
    return [...new Set(params.keywords)].sort();
  }
  return null;
}

function isComparable(task, current, previous) {
  const a = period(current.request);
  const b = period(previous?.request);
  const key = comparisonKey(task, current.request?.params);
  const budgetMatches = current.result.mode === "demo" ||
    (current.request?.maxRequests ?? 36) === (previous?.request?.maxRequests ?? 36);
  return a && b && a.days === b.days && b.end < a.start && key &&
    budgetMatches && JSON.stringify(key) === JSON.stringify(comparisonKey(task, previous.request?.params));
}

function sharedProvider(current, previous) {
  const provider = current.result.provider;
  return current.result.mode === "demo" ||
    (typeof provider === "string" && !!provider.trim() && provider === previous?.result.provider);
}

const ids = (rows, field) => new Set(rows.map((row) => row[field]).filter((id) => typeof id === "string" && id));
const newlySeen = (current, previous) => [...current].filter((id) => !previous.has(id)).length;
const links = (rows) => rows.filter(({ url }) => typeof url === "string" && /^https?:\/\//i.test(url)).length;

function rednoteSummary(current, previous) {
  const rows = current.result.rows;
  const known = ids(rows, "id");
  const unkeyed = rows.filter(({ id }) => typeof id !== "string" || !id).length;
  return {
    observed: `${rows.length} 行，${known.size} 个去重笔记 ID，${links(rows)} 行有原帖链接`,
    comparison: previous ? `本期新观察到 ${newlySeen(known, ids(previous.result.rows, "id"))} 个笔记 ID` : "未对照",
    notes: unkeyed ? [`${unkeyed} 行缺笔记 ID，未计入去重和跨期对照。`] : [],
  };
}

function douyinCoverage(entry) {
  const window = period(entry.request);
  const requested = comparisonKey("douyin", entry.request?.params);
  const rows = entry.result.rows;
  const words = requested ?? [...new Set(rows.map(({ keyword }) => keyword).filter((word) => typeof word === "string" && word))];
  return words.map((keyword) => {
    const byDay = new Map();
    for (const row of rows) {
      const date = calendarDate(row.date);
      if (row.keyword !== keyword || !Number.isFinite(date) || (window && (date < window.start || date > window.end))) continue;
      if (!byDay.has(row.date)) byDay.set(row.date, new Set());
      if (nonnegative(row.searchIndex)) byDay.get(row.date).add(row.searchIndex);
    }
    const valid = [...byDay.values()].filter((values) => values.size === 1).map((values) => values.values().next().value);
    const expected = window?.days ?? null;
    return { keyword, validDays: valid.length, expectedDays: expected,
      missingDays: expected === null ? null : expected - valid.length,
      average: valid.length ? valid.reduce((sum, value) => sum + value, 0) / valid.length : null };
  });
}

function douyinSummary(current, previous) {
  const details = douyinCoverage(current);
  const old = new Map(previous ? douyinCoverage(previous).map((item) => [item.keyword, item]) : []);
  const deltas = details.flatMap((item) => {
    const before = old.get(item.keyword);
    if (!before || item.missingDays !== 0 || before.missingDays !== 0) return [];
    return [`${item.keyword}：日均搜索指数 ${before.average.toFixed(1)} → ${item.average.toFixed(1)}`];
  });
  return {
    observed: details.length ? details.map(({ keyword, validDays, expectedDays }) =>
      `${keyword} ${validDays}/${expectedDays ?? "未知"} 个日值`).join("；") : "没有可统计的关键词日值",
    comparison: deltas.join("；") || "未对照",
    notes: previous && deltas.length !== details.length ? ["仅比较两期均有完整日值的关键词。"] : [],
  };
}

function channelsSummary(current, previous) {
  const rows = current.result.rows;
  const known = ids(rows, "videoId");
  const comments = rows.filter(({ commentText }) => typeof commentText === "string" && commentText.trim());
  const sourceCounts = new Map();
  for (const { videoId, commentCount } of rows) {
    if (!known.has(videoId) || !Number.isSafeInteger(commentCount) || commentCount < 0) continue;
    if (!sourceCounts.has(videoId)) sourceCounts.set(videoId, new Set());
    sourceCounts.get(videoId).add(commentCount);
  }
  const reported = [...sourceCounts.values()].filter((counts) => counts.size === 1).map((counts) => counts.values().next().value);
  return {
    observed: `${known.size} 个作品 ID，${comments.length} 行有评论正文；${reported.length}/${known.size} 个作品的来源评论总数可汇总` +
      (reported.length ? `，合计 ${reported.reduce((sum, count) => sum + count, 0)} 条` : ""),
    comparison: previous ? `本期新观察到 ${newlySeen(known, ids(previous.result.rows, "videoId"))} 个作品 ID` : "未对照",
    notes: ["日期用于筛作品。评论明细行数与来源报告的评论总数分别统计。"],
  };
}

const summaries = { rednote: rednoteSummary, douyin: douyinSummary, channels: channelsSummary };

export function buildWeeklyReport(snapshot, previousSnapshot, { allowPartial = false, mode } = {}) {
  const current = readSnapshot(snapshot, allowPartial);
  const previous = previousSnapshot ? readSnapshot(previousSnapshot, allowPartial) : null;
  if (previous?.mode && current.mode && current.mode !== previous.mode) throw new Error("两期需要使用同一种模式。");
  const rows = Object.keys(weeklyReportTasks).map((task) => {
    const entry = current.entries[task];
    if (!entry) return { platform: weeklyReportTasks[task], window: "未取得数据", observed: "本期未返回可用材料",
      comparison: "未对照", provider: "", attempts: "", warnings: "见逐请求记录。" };
    const old = previous?.entries[task];
    const comparableInputs = isComparable(task, entry, old);
    const comparableProvider = old && sharedProvider(entry, old);
    const window = period(entry.request);
    const warningStrings = (result) => Array.isArray(result?.warnings) ? result.warnings.filter((warning) => typeof warning === "string" && warning.trim()) : [];
    const warnings = warningStrings(entry.result);
    const oldWarnings = allowPartial && entry.result.mode === "live" ? warningStrings(old?.result) : [];
    const incomplete = allowPartial && entry.result.mode === "live" && (warnings.length > 0 || oldWarnings.length > 0);
    const summary = summaries[task](entry, comparableInputs && comparableProvider && !incomplete ? old : null);
    return {
      platform: weeklyReportTasks[task],
      window: window ? `${window.since} 至 ${window.until}` : "材料未记录请求日期",
      observed: summary.observed,
      comparison: summary.comparison,
      provider: typeof entry.result.provider === "string" && entry.result.provider.trim() || "材料未标明",
      attempts: entry.result.requestCount,
      warnings: [...warnings, ...oldWarnings.map((warning) => "上期：" + warning), ...summary.notes,
        ...(old && incomplete ? ["一项或两项取数带有覆盖提醒，已跳过该平台的自动差分。"] : []),
        ...(old && !comparableInputs ? ["对照需要相同筛选、内容上限和实时请求预算，以及不重叠的等长日期窗口。"] : []),
        ...(old && !comparableProvider ? ["两期取数来源不同，或材料未标明来源。"] : []),
      ].join("；"),
    };
  });
  return { snapshot: { schemaVersion: 1, entries: current.entries }, mode: current.mode ?? mode, rows,
    attempts: rows.reduce((total, row) => total + (row.attempts || 0), 0) };
}
