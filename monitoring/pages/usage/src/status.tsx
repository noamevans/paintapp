// Shared helpers for the paintapp Health and Performance pages.
import type { ReactNode } from 'react';
import type { QueryResult } from '@grafana/pages';
import { LoadingIndicator } from '@grafana-design/components';

export type Level = 'ok' | 'warn' | 'bad' | 'idle' | 'loading';

/**
 * Last value of the first numeric field, or undefined when there is none. A
 * failed refresh counts as no data: Pages keeps the previous frames after an
 * error, and those must not be shown as current.
 */
export function lastValue(r: QueryResult): number | undefined {
  if (r.state === 'error') return undefined;
  for (const frame of r.frames) {
    const field = frame.fields.find((f) => f.type === 'number');
    if (!field) continue;
    for (let i = field.values.length - 1; i >= 0; i--) {
      const v = field.values[i];
      if (typeof v === 'number' && !Number.isNaN(v)) return v;
    }
  }
  return undefined;
}

export function isSettled(...results: QueryResult[]) {
  return results.every((r) => r.state === 'done' || r.state === 'error' || (r.state === 'streaming' && r.frames.length > 0));
}

export type Overall = Level | 'partial';

/**
 * The page's overall state. Confirmed problems and warnings win, even while
 * other queries are still loading. "ok" needs every
 * area to have data: when some areas are good and others have none, the result
 * is "partial" and `missing` names the areas without data.
 */
export function summarize(rows: { topic: string; level: Level }[]): { level: Overall; missing: string[] } {
  const levels = rows.map((r) => r.level);
  const missing = rows.filter((r) => r.level === 'idle').map((r) => r.topic.toLowerCase());
  for (const l of ['bad', 'warn', 'loading'] as Level[]) if (levels.includes(l)) return { level: l, missing };
  if (missing.length === rows.length) return { level: 'idle', missing };
  return { level: missing.length ? 'partial' : 'ok', missing };
}

export function listOf(items: string[]) {
  return items.length <= 1 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

const LEVEL_LABEL: Record<Level, string> = { ok: 'Good', warn: 'Needs attention', bad: 'Problem', idle: 'No data', loading: 'Checking' };

export function Indicator({ level }: { level: Level }) {
  if (level === 'loading') return <span className="indicator"><LoadingIndicator size="sm" /></span>;
  return (
    <span className={`indicator ${level}`} role="img" aria-label={LEVEL_LABEL[level]}>
      <span className="dot" />
      <span className="indicator-label">{LEVEL_LABEL[level]}</span>
    </span>
  );
}

export interface StatusRowProps {
  topic: string;
  level: Level;
  headline: string;
  detail?: ReactNode;
  sources: string[];
}

export function StatusRow({ topic, level, headline, detail, sources }: StatusRowProps) {
  return (
    <li className="status-row" data-page-sources={JSON.stringify(sources)}>
      <span className="topic">{topic}</span>
      <Indicator level={level} />
      <span className="headline">{level === 'loading' ? 'Checking…' : headline}</span>
      <span className="detail">{level === 'loading' ? '' : detail}</span>
    </li>
  );
}

export function Verdict({ level, title, text, sources }: { level: Overall; title: string; text: string; sources: string[] }) {
  return (
    <p className={`verdict ${level === 'partial' ? 'idle' : level}`} data-page-sources={JSON.stringify(sources)}>
      {level === 'loading' ? <LoadingIndicator size="sm" /> : <span className="dot" aria-hidden />}
      <strong>{level === 'loading' ? 'Checking…' : title}</strong>
      {level !== 'loading' && <span className="verdict-text">{text}</span>}
    </p>
  );
}

export const fmtPct = (v: number | undefined, d = 0) => (v === undefined ? '–' : `${v.toFixed(d)}%`);
export const fmtMs = (v: number | undefined) =>
  v === undefined ? '–' : v >= 1000 ? `${(v / 1000).toFixed(1)} s` : `${Math.round(v)} ms`;
