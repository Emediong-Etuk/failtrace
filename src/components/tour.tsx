'use client';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { AnimatePresence, motion, MotionConfig } from 'framer-motion';
import { Compass, X } from 'lucide-react';

type Stop = { at?: string; title: string; text: string };
const APP: Stop[] = [
  { title: 'Welcome to FailTrace', text: 'It investigates failed GitHub Actions runs and remembers what fixed them. This takes about a minute.' },
  { at: 'stats', title: 'Your dashboard', text: 'Every number here is counted from your own investigations.' },
  { at: 'nav-repos', title: 'Connect a repository', text: 'Choose which repositories FailTrace can read. Once connected, a failed workflow starts an investigation by itself.' },
  { at: 'investigate', title: 'Or start one yourself', text: 'Paste a link to any failed run in a connected repository.' },
  { at: 'nav-incidents', title: 'Incident memory', text: 'Past failures live in Pinecone, separately for each repository. Only fixes confirmed by CI or a merge count as verified.' },
  { at: 'nav-fixes', title: 'You approve every fix', text: 'Tested fixes wait here. Approving opens a draft pull request. FailTrace never merges.' },
  { at: 'nav-sample', title: 'See a finished one', text: 'The sample shows a complete recorded investigation, with its own short tour.' },
];
const SAMPLE: Stop[] = [
  { title: 'A complete investigation', text: 'This is a recording of a real run. Follow it from the failure to the fix.' },
  { at: 'timeline', title: 'What the agent did', text: 'Each line is an event from the agent, with the time it happened.' },
  { at: 'failure', title: 'The failure', text: 'FailTrace pulls the meaningful error out of the full log.' },
  { at: 'memory', title: 'Seen before?', text: 'Pinecone looks for the same or similar errors in this repository’s history.' },
  { at: 'reproduction', title: 'Reproduced in isolation', text: 'The failing step runs again in a separate Fly.io Sprite with no credentials and almost no network access.' },
  { at: 'cause', title: 'The root cause', text: 'Facts are kept apart from guesses. Each fact links to its evidence.' },
  { at: 'fix', title: 'A tested fix', text: 'The smallest change, with the results of running the tests against it.' },
  { at: 'approval', title: 'A person decides', text: 'Only an approval opens a draft pull request. Nothing is ever merged for you.' },
];
const find = (at?: string) => (at ? [...document.querySelectorAll<HTMLElement>(`[data-tour="${at}"]`)].find((e) => e.offsetParent !== null) : undefined);

export function Tour({ kind }: { kind: 'app' | 'sample' }) {
  const all = kind === 'app' ? APP : SAMPLE; const key = `ft-tour-${kind}`; const path = usePathname(); const router = useRouter();
  const [stops, setStops] = useState<Stop[] | null>(null); const [i, setI] = useState(0); const [box, setBox] = useState<DOMRect | null>(null); const card = useRef<HTMLDivElement>(null); const opener = useRef<HTMLButtonElement>(null);
  const start = useCallback(() => { setI(0); setStops(all.filter((s) => !s.at || find(s.at))); }, [all]);
  useEffect(() => { let seen = true; try { seen = !!localStorage.getItem(key) || sessionStorage.getItem(key) === 'skip'; } catch { /* storage blocked */ } if (!seen && (kind === 'sample' || path === '/dashboard')) { const t = setTimeout(start, 700); return () => clearTimeout(t); } }, [key, kind, path, start]);
  useEffect(() => { try { if (sessionStorage.getItem('ft-tour-go') && path === '/dashboard') { sessionStorage.removeItem('ft-tour-go'); setTimeout(start, 400); } } catch { /* storage blocked */ } }, [path, start]);
  const close = useCallback(() => { setStops(null); try { localStorage.setItem(key, '1'); } catch { /* storage blocked */ } opener.current?.focus(); }, [key]);
  const s = stops?.[i];
  useLayoutEffect(() => { if (!s) return; const el = find(s.at); const m = () => setBox(el ? el.getBoundingClientRect() : null); if (el) el.scrollIntoView({ block: el.offsetHeight > innerHeight * 0.4 ? 'start' : 'center', behavior: 'instant' }); m(); card.current?.focus(); addEventListener('resize', m); addEventListener('scroll', m, true); return () => { removeEventListener('resize', m); removeEventListener('scroll', m, true); }; }, [s]);
  useEffect(() => { if (!stops) return; const k = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); if (e.key === 'ArrowRight') setI((x) => Math.min(stops.length - 1, x + 1)); if (e.key === 'ArrowLeft') setI((x) => Math.max(0, x - 1)); }; addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, [stops, close]);
  const pos = (): React.CSSProperties => {
    const w = Math.min(340, innerWidth - 24), h = 210; if (!box) return { width: w, left: (innerWidth - w) / 2, top: innerHeight / 2 - h / 2 };
    const left = Math.max(12, Math.min(box.left, innerWidth - w - 12));
    if (box.bottom + h + 16 < innerHeight) return { width: w, left, top: Math.max(12, box.bottom + 14) }; if (box.top > h + 16) return { width: w, left, bottom: innerHeight - box.top + 14 };
    return { width: w, right: 12, bottom: 12 };
  };
  return <><button ref={opener} type="button" className="btn" onClick={() => { if (kind === 'app' && path !== '/dashboard') { try { sessionStorage.setItem('ft-tour-go', '1'); } catch { /* storage blocked */ } router.push('/dashboard'); } else start(); }}><Compass className="size-4" aria-hidden />Tour</button>
    <MotionConfig reducedMotion="user"><AnimatePresence>{s && <motion.div key="tour" className="fixed inset-0 z-50" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      {box ? <motion.div aria-hidden className="pointer-events-none absolute rounded-xl ring-2 ring-info/70" style={{ boxShadow: '0 0 0 9999px rgb(4 5 7 / .72)' }} initial={false} animate={{ left: box.left - 6, top: box.top - 6, width: box.width + 12, height: box.height + 12 }} transition={{ type: 'spring', stiffness: 260, damping: 32 }} /> : <div aria-hidden className="absolute inset-0 bg-[#040507]/75" />}
      <motion.div ref={card} key={i} tabIndex={-1} role="dialog" aria-modal="true" aria-label={s.title} className="absolute rounded-xl border border-line bg-raised p-5 shadow-2xl outline-none" style={pos()} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
        <button type="button" aria-label="Close tour" className="absolute right-2 top-2 grid size-10 place-items-center text-faint hover:text-ink" onClick={close}><X className="size-4" /></button>
        <p className="pr-8 font-semibold">{s.title}</p><p className="mt-1.5 text-sm leading-relaxed text-dim">{s.text}</p>
        <div className="mt-4 flex items-center justify-between"><span className="text-xs tabular-nums text-faint">{i + 1} of {stops!.length}</span><span className="flex gap-2">{i > 0 ? <button type="button" className="btn" onClick={() => setI(i - 1)}>Back</button> : <button type="button" className="btn" onClick={close}>Skip</button>}<button type="button" className="btn btn-main" onClick={() => (i === stops!.length - 1 ? close() : setI(i + 1))}>{i === stops!.length - 1 ? 'Done' : 'Next'}</button></span></div>
      </motion.div></motion.div>}</AnimatePresence></MotionConfig></>;
}
