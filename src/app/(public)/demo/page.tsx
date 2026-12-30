import { existsSync } from 'node:fs';
import path from 'node:path';
import Link from 'next/link';
import { Head } from '@/components/ui';
export const metadata = { title: 'Demo' };
export const dynamic = 'force-dynamic';
const V = [['pitch', 'The short version', 'Who FailTrace is for and what it does.'], ['walkthrough', 'How it works', 'Architecture, a real failure, retrieval, isolated reproduction and tests. Both videos use a computer-generated voice.']] as const;
export default function Page() {
  return <main className="mx-auto max-w-4xl px-5 py-12"><Head title="Demo videos" />{V.map(([k, t, d]) => { const has = existsSync(path.join(process.cwd(), 'public/videos', `${k}.mp4`)); return <section key={k} id={k} className="mb-14"><h2 className="text-lg font-semibold">{t}</h2><p className="mb-4 mt-1 text-sm text-dim">{d}</p>{has ? <video className="aspect-video w-full rounded-xl border border-line bg-black" controls preload="metadata" poster={`/videos/${k}.jpg`}><source src={`/videos/${k}.mp4`} type="video/mp4" /><track kind="captions" src={`/videos/${k}.vtt`} srcLang="en" label="English" default /></video> : <p className="panel p-6 text-sm text-dim">This video has not been recorded yet.</p>}</section>; })}<Link className="btn btn-main" href="/try/sample-investigation">Try the sample investigation</Link></main>;
}
