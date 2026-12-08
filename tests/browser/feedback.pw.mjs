import { test, expect } from '@playwright/test';
import { Miniflare } from 'miniflare';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
let mf, db, origin;
test.beforeAll(async () => {
  execFileSync('bun', ['build', 'feedback/worker/src/index.ts', '--target=browser', '--outfile=build/test-feedback.mjs']);
  mf = new Miniflare({ modules: true, scriptPath: 'build/test-feedback.mjs', compatibilityDate: '2026-07-30',
    assets:{directory:'site-dist',binding:'ASSETS',routerConfig:{has_user_worker:true,static_routing:{user_worker:['/*','!/assets/*']}}}, d1Databases: ['DB'], bindings: { ENVIRONMENT: 'local', TURNSTILE_SITE_KEY: 'test', TURNSTILE_SECRET_KEY: 'test' },
    outboundService: async request => Response.json({ success: (await request.formData()).get('response') === 'valid' }) });
  origin = (await mf.ready).origin;
  db = await mf.getD1Database('DB');
  for (const file of (await fs.readdir('feedback/worker/migrations')).filter(name => name.endsWith('.sql')).sort()) {
    await db.exec((await fs.readFile('feedback/worker/migrations/' + file, 'utf8')).replace(/\n/g, ' '));
  }
});
test.afterAll(async () => { await mf?.dispose(); });
async function open(page, source = 'installed', firstToken = 'valid') {
  await page.route('https://challenges.cloudflare.com/**', route => route.fulfill({ contentType: 'application/javascript', body:
    `window.turnstile={remove:()=>{},render:(selector,options)=>{window.testChallenge=options;options.callback(${JSON.stringify(firstToken)});return 1;},reset:()=>window.testChallenge.callback('valid')};` }));
  await page.route(origin + '/', route => route.fulfill({contentType:'text/html', body:'<section id="support"></section>'}));
  await page.goto(`${origin}/feedback?source=${source}&lang=en&version=1.3.0&browser=Edge&os=Windows`);
}
const count = async () => (await db.prepare('SELECT COUNT(*) AS n FROM feedback').first()).n;

for (const [source, reason] of [['installed','bug'], ['uninstall','broken']]) {
  test(`changing language preserves the ${source} draft without submitting it`, async ({page}) => {
    await open(page, source);
    const before = await count();
    await page.locator(`input[value="${reason}"]`).check();
    await page.locator('#area').selectOption('stops-early');
    await page.locator('#note').fill('Private draft');
    await page.locator('#agreement').check();
    await page.locator('#locale').click();
    await page.locator('a[lang="de"]:visible').click();
    await expect(page.locator('html')).toHaveAttribute('lang','de');
    await expect(page.locator(`input[value="${reason}"]`)).toBeChecked();
    await expect(page.locator('#area')).toHaveValue('stops-early');
    await expect(page.locator('#note')).toHaveValue('Private draft');
    await expect(page.locator('#agreement')).toBeChecked();
    expect(decodeURIComponent(page.url())).not.toContain('Private');
    expect(await page.evaluate(()=>sessionStorage.getItem('feedback:language-draft:v1'))).toBeNull();
    expect(await count()).toBe(before);
  });
}

for (const blocker of ['pending submission', 'blocked session storage']) {
  test(`retrying the same mobile language link preserves feedback after ${blocker}`, async ({page}) => {
    await page.setViewportSize({width:390,height:844});
    await open(page);
    const originalUrl = page.url();
    await page.locator('input[value=bug]').check();
    await page.locator('#area').selectOption('stops-early');
    await page.locator('#note').fill('Unsubmitted mobile draft');
    await page.locator('#agreement').check();

    let pending;
    if (blocker === 'pending submission') {
      let captureRoute;
      const intercepted = new Promise(resolve => { captureRoute = resolve; });
      await page.route('**/api/feedback', route => { captureRoute(route); });
      await page.locator('#send').click();
      pending = await intercepted;
    } else {
      await page.evaluate(() => {
        const setItem = Storage.prototype.setItem;
        Storage.prototype.setItem = function(key, value) {
          if (this === sessionStorage) throw new DOMException('Storage blocked', 'SecurityError');
          setItem.call(this, key, value);
        };
      });
    }

    await page.locator('#locale-mobile').click();
    const link = await page.locator('dialog[open] a[lang="de"]').elementHandle();
    await link.click();
    await expect(page).toHaveURL(originalUrl);
    if (pending) {
      await pending.fulfill({status:503,json:{saved:false}});
      await expect(page.locator('#send')).toBeEnabled();
    }
    await link.click();
    if (pending) {
      await expect(page.locator('html')).toHaveAttribute('lang','de');
      expect(decodeURIComponent(page.url())).not.toContain('Unsubmitted');
    } else {
      await expect(page).toHaveURL(originalUrl);
    }
    await expect(page.locator('#note')).toHaveValue('Unsubmitted mobile draft');
    await expect(page.locator('#area')).toHaveValue('stops-early');
    await expect(page.locator('input[value=bug]')).toBeChecked();
    await expect(page.locator('#agreement')).toBeChecked();
  });
}

test('localized feedback shares site navigation and keeps the note and privacy link visible', async ({page,request})=>{
  await open(page);
  for(const locale of Object.keys(JSON.parse(await fs.readFile('site/navigation-copy.json','utf8')))){
    const res=await request.get(origin+'/feedback?lang='+locale); expect(res.ok()).toBe(true);
    expect(await res.text()).toContain('lang="'+locale+'"');
  }
  await page.goto(origin+'/feedback?source=installed&lang=ar'); await page.setViewportSize({width:320,height:800});
  await expect(page.locator('html')).toHaveAttribute('dir','rtl');
  await expect(page.locator('#form textarea')).toBeVisible();
  await expect(page.locator('#form details')).toHaveCount(0);
  await expect(page.locator('#agreement')).not.toBeChecked();
  await expect(page.locator('#form a')).toHaveAttribute('href','/ar/#privacy');
  await page.locator('.mobile-navigation button').click(); await page.keyboard.press('Escape');
  await page.locator('#theme-toggle').click();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.screenshot({path:'build/feedback-mobile.png',fullPage:true});
  await page.goto(origin+'/feedback?source=installed&lang=en&intent=bug');await page.setViewportSize({width:1280,height:900});
  await expect(page.locator('#follow-up')).toBeVisible(); await page.screenshot({path:'build/feedback-desktop.png',fullPage:true});
});
test('both modes, no default choice, 67 languages and Skip create no record', async ({ page }) => {
  const before = await count();
  for (const [mode, total] of [['installed', 3], ['uninstall', 8]]) {
    await open(page, mode); await expect(page.locator('input[name=reason]')).toHaveCount(total);
    await expect(page.locator('input:checked')).toHaveCount(0);
    await expect(page.locator('#site-controls')).toBeVisible();
    await page.locator('#agreement').check();
    await page.getByRole('button', { name: 'Send feedback', exact: true }).click();
    await expect(page.getByRole('alert')).toContainText('Choose one reason');
    await page.getByRole('button', { name: 'Skip feedback', exact: true }).click();
    await expect(page.locator('#done')).toBeVisible();
  }
  expect(await count()).toBe(before);
});
test('challenge rejection preserves answers and resets the token for retry', async ({ page }) => {
  const before = await count(); await open(page, 'installed', 'expired');
  await page.locator('input[value=bug]').check(); await page.locator('#agreement').check(); await page.locator('#area').selectOption('stops-early');
  await page.locator('#note').fill('A deliberate browser test.');
  await expect(page.locator('#note')).toHaveAttribute('maxlength', '1000');
  await page.locator('#send').click(); await expect(page.getByRole('alert')).toContainText('wasn’t confirmed');
  await expect(page.locator('#note')).toHaveValue('A deliberate browser test.');
  await expect(page.locator('input[value=bug]')).toBeChecked(); expect(await count()).toBe(before);
  await page.locator('#send').click(); await expect(page).toHaveURL(origin+'/#support');
  expect(await count()).toBe(before + 1);
  const row=await db.prepare('SELECT screen_resolution,issue_area FROM feedback WHERE comment = ?').bind('A deliberate browser test.').first();
  expect(row.issue_area).toBe('stops-early');
  expect(row.screen_resolution).toBe(await page.evaluate(()=>screen.width+'x'+screen.height));
});
test('lost response retry persists exactly once and failures never show success', async ({ page }) => {
  const before = await count(); await open(page);
  let requests = 0;
  await page.route('**/api/feedback', async route => {
    requests++;
    if (requests === 1) { await route.fetch(); await route.abort('failed'); }
    else await route.continue();
  });
  await page.locator('input[value=suggestion]').check(); await page.locator('#agreement').check();
  await page.locator('#send').click(); await expect(page.getByRole('alert')).toContainText('wasn’t confirmed');
  await expect(page.locator('#done')).toBeHidden(); expect(await count()).toBe(before + 1);
  await page.locator('#send').click(); await expect(page).toHaveURL(origin+'/#support');
  expect(requests).toBe(2); expect(await count()).toBe(before + 1);
});

test('feedback intent validates and preselects without submitting',async({page})=>{
  await open(page);const initial=await count();
  for(const intent of ['bug','suggestion','invalid']) {
    await page.goto(`${origin}/feedback?source=installed&lang=pl&theme=dark&intent=${intent}`);
    const selected=page.locator('input[name="reason"]:checked');
    if(intent==='invalid')await expect(selected).toHaveCount(0);
    else await expect(selected).toHaveValue(intent);
    expect(await count()).toBe(initial);
  }
});
