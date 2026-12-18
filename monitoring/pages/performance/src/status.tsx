// Shared helpers for the paintapp Health and Performance pages.
import type { ReactNode } from 'react';
import type { QueryResult } from '@grafana/pages';
import { LoadingIndicator } from '@grafana-design/components';

export type Level = 'ok' | 'warn' | 'bad' | 'idle' | 'loading';

/** Last value of the first numeric field, or undefined when there is none. */
export function lastValue(r: QueryResult): number | undefined {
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

export function worst(levels: Level[]): Level {
  for (const l of ['loading', 'bad', 'warn', 'ok'] as Level[]) if (levels.includes(l)) return l;
  return 'idle';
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

export function Verdict({ level, title, text, sources }: { level: Level; title: string; text: string; sources: string[] }) {
  return (
    <p className={`verdict ${level}`} data-page-sources={JSON.stringify(sources)}>
      {level === 'loading' ? <LoadingIndicator size="sm" /> : <span className="dot" aria-hidden />}
      <strong>{level === 'loading' ? 'Checking…' : title}</strong>
      {level !== 'loading' && <span className="verdict-text">{text}</span>}
    </p>
  );
}

export const fmtPct = (v: number | undefined, d = 0) => (v === undefined ? '–' : `${v.toFixed(d)}%`);
export const fmtMs = (v: number | undefined) =>
  v === undefined ? '–' : v >= 1000 ? `${(v / 1000).toFixed(1)} s` : `${Math.round(v)} ms`;
