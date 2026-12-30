import AxeBuilder from '@axe-core/playwright';
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { report, stack, type Stack } from '../support/stack';

let s: Stack, u: Awaited<ReturnType<Stack['user']>>, repo: string;
test.beforeAll(async () => { s = await stack(4320); u = await s.user('alice'); repo = await s.repo(u.id, 77); });
test.afterAll(() => s?.stop());
const signIn = async (c: BrowserContext, tour = false) => { await c.addCookies([{ name: 'ft', value: u.token, url: s.url }]); if (!tour) await c.addInitScript(() => { localStorage.setItem('ft-tour-app', '1'); localStorage.setItem('ft-tour-sample', '1'); }); };
const problems = (p: Page) => { const e: string[] = []; p.on('console', (m) => { if (m.type() === 'error') e.push(m.text()); }); p.on('pageerror', (x) => e.push(x.message)); return e; };
const shot = (p: Page, n: string) => process.env.SHOTS ? p.screenshot({ path: `${process.env.SHOTS}/${n}.png`, fullPage: true }) : null;

test('investigate a failed run, watch it live, approve the fix, confirm the result', async ({ page, context }) => {
  const errors = problems(page); await signIn(context); await page.goto(s.url + '/dashboard'); await shot(page, 'dashboard-empty');
  await page.goto(`${s.url}/repos/${repo}`); await expect(page.getByText('Change totals')).toBeVisible(); await shot(page, 'repo');
  await page.getByRole('button', { name: 'Investigate' }).click(); await page.waitForURL(/\/investigations\/[0-9a-f-]{36}/); const id = page.url().split('/').at(-1)!;
  await s.signed('/api/agent/events', s.event(id, 1, { message: 'Retrieved 12 KB of logs' })); await expect(page.getByText('Retrieved 12 KB of logs')).toBeVisible(); await shot(page, 'live');
  await s.signed('/api/agent/events', s.event(id, 2, { stage: 'complete', action: 'investigation.completed', message: 'Diagnosis ready', outcome: { kind: 'report', report: report() } }));
  await expect(page.getByText('total() uses + where it needs -.')).toBeVisible(); await expect(page.getByText('Fix passed tests')).toHaveCount(2); await shot(page, 'report');
  await page.getByRole('link', { name: 'E1' }).first().click(); expect(page.url()).toContain('#ev-E1');
  await page.getByRole('button', { name: 'Approve and open draft PR' }).click(); await expect(page.getByRole('link', { name: 'Pull request #4' })).toBeVisible();
  s.state.checks = [{ status: 'completed', conclusion: 'success' }]; await page.getByRole('button', { name: 'Check the result' }).click(); await expect(page.getByText('CI or a merge confirmed this fix')).toBeVisible();
  await page.goto(s.url + '/incidents'); await expect(page.getByText('Verified')).toBeVisible(); await shot(page, 'incidents'); await page.goto(s.url + '/activity'); await expect(page.getByText('pull_request.created')).toBeVisible(); await shot(page, 'activity');
  expect(errors).toEqual([]);
});
test('a bad link explains itself', async ({ page, context }) => { await signIn(context); await page.goto(s.url + '/dashboard'); await page.getByLabel('Investigate a failed run').fill('https://example.com/x'); await page.getByRole('button', { name: 'Investigate' }).click(); await expect(page.getByRole('alert').filter({ hasText: 'Paste a link like' })).toBeVisible(); });
for (const [n, size] of [['desktop', { width: 1280, height: 800 }], ['phone', { width: 375, height: 740 }]] as const)
  test(`the tour starts once, can be followed, skipped and restarted (${n})`, async ({ page, context }) => {
    await page.setViewportSize(size); await signIn(context, true); await page.goto(s.url + '/dashboard'); const d = page.getByRole('dialog'); await expect(d).toContainText('Welcome to FailTrace');
    const total = Number((await d.getByText(/1 of \d/).innerText()).split(' of ')[1]); expect(total).toBeGreaterThanOrEqual(6);
    for (let i = 1; i < total; i++) { await d.getByRole('button', { name: 'Next' }).click(); await expect(d).toContainText(`${i + 1} of ${total}`); await page.waitForTimeout(350); const b = (await d.boundingBox())!; expect(b.x).toBeGreaterThanOrEqual(0); expect(b.x + b.width).toBeLessThanOrEqual(size.width); expect(b.y).toBeGreaterThanOrEqual(0); expect(b.y + b.height).toBeLessThanOrEqual(size.height); if (i === 3) await (process.env.SHOTS && page.screenshot({ path: `${process.env.SHOTS}/tour-${n}.png` })); }
    await d.getByRole('button', { name: 'Done' }).click(); await expect(d).toBeHidden(); await page.reload(); await page.waitForTimeout(1200); await expect(d).toBeHidden();
    await page.getByRole('button', { name: 'Tour' }).filter({ visible: true }).click(); await expect(d).toBeVisible(); await page.keyboard.press('Escape'); await expect(d).toBeHidden();
  });
test('every page is accessible, fits a phone and has no console errors', async ({ page, context }) => {
  await signIn(context); const errors = problems(page);
  for (const p of ['/', '/status', '/demo', '/try/sample-investigation', '/dashboard', '/repos', `/repos/${repo}`, '/incidents', '/fixes', '/activity', '/settings']) for (const width of [1280, 375]) {
    await page.setViewportSize({ width, height: 800 }); await page.goto(s.url + p); await page.waitForTimeout(p === '/' ? 2600 : 250); await shot(page, `${p.replace(/\W+/g, '_')}-${width}`);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${p} at ${width}`).toBeLessThanOrEqual(0);
    const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze(); expect(r.violations.map((v) => `${p} ${width} ${v.id}: ${v.nodes[0]!.html.slice(0, 160)}`)).toEqual([]);
  }
  expect(errors).toEqual([]);
});
test('visitors can open the sample and status without an account', async ({ page }) => { await page.goto(s.url); await page.getByRole('link', { name: 'See a real investigation' }).click(); await expect(page).toHaveURL(/sample-investigation/); await page.goto(s.url + '/login'); await expect(page.getByRole('link', { name: 'Continue with GitHub' })).toBeVisible(); });
