import { createHash, randomBytes } from "node:crypto";
import { resolve } from "node:path";
import { DATA, readJson, writeJson } from "./files";

/** Page visits for the editor's "who reads Atlas" question. Each page view is
 * counted, and a visitor is one browser per page per UTC day: a salted hash of
 * the network address and user agent, with a fresh salt every day, so no
 * address, agent string or cross-day identity is ever stored. */
export const VISIT_PAGES = new Set([
  "landing",
  "activity",
  "changes",
  "governance",
  "spaces",
  "season-1",
  "season-2",
  "geo-contributors",
  "debates",
  "map",
  "curator",
  "proposals",
  "reports",
]);
export const VISIT_RETENTION_DAYS = 90;
const MAX_VISITORS_PER_PAGE_DAY = 20000;
type DayRecord = {
  salt: string;
  pages: Record<string, { views: number; visitors: string[] }>;
};
export type VisitStore = { version: 1; days: Record<string, DayRecord> };
export const emptyVisitStore = (): VisitStore => ({ version: 1, days: {} });
export const utcDay = (at = Date.now()) =>
  new Date(at).toISOString().slice(0, 10);

export function isVisitPage(page: unknown): page is string {
  return typeof page === "string" && VISIT_PAGES.has(page);
}
export function visitorKey(salt: string, address: string, agent: string) {
  return createHash("sha256")
    .update(`${salt}\n${address}\n${agent}`)
    .digest("base64url")
    .slice(0, 22);
}
export function recordVisit(
  store: VisitStore,
  visit: { page: string; address: string; agent: string; at?: number },
) {
  if (!isVisitPage(visit.page)) return false;
  const day = utcDay(visit.at);
  const record = (store.days[day] ??= {
    salt: randomBytes(16).toString("hex"),
    pages: {},
  });
  const page = (record.pages[visit.page] ??= { views: 0, visitors: [] });
  page.views += 1;
  const key = visitorKey(record.salt, visit.address, visit.agent);
  if (
    !page.visitors.includes(key) &&
    page.visitors.length < MAX_VISITORS_PER_PAGE_DAY
  )
    page.visitors.push(key);
  pruneVisits(store, visit.at);
  return true;
}
export function pruneVisits(store: VisitStore, at = Date.now()) {
  const oldest = utcDay(at - VISIT_RETENTION_DAYS * 86400000);
  for (const day of Object.keys(store.days))
    if (day < oldest || !/^\d{4}-\d{2}-\d{2}$/.test(day)) delete store.days[day];
}
export type VisitReport = {
  days: number;
  from: string;
  to: string;
  pages: { page: string; views: number; visitors: number }[];
  daily: { day: string; views: number; visitors: number }[];
  totals: { views: number; visitors: number };
};
/** Visitors are summed per page per day: the daily salt makes cross-day
 * matching impossible by design, so "visitors" means visitor-days. */
export function visitReport(
  store: VisitStore,
  days: number,
  at = Date.now(),
): VisitReport {
  const span = Math.min(VISIT_RETENTION_DAYS, Math.max(1, Math.floor(days)));
  const from = utcDay(at - (span - 1) * 86400000),
    to = utcDay(at);
  const pages = new Map<string, { views: number; visitors: number }>();
  const daily: VisitReport["daily"] = [];
  for (let i = span - 1; i >= 0; i--) {
    const day = utcDay(at - i * 86400000);
    const record = store.days[day];
    let views = 0;
    const seen = new Set<string>();
    for (const [name, page] of Object.entries(record?.pages ?? {})) {
      views += page.views;
      for (const key of page.visitors) seen.add(key);
      const row = pages.get(name) ?? { views: 0, visitors: 0 };
      row.views += page.views;
      row.visitors += page.visitors.length;
      pages.set(name, row);
    }
    daily.push({ day, views, visitors: seen.size });
  }
  return {
    days: span,
    from,
    to,
    pages: [...pages]
      .map(([page, row]) => ({ page, ...row }))
      .sort((a, b) => b.views - a.views || a.page.localeCompare(b.page)),
    daily,
    totals: {
      views: daily.reduce((n, d) => n + d.views, 0),
      visitors: daily.reduce((n, d) => n + d.visitors, 0),
    },
  };
}

/** File-backed log: reads once, records in memory, writes at most every few
 * seconds and on shutdown. A lost flush costs a few seconds of counts, never
 * a request. */
export class VisitLog {
  private store: VisitStore | null = null;
  private dirty = false;
  private timer: NodeJS.Timeout | null = null;
  private loading: Promise<VisitStore> | null = null;
  constructor(
    private readonly path = resolve(DATA, "visits.json"),
    private readonly flushAfterMs = 5000,
  ) {}
  private load() {
    if (this.store) return Promise.resolve(this.store);
    this.loading ??= readJson<VisitStore | null>(this.path, null)
      .then((s) => (s?.version === 1 && s.days ? s : emptyVisitStore()))
      .catch(() => emptyVisitStore())
      .then((s) => (this.store = s));
    return this.loading;
  }
  async record(visit: { page: string; address: string; agent: string }) {
    const store = await this.load();
    if (!recordVisit(store, visit)) return false;
    this.dirty = true;
    this.timer ??= setTimeout(() => {
      this.timer = null;
      void this.flush();
    }, this.flushAfterMs);
    this.timer.unref?.();
    return true;
  }
  async report(days: number) {
    return visitReport(await this.load(), days);
  }
  async flush() {
    if (!this.store || !this.dirty) return;
    this.dirty = false;
    try {
      await writeJson(this.path, this.store);
    } catch {
      this.dirty = true;
    }
  }
}
