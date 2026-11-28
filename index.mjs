import { collectWeekly, planWeeklyCollection } from './weekly-collection.mjs';

const origin = 'https://social2api.com';
const tasks = ['rednote', 'douyin', 'channels'];

export class Social2APIError extends Error {
  constructor(status, code) {
    super(`Social2API returned ${status} (${code})`);
    this.status = status;
    this.code = code;
  }
}

const numericBudget = (value) => Number.isSafeInteger(value) && value >= 1 && value <= 36;

export class Social2API {
  constructor({ apiKey = process.env.SOCIAL2API_API_KEY, timeoutMs = 120_000 } = {}) {
    this.apiKey = apiKey;
    this.timeoutMs = timeoutMs;
  }

  #request(path, payload, live = false) {
    if (live && !this.apiKey) throw new TypeError('Set SOCIAL2API_API_KEY before making live requests');
    const headers = { Accept: 'application/json' };
    if (payload) headers['Content-Type'] = 'application/json';
    if (live) headers.Authorization = `Bearer ${this.apiKey}`;
    return fetch(origin + path, {
      headers,
      method: payload ? 'POST' : 'GET',
      body: payload ? JSON.stringify(payload) : undefined,
      redirect: 'error',
      signal: AbortSignal.timeout(this.timeoutMs),
    });
  }

  async #json(response) {
    const result = await response.json();
    if (!response.ok) throw new Social2APIError(response.status, result.code ?? 'request_failed');
    return result;
  }

  async catalog() { return this.#json(await this.#request('/v1/catalog')); }
  async prices() { return this.#json(await this.#request('/prices.json')); }

  async describe(capability) {
    if (typeof capability !== 'string' || !/^[a-z0-9_.-]{1,140}$/.test(capability)) throw new TypeError('Invalid capability identifier');
    return this.#json(await this.#request('/v1/catalog/capabilities/' + capability));
  }

  async run(task, params, { mode = 'demo', maxRequests } = {}) {
    if (!tasks.includes(task) || !['demo', 'live'].includes(mode)) throw new TypeError('Invalid task or mode');
    if (mode === 'live' && !numericBudget(maxRequests)) throw new TypeError('Live runs require a request cap between 1 and 36');
    const body = { task, params, mode, ...(mode === 'live' ? { maxRequests } : {}) };
    return this.#json(await this.#request('/api/run', body, mode === 'live'));
  }

  async weekly(input) {
    const plan = planWeeklyCollection(input);
    if (input.planOnly === true) return { status: 'planned', ...plan };
    if (plan.mode === 'live' && !this.apiKey) throw new TypeError('Set SOCIAL2API_API_KEY before making live requests');
    return collectWeekly(plan, (payload) => this.#request('/api/run', payload, plan.mode === 'live'));
  }
}

export { planWeeklyCollection };
