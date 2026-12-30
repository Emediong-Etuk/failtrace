'use client';
export default function Err({ reset }: { error: Error; reset: () => void }) { return <main className="mx-auto max-w-md px-5 py-32 text-center"><h1 className="text-2xl font-semibold">This page did not load</h1><p className="mt-2 text-dim">Your data is safe. Try again in a moment.</p><button className="btn mt-6" onClick={reset}>Try again</button></main>; }
