'use client';
import { motion, MotionConfig } from 'framer-motion';
const LOG = ['> vitest run', '  RUN  4 files', '  ✓ price formats', '  × total applies discount', '  AssertionError: expected 110 to be 90', 'Process completed with exit code 1.'];
/** The product idea in one picture: a failing line is traced to a past incident, then to a fix. */
export function Trace() {
  const r = (d: number) => ({ initial: { opacity: 0, y: 10 }, animate: { opacity: 1, y: 0 }, transition: { delay: d, duration: 0.45 } });
  return <MotionConfig reducedMotion="user"><figure className="min-w-0"><div className="relative space-y-4 pl-6 sm:pl-10">
    <svg className="absolute left-0 top-0 h-full w-6 sm:w-10" viewBox="0 0 40 400" preserveAspectRatio="none" aria-hidden><motion.path d="M40 118 H18 V240 H40 M18 240 V348 H40" fill="none" stroke="var(--color-ok)" strokeWidth="2" vectorEffect="non-scaling-stroke" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ delay: 0.7, duration: 1.3, ease: 'easeInOut' }} /></svg>
    <motion.div {...r(0.1)} className="panel overflow-hidden"><p className="border-b border-line px-4 py-2 text-xs text-faint">Failed run</p><pre className="overflow-x-auto py-3 font-mono text-xs leading-6 sm:text-[13px]">{LOG.map((l, i) => <span key={l} className={`block px-4 ${i === 4 ? 'bg-bad/10 text-bad' : 'text-dim'}`}>{l}</span>)}</pre></motion.div>
    <motion.div {...r(1.2)} className="panel p-4"><p className="text-xs text-faint">Seen before, fix verified by CI</p><p className="mt-1.5 text-sm">The discount was added instead of subtracted.</p></motion.div>
    <motion.div {...r(1.8)} className="panel overflow-hidden py-3 font-mono text-xs sm:text-[13px]"><span className="block bg-bad/10 px-4 py-0.5 text-bad">- return subtotal + discount;</span><span className="block bg-ok/10 px-4 py-0.5 text-ok">+ return subtotal - discount;</span></motion.div>
  </div><figcaption className="mt-3 pl-6 text-xs text-faint sm:pl-10">Illustration. The sample page shows a recorded real run.</figcaption></figure></MotionConfig>;
}
