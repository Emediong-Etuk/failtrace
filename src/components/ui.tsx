import Link from 'next/link';
import type { ReactNode } from 'react';
type Tone = 'ok' | 'bad' | 'warn' | 'info' | 'dim';
const TONE: Record<Tone, string> = { ok: 'text-ok border-ok/30 bg-ok/10', bad: 'text-bad border-bad/30 bg-bad/10', warn: 'text-warn border-warn/30 bg-warn/10', info: 'text-info border-info/30 bg-info/10', dim: 'text-dim border-line bg-raised' };
export const Badge = ({ tone = 'dim', children, live }: { tone?: Tone; children: ReactNode; live?: boolean }) => <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border px-2 py-0.5 text-xs font-medium ${TONE[tone]}`}>{live && <span className="live-dot size-1.5 rounded-full bg-current" />}{children}</span>;
const S: Record<string, [Tone, string]> = {
  queued: ['warn', 'Queued'], running: ['warn', 'Investigating'], completed: ['ok', 'Completed'], failed: ['bad', 'Failed'],
  reproduced: ['ok', 'Reproduced'], 'not-reproduced': ['warn', 'Not reproduced'], 'different-failure': ['warn', 'Different failure'], 'not-attempted': ['dim', 'Not attempted'],
  validated: ['ok', 'Fix passed tests'], 'failed-validation': ['bad', 'Fix failed tests'], untested: ['warn', 'Fix untested'], none: ['dim', 'No fix proposed'],
  proposed: ['warn', 'Awaiting review'], creating: ['warn', 'Opening PR'], approved: ['info', 'Draft PR opened'], rejected: ['dim', 'Rejected'], verified: ['ok', 'Verified'], unverified: ['dim', 'Unverified'],
};
export const Status = ({ s }: { s: string }) => <Badge tone={S[s]?.[0]} live={s === 'running' || s === 'queued'}>{S[s]?.[1] ?? s}</Badge>;
export const Head = ({ title, children, actions }: { title: string; children?: ReactNode; actions?: ReactNode }) => <header className="mb-8 flex flex-wrap items-end justify-between gap-4"><div className="min-w-0"><h1 className="break-words text-2xl font-semibold">{title}</h1>{children && <div className="mt-1.5 max-w-2xl text-sm text-dim">{children}</div>}</div>{actions}</header>;
export const Empty = ({ title, children, href, cta }: { title: string; children: ReactNode; href?: string; cta?: string }) => <div className="panel px-6 py-12 text-center"><p className="font-medium">{title}</p><p className="mx-auto mt-1 max-w-md text-sm text-dim">{children}</p>{href && <Link href={href} className="btn btn-main mt-5">{cta}</Link>}</div>;
export const Code = ({ children, max = 'max-h-96', label }: { children: string; max?: string; label?: string }) => <pre tabIndex={0} aria-label={label} className={`${max} overflow-auto rounded-lg border border-line bg-bg p-4 font-mono text-[13px] leading-relaxed text-dim`}>{children}</pre>;
export const Diff = ({ diff }: { diff: string }) => <pre tabIndex={0} aria-label="Proposed code change" className="max-h-[32rem] overflow-auto rounded-lg border border-line bg-bg py-3 font-mono text-[13px] leading-relaxed"><code className="block w-max min-w-full">{diff.split('\n').map((l, i) => <span key={i} className={`block px-4 ${/^(\+\+\+|---)/.test(l) ? 'text-faint' : l.startsWith('+') ? 'bg-ok/10 text-ok' : l.startsWith('-') ? 'bg-bad/10 text-bad' : l.startsWith('@@') ? 'text-info' : 'text-dim'}`}>{l || ' '}</span>)}</code></pre>;
export const when = (d: Date | string) => new Date(d).toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
export const secs = (ms: number) => (ms < 1000 ? `${Math.round(ms)}ms` : ms < 120_000 ? `${(ms / 1000).toFixed(1)}s` : `${(ms / 60_000).toFixed(1)}min`);
export const Logo = () => <Link href="/" className="flex items-center gap-2.5 font-semibold tracking-tight"><svg viewBox="0 0 32 32" className="size-7" aria-hidden><path d="M7 11h6l4 10h8" fill="none" stroke="var(--color-ok)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" /><circle cx="7" cy="11" r="3.2" fill="var(--color-bad)" /></svg>FailTrace</Link>;
