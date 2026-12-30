'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AnimatePresence, motion, MotionConfig } from 'framer-motion';
import { Check, CircleAlert, Loader2, TriangleAlert } from 'lucide-react';

export async function send(method: string, url: string, body?: unknown): Promise<any> {
  let r: Response; try { r = await fetch(url, { method, headers: body ? { 'content-type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined }); } catch { throw new Error('Could not reach FailTrace. Check your connection and try again.'); }
  const j = await r.json().catch(() => ({})); if (r.status === 401) { location.href = '/login'; } if (!r.ok) throw new Error(j.error ?? 'Something went wrong. Please try again.'); return j;
}
export function Action({ method = 'POST', url, body, children, className = 'btn', done, to, confirm }: { method?: string; url: string; body?: unknown; children: ReactNode; className?: string; done?: string; to?: string; confirm?: string }) {
  const router = useRouter(); const [s, set] = useState<{ busy?: boolean; err?: string; ok?: string; ask?: boolean }>({});
  const go = async () => { if (confirm && !s.ask) return set({ ask: true }); set({ busy: true }); try { const j = await send(method, url, body); set({ ok: j.detail ?? done }); if (to) router.push(to.replace(':id', j.id ?? '')); router.refresh(); } catch (e) { set({ err: (e as Error).message }); } };
  return <span className="inline-flex flex-col items-start gap-1.5">{s.ask && <span className="max-w-xs text-xs text-dim">{confirm}</span>}<span className="flex gap-2"><button type="button" className={className} disabled={s.busy} onClick={go}>{s.busy && <Loader2 className="size-4 animate-spin" aria-hidden />}{s.ask ? 'Confirm' : children}</button>{s.ask && <button type="button" className="btn" onClick={() => set({})}>Cancel</button>}</span><span role="status" className={`text-xs ${s.err ? 'text-bad' : 'text-dim'}`}>{s.err ?? s.ok}</span></span>;
}
export function InvestigateUrl() {
  const router = useRouter(); const [v, setV] = useState(''); const [busy, setB] = useState(false); const [err, setE] = useState('');
  return <form data-tour="investigate" onSubmit={async (e) => { e.preventDefault(); setB(true); setE(''); try { router.push(`/investigations/${(await send('POST', '/api/investigations', { url: v })).id}`); } catch (x) { setE((x as Error).message); setB(false); } }}>
    <label htmlFor="run-url" className="mb-2 block text-sm font-medium">Investigate a failed run</label><div className="flex flex-col gap-2 sm:flex-row"><input id="run-url" className="field font-mono" required value={v} onChange={(e) => setV(e.target.value)} placeholder="https://github.com/owner/repo/actions/runs/123" /><button className="btn btn-main shrink-0" disabled={busy}>{busy && <Loader2 className="size-4 animate-spin" aria-hidden />}Investigate</button></div>{err && <p role="alert" className="mt-2 text-sm text-bad">{err}</p>}</form>;
}
export function FailedRuns({ repoId }: { repoId: string }) {
  const [runs, set] = useState<any[] | null>(null); const [err, setE] = useState(''); const [n, retry] = useState(0);
  useEffect(() => { setE(''); send('GET', `/api/repos/${repoId}/runs`).then((r) => set(r.runs), (e) => setE(e.message)); }, [repoId, n]);
  if (err) return <p role="alert" className="text-sm text-bad">{err} <button className="underline" onClick={() => retry(n + 1)}>Try again</button></p>;
  if (!runs) return <p className="flex items-center gap-2 text-sm text-dim"><Loader2 className="size-4 animate-spin" aria-hidden />Asking GitHub for failed runs</p>;
  if (!runs.length) return <p className="text-sm text-dim">GitHub reports no failed runs. FailTrace will start on its own when one fails.</p>;
  return <ul className="divide-y divide-line">{runs.map((r) => <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 py-3"><div className="min-w-0"><p className="truncate text-sm">{r.title}</p><p className="mt-0.5 font-mono text-xs text-faint">{r.name} · {r.branch} · {r.sha}</p></div><Action url="/api/investigations" body={{ repositoryId: repoId, runId: r.id }} to="/investigations/:id">Investigate</Action></li>)}</ul>;
}
export function IndexProgress({ id, status, progress }: { id: string; status: string; progress: number }) {
  const router = useRouter(); const [p, set] = useState(progress);
  useEffect(() => { if (status !== 'running') return; const t = setInterval(async () => { try { const r = await send('GET', `/api/repos/${id}`); set(r.progress); if (r.status !== 'running') { clearInterval(t); router.refresh(); } } catch { /* next tick */ } }, 2500); return () => clearInterval(t); }, [id, status, router]);
  if (status !== 'running') return null;
  return <div><div className="mb-1.5 flex justify-between text-xs text-dim"><span>Indexing into Pinecone</span><span className="tabular-nums">{p}%</span></div><div role="progressbar" aria-label="Indexing progress" aria-valuenow={p} aria-valuemin={0} aria-valuemax={100} className="h-1.5 overflow-hidden rounded-full bg-raised"><motion.div className="h-full bg-warn" animate={{ width: `${p}%` }} /></div></div>;
}

export type Step = { seq: number; at: string; stage: string; level: string; action: string; message: string };
const ICON = { success: <Check className="size-3.5 text-ok" aria-label="done" />, error: <CircleAlert className="size-3.5 text-bad" aria-label="error" />, warn: <TriangleAlert className="size-3.5 text-warn" aria-label="warning" />, info: <span className="size-1.5 rounded-full bg-faint" /> } as Record<string, ReactNode>;
export function Timeline({ id, initial, live }: { id?: string; initial: Step[]; live?: boolean }) {
  const router = useRouter(); const [steps, set] = useState(initial); const [on, setOn] = useState(!!live); const lost = useRef(0); const [down, setDown] = useState(false);
  useEffect(() => {
    if (!live || !id) return; const es = new EventSource(`/api/investigations/${id}/events?after=${initial.at(-1)?.seq ?? 0}`);
    es.addEventListener('step', (e) => { const s = JSON.parse((e as MessageEvent).data) as Step; set((x) => (x.some((y) => y.seq === s.seq) ? x : [...x, s])); });
    es.addEventListener('state', () => { lost.current = 0; setDown(false); });
    es.addEventListener('end', () => { es.close(); setOn(false); router.refresh(); });
    es.onerror = () => { if (++lost.current > 2) setDown(true); };
    return () => es.close();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, live]);
  return <MotionConfig reducedMotion="user"><ol data-tour="timeline" aria-label="Investigation timeline" className="relative space-y-3 before:absolute before:bottom-2 before:left-[9px] before:top-2 before:w-px before:bg-line"><AnimatePresence initial={false}>{steps.map((s) => <motion.li key={s.seq} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25 }} className="relative flex gap-3 text-sm"><span className="z-10 mt-0.5 grid size-[19px] shrink-0 place-items-center rounded-full border border-line bg-panel">{ICON[s.level]}</span><span className="min-w-0"><time dateTime={s.at} className="font-mono text-xs tabular-nums text-faint">{s.at.slice(11, 19)}</time><span className="block break-words leading-snug text-dim">{s.message}</span></span></motion.li>)}</AnimatePresence>{on && <li className="relative flex items-center gap-3 text-sm text-warn"><span className="z-10 grid size-[19px] place-items-center rounded-full border border-line bg-panel"><span className="live-dot size-1.5 rounded-full bg-warn" /></span><span role="status">{down ? 'Reconnecting' : steps.length ? 'Working' : 'Waking the agent Sprite'}</span></li>}</ol></MotionConfig>;
}
