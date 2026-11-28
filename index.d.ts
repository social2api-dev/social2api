export type Task = 'rednote' | 'douyin' | 'channels';
export type Mode = 'demo' | 'live';
export interface Period { since: string; until: string }
export interface WeeklyInput extends Period {
  keyword: string;
  channelsAccount: string;
  douyinKeywords?: string[];
  mode?: Mode;
  maxRequests?: number;
  requestsByTask?: Partial<Record<Task, number>>;
  rednoteLimit?: number;
  channelsLimit?: number;
  commentsPerVideo?: number;
  planOnly?: boolean;
}
export interface TaskResult {
  task: Task;
  mode: Mode;
  requestCount: number;
  provider: string;
  rows: Record<string, unknown>[];
  columns: unknown[];
  warnings?: string[];
}
export interface WeeklyPlan {
  schemaVersion: 1;
  mode: Mode;
  periods: Record<'previous' | 'current', Period>;
  maxRequests: number;
  totalReserved: number;
  requests: { period: 'previous' | 'current'; request: { task: Task; mode: Mode; params: object; maxRequests?: number } }[];
}
export interface WeeklyResult {
  schemaVersion: 1;
  status: 'complete' | 'partial';
  mode: Mode;
  maxRequests: number;
  totalReserved: number;
  periods: WeeklyPlan['periods'];
  requestCount: number;
  unknownRequestCounts: number;
  attempts: { period: 'previous' | 'current'; task: Task; status: 'ok' | 'partial' | 'failed' | 'not_attempted'; requestCount: number | null; provider?: string | null; rows?: number; code?: string }[];
  snapshots: Record<'previous' | 'current', { schemaVersion: 1; entries: Partial<Record<Task, { request: object; result: TaskResult }>> }>;
  report: { rows: Record<string, unknown>[]; csv: string };
}
export class Social2APIError extends Error {
  readonly status: number;
  readonly code: string;
}
export class Social2API {
  constructor(options?: { apiKey?: string; timeoutMs?: number });
  catalog(): Promise<unknown>;
  prices(): Promise<unknown>;
  describe(capability: string): Promise<unknown>;
  run(task: Task, params: object, options?: { mode?: Mode; maxRequests?: number }): Promise<TaskResult>;
  weekly(input: WeeklyInput & { planOnly: true }): Promise<WeeklyPlan & { status: 'planned' }>;
  weekly(input: WeeklyInput & { planOnly?: false }): Promise<WeeklyResult>;
}
export function planWeeklyCollection(input: WeeklyInput): WeeklyPlan;
