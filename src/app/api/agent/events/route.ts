import { AgentEvent } from '@shared/types';
import { fromAgent } from '@/lib/agentAuth';
import { guard, json } from '@/lib/http';
import { recordEvent } from '@/lib/service';
export const POST = guard(async (r) => { await recordEvent(AgentEvent.parse(await fromAgent(r, 12_000_000))); return json({ ok: true }); });
