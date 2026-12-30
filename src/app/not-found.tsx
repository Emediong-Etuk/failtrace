import Link from 'next/link';
export default function NotFound() { return <main className="mx-auto max-w-md px-5 py-32 text-center"><h1 className="text-2xl font-semibold">We could not find that page</h1><p className="mt-2 text-dim">It may have been removed, or belong to another account.</p><Link href="/" className="btn mt-6">Go home</Link></main>; }
