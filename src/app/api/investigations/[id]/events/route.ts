import { q } from '@/lib/db';
import { authed } from '@/lib/http';
import { ownInvestigation } from '@/lib/service';
/** Live timeline over Server-Sent Events. Resumes from Last-Event-ID, and closes itself so the browser reconnects with a fresh session check. */
export const GET = authed(async (r, u, p) => {
  const id = p.id!; await ownInvestigation(u.id, id);
  let seq = Number(r.headers.get('last-event-id') ?? r.nextUrl.searchParams.get('after') ?? 0) || 0; const enc = new TextEncoder(); let open = true; r.signal.addEventListener('abort', () => { open = false; });
  return new Response(new ReadableStream({
    async start(c) {
      const put = (s: string) => { try { c.enqueue(enc.encode(s)); } catch { open = false; } };
      try {
        for (const end = Date.now() + 240_000; open && Date.now() < end;) {
          const i = await ownInvestigation(u.id, id);
          for (const e of await q('SELECT seq, at, stage, level, action, message FROM events WHERE job_id = $1 AND seq > $2 ORDER BY seq LIMIT 200', [id, seq])) { seq = e.seq; put(`id: ${seq}\nevent: step\ndata: ${JSON.stringify(e)}\n\n`); }
          put(`event: state\ndata: ${JSON.stringify({ status: i.status, stage: i.stage })}\n\n`);
          if (i.status === 'completed' || i.status === 'failed') { put('event: end\ndata: {}\n\n'); break; }
          await new Promise((s) => setTimeout(s, 1200));
        }
      } catch (e) { console.error('event stream closed:', (e as Error).message); }
      try { c.close(); } catch { /* client left */ }
    },
  }), { headers: { 'content-type': 'text/event-stream', 'cache-control': 'no-store, no-transform', 'x-accel-buffering': 'no' } });
});
