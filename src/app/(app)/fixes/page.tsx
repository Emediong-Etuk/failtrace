import { q } from '@/lib/db';
import { requireUser } from '@/lib/session';
import { Empty, Head } from '@/components/ui';
import { InvestigationList } from '@/components/list';
import type { Investigation } from '@/lib/service';
export const metadata = { title: 'Proposed fixes' };
export default async function Page() {
  const u = await requireUser(); const rows = await q<Investigation>("SELECT i.*, r.full_name FROM investigations i JOIN repositories r ON r.id = i.repository_id WHERE i.user_id = $1 AND i.fix_status <> 'none' ORDER BY i.created_at DESC LIMIT 100", [u.id]);
  const wait = rows.filter((r) => r.fix_status === 'proposed'), rest = rows.filter((r) => r.fix_status !== 'proposed');
  return <><Head title="Proposed fixes">Nothing reaches GitHub until you approve it, and then only as a draft pull request.</Head>{!rows.length && <Empty title="No fixes yet">When an investigation finds a code change that addresses the cause, it waits here for you.</Empty>}{wait.length > 0 && <section className="mb-10"><h2 className="mb-4 text-lg font-semibold">Waiting for you</h2><InvestigationList items={wait} /></section>}{rest.length > 0 && <section><h2 className="mb-4 text-lg font-semibold">Reviewed</h2><InvestigationList items={rest} /></section>}</>;
}
