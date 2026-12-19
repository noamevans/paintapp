const { test, expect } = require('@playwright/test');
const AxeBuilder = require('@axe-core/playwright').default;
const { E2E_SESSION_TOKEN } = require('../support/e2e-session');

test('public site renders in Hebrew RTL on desktop and mobile', async ({ page }) => {
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.locator('html')).toHaveAttribute('lang', 'he');
  await expect(page.locator('h1').first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  expect(pageErrors).toEqual([]);
});

test('dashboard presents the sign-in gate without a session', async ({ page }) => {
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  await page.goto('/dashboard.html');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.locator('#authGateView')).toBeVisible();
  await expect(page.locator('#authGateView h2')).toContainText('ברוכים הבאים');
  expect(pageErrors).toEqual([]);
});

// Animations and scroll-reveal would otherwise make axe measure half-faded text.
async function prepareForA11yAudit(page) {
  await page.addStyleTag({
    content: '*, *::before, *::after { animation: none !important; transition: none !important; } .reveal { opacity: 1 !important; transform: none !important; }'
  });
  await page.locator('.reveal').evaluateAll(elements => elements.forEach(element => element.classList.add('is-visible')));
}

async function severeA11yViolations(page, label) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  return violations
    .filter(v => ['critical', 'serious'].includes(v.impact))
    .map(v => ({ state: label, id: v.id, impact: v.impact, nodes: v.nodes.map(node => node.target) }));
}

test('public page and sign-in gate have no critical or serious axe violations', async ({ page }) => {
  const severe = [];
  await page.goto('/');
  await prepareForA11yAudit(page);
  severe.push(...await severeA11yViolations(page, 'public page'));

  await page.goto('/dashboard.html');
  await expect(page.locator('#authGateView')).toBeVisible();
  await prepareForA11yAudit(page);
  const quickAdd = page.locator('#quickAddToggle');
  for (const theme of ['light', 'dark']) {
    const quickAddColor = theme === 'dark' ? 'rgb(255, 255, 255)' : 'rgb(38, 50, 71)';
    await page.evaluate(value => { document.documentElement.dataset.theme = value; }, theme);
    const hoverRule = await page.evaluate(() => {
      for (const sheet of document.styleSheets) {
        if (!sheet.href?.endsWith('/css/dashboard.css')) continue;
        for (let index = 0; index < sheet.cssRules.length; index++) {
          const rule = sheet.cssRules[index];
          if (rule.selectorText === '.quick-add-btn:hover') {
            const cssText = rule.cssText;
            sheet.deleteRule(index);
            return { index, cssText };
          }
        }
      }
      throw new Error('quick-add hover rule was not found');
    });
    await expect(quickAdd).toHaveCSS('color', quickAddColor);
    severe.push(...await severeA11yViolations(page, `sign-in gate, ${theme} theme`));
    await page.evaluate(({ index, cssText }) => {
      const sheet = [...document.styleSheets].find(item => item.href?.endsWith('/css/dashboard.css'));
      sheet.insertRule(cssText, index);
    }, hoverRule);
    await quickAdd.hover();
    await expect(quickAdd).toHaveCSS('color', quickAddColor);
    severe.push(...await severeA11yViolations(page, `sign-in gate, ${theme} theme, quick-add hovered`));
  }

  expect(severe, 'severe accessibility violations').toEqual([]);
});

test('a job without a date does not stop the other dashboard views from rendering', async ({ page, context, baseURL }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await context.addCookies([{ name: 'sid', value: E2E_SESSION_TOKEN, url: baseURL, httpOnly: true, sameSite: 'Lax' }]);

  await page.goto('/dashboard.html');
  await expect(page.locator('.dash-main')).toBeVisible();

  await page.locator('#bottomNav [data-page="jobs"]').click();
  const card = page.locator('#ongoingJobsList .job-card').filter({ hasText: 'E2E dateless project' });
  await expect(card).toBeVisible();
  await expect(card.locator('.job-card-date')).toContainText('ללא תאריך');
  // A dateless completed job sorted next to a dated one used to throw before any job group rendered.
  await expect(page.locator('#doneJobsCount')).toHaveText('2');

  // Expenses render after jobs in renderAll(); before the fix they never appeared.
  await page.locator('#bottomNav [data-page="finance"]').click();
  await expect(page.locator('#expensesList .expense-desc').filter({ hasText: 'E2E seeded expense' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('approving a quote with an invalid job date still creates the job', async ({ page, context, baseURL }, testInfo) => {
  test.skip(testInfo.project.name !== 'chromium', 'approving deletes the shared seeded quote, so run it once');
  await context.addCookies([{ name: 'sid', value: E2E_SESSION_TOKEN, url: baseURL, httpOnly: true, sameSite: 'Lax' }]);
  page.on('dialog', dialog => dialog.dismiss());

  await page.goto('/dashboard.html');
  await page.locator('#bottomNav [data-page="quotes"]').click();
  const card = page.locator('#quotesList .quote-card').filter({ hasText: 'E2E quote with bad job date' });
  await card.locator('[data-action="approve"]').click();

  const created = page.waitForResponse(response =>
    response.url().endsWith('/api/jobs') && response.request().method() === 'POST');
  await page.locator('#confirmOkBtn').click();
  const response = await created;
  expect(response.status()).toBe(200);
  expect(response.request().postDataJSON().date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  expect(response.request().postDataJSON().date).not.toBe('2026-02-30');
  await expect(card).toHaveCount(0);
});

test('the legacy local-data import gets past invalid job and quote dates', async ({ page, context, baseURL }, testInfo) => {
  await context.addCookies([{ name: 'sid', value: E2E_SESSION_TOKEN, url: baseURL, httpOnly: true, sameSite: 'Lax' }]);
  // Both projects share the seeded business, so keep titles distinct.
  const suffix = testInfo.project.name;
  await page.addInitScript(({ suffix }) => {
    if (sessionStorage.getItem('legacySeeded')) return;
    sessionStorage.setItem('legacySeeded', '1');
    localStorage.removeItem('tzviaBenoamDashboard_v1_serverMigrated');
    localStorage.setItem('tzviaBenoamDashboard_v1', JSON.stringify({
      staff: [], expenses: [], reminders: [], tasks: [], shifts: [],
      jobs: [{ id: 'legacy-job', title: `E2E legacy job ${suffix}`, date: '2026-02-30', status: 'upcoming', staffIds: [] }],
      quotes: [{ id: 'legacy-quote', title: `E2E legacy quote ${suffix}`, jobDate: '2026-02-30', lines: [{ description: 'Paint', price: 100 }] }]
    }));
  }, { suffix });

  await page.goto('/dashboard.html');
  // The import sets this flag only after its last step; before the fix it threw at the first invalid date.
  await expect.poll(() => page.evaluate(() => localStorage.getItem('tzviaBenoamDashboard_v1_serverMigrated'))).toBe('1');
  await page.locator('#bottomNav [data-page="quotes"]').click();
  await expect(page.locator('#quotesList .job-card-title').filter({ hasText: `E2E legacy quote ${suffix}` })).toBeVisible();
});

test('the job form refuses to save a job without a date', async ({ page, context, baseURL }) => {
  await context.addCookies([{ name: 'sid', value: E2E_SESSION_TOKEN, url: baseURL, httpOnly: true, sameSite: 'Lax' }]);
  let posted = false;
  page.on('request', request => {
    if (request.method() === 'POST' && request.url().endsWith('/api/jobs')) posted = true;
  });

  await page.goto('/dashboard.html');
  await page.locator('#bottomNav [data-page="jobs"]').click();
  await page.locator('#openAddJobBtn').click();
  const form = page.locator('#jobForm');
  await form.locator('[name="title"]').fill('E2E project without a date');
  await form.locator('[name="location"]').fill('Test address');
  await form.locator('[name="contactName"]').fill('Test contact');
  await form.locator('[name="contactPhone"]').fill('0500000000');

  // alert() blocks the click until it's dismissed, so handle it before clicking.
  let alertMessage = null;
  page.once('dialog', dialog => { alertMessage = dialog.message(); dialog.dismiss(); });
  await page.locator('#jobSubmitBtn').click();
  await expect.poll(() => alertMessage).toContain('תאריך');
  await expect(page.locator('#jobForm')).toBeVisible();
  expect(posted).toBe(false);
});

test('a seeded owner session can create a job through the dashboard and API', async ({ page, context, baseURL }, testInfo) => {
  await context.addCookies([{
    name: 'sid',
    value: E2E_SESSION_TOKEN,
    url: baseURL,
    httpOnly: true,
    sameSite: 'Lax'
  }]);

  await page.goto('/dashboard.html');
  await expect(page.locator('#authGateView')).toBeHidden();
  await expect(page.locator('.dash-main')).toBeVisible();
  await page.evaluate(() => { document.documentElement.dataset.theme = 'dark'; });
  await prepareForA11yAudit(page);
  expect(await severeA11yViolations(page, 'signed-in dashboard'), 'severe accessibility violations').toEqual([]);

  await page.locator('#bottomNav [data-page="jobs"]').click();
  await page.locator('#openAddJobBtn').click();

  const form = page.locator('#jobForm');
  // Both projects share the seeded business and run in parallel, so keep titles distinct.
  const title = `E2E project ${testInfo.project.name} ${Date.now()}`;
  await form.locator('[name="title"]').fill(title);
  await form.locator('[name="location"]').fill('Test address');
  await form.locator('[name="contactName"]').fill('Test contact');
  await form.locator('[name="contactPhone"]').fill('0500000000');
  const targetDate = await page.evaluate(offset => {
    const date = new Date();
    date.setDate(date.getDate() + offset);
    return date.toISOString().slice(0, 10);
  }, testInfo.project.name === 'mobile-chromium' ? 6 : 5);
  const dateInput = form.locator('[name="date"]');
  await dateInput.evaluate((input, value) => { input.value = value; }, targetDate);
  await dateInput.evaluate(input => input.click());
  await expect(page.locator('.date-picker-pop')).toBeVisible();
  await page.locator(`[data-dp-grid] .cal-day[data-date="${targetDate}"]`).click();

  const createdResponse = page.waitForResponse(response =>
    response.url().endsWith('/api/jobs') &&
    response.request().method() === 'POST'
  );
  await expect(page.locator('#jobSubmitBtn')).toHaveCSS('color', 'rgb(18, 20, 28)');
  await page.locator('#jobSubmitBtn').hover();
  await expect(page.locator('#jobSubmitBtn')).toHaveCSS('color', 'rgb(18, 20, 28)');
  await page.locator('#jobSubmitBtn').click();
  expect((await createdResponse).status()).toBe(200);
  await expect(page.locator('#jobsList .job-card-title').filter({ hasText: title })).toBeVisible();
});

test('a signed-in owner keeps the account menu and can cancel an invite link', async ({ page, context, baseURL }, testInfo) => {
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  await context.addCookies([{ name: 'sid', value: E2E_SESSION_TOKEN, url: baseURL, httpOnly: true, sameSite: 'Lax' }]);
  await page.goto('/dashboard.html');
  await expect(page.locator('.dash-main')).toBeVisible();
  // Google's sign-in script loads on its own schedule; once it has initialised, the header must
  // still show the signed-in account menu, not the sign-in button. (Skipped if it can't load.)
  await page.waitForFunction(() => window.google?.accounts?.id, null, { timeout: 10000 }).catch(() => {});
  await expect(page.locator('#accountMenuWrap')).toBeVisible();
  await expect(page.locator('#googleSignInBtn')).toBeHidden();
  await page.locator('#accountMenuToggle').click();
  await expect(page.locator('#signOutEverywhereBtn')).toBeVisible();
  await page.locator('#accountMenuToggle').click();

  await page.evaluate(() => openModal('staff'));
  await page.locator('#staffForm [name="name"]').fill(`E2E invitee ${testInfo.project.name} ${Date.now()}`);
  await page.locator('#staffForm button[type="submit"]').click();
  await expect(page.locator('#inviteModal')).toBeVisible();
  const link = await page.locator('#inviteLinkInput').inputValue();
  expect(link).toContain('/dashboard.html?invite=');

  await page.locator('#inviteRevokeBtn').click();
  await page.locator('#confirmOkBtn').click();
  await expect(page.locator('#inviteRevokeBtn')).toHaveText('הקישור בוטל');
  await expect(page.locator('#inviteWhatsappBtn')).toBeHidden();
  await expect(page.locator('#inviteLinkLabel')).toBeHidden();

  // The cancelled link is refused by the server.
  const token = new URL(link).searchParams.get('invite');
  const redeem = await page.request.post('/api/invites?action=redeem', { data: { token } });
  expect(redeem.status()).toBe(410);
  expect((await redeem.json()).reason).toBe('revoked');
  expect(pageErrors).toEqual([]);
});

test('the admin page loads without script errors, so Google sign-in can start', async ({ page }) => {
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  await page.goto('/admin.html');
  await page.waitForLoadState('load');
  // admin.html shares js/auth.js with the dashboard but has none of its dashboard-only controls.
  expect(pageErrors).toEqual([]);
});

test('offline, logging out and cancelling an invite keep the user signed in and able to retry', async ({ page, context, baseURL }, testInfo) => {
  const dialogs = [];
  page.on('dialog', dialog => { dialogs.push(dialog.message()); dialog.accept(); });
  await context.addCookies([{ name: 'sid', value: E2E_SESSION_TOKEN, url: baseURL, httpOnly: true, sameSite: 'Lax' }]);
  await page.goto('/dashboard.html');
  await expect(page.locator('.dash-main')).toBeVisible();
  await page.waitForFunction(() => window.google?.accounts?.id, null, { timeout: 10000 }).catch(() => {});

  await page.route('**/api/auth?action=logout', route => route.abort('internetdisconnected'));
  await page.locator('#accountMenuToggle').click();
  await page.locator('#signOutBtn').click();
  await expect.poll(() => dialogs.length).toBe(1);
  expect(dialogs[0]).toContain('לא התנתקת');
  await expect(page.locator('#accountMenuWrap')).toBeVisible();
  await expect(page.locator('#authGateView')).toBeHidden();

  await page.evaluate(() => openModal('staff'));
  await page.locator('#staffForm [name="name"]').fill(`E2E offline ${testInfo.project.name} ${Date.now()}`);
  await page.locator('#staffForm button[type="submit"]').click();
  await expect(page.locator('#inviteModal')).toBeVisible();
  await page.route('**/api/invites?action=revoke', route => route.abort('internetdisconnected'));
  await page.locator('#inviteRevokeBtn').click();
  await page.locator('#confirmOkBtn').click();
  await expect.poll(() => dialogs.length).toBe(2);
  await expect(page.locator('#inviteRevokeBtn')).toBeEnabled();
  await expect(page.locator('#inviteRevokeBtn')).toHaveText('ביטול הקישור');

  // Back online, the retry goes through.
  await page.unroute('**/api/invites?action=revoke');
  await page.locator('#inviteRevokeBtn').click();
  await page.locator('#confirmOkBtn').click();
  await expect(page.locator('#inviteRevokeBtn')).toHaveText('הקישור בוטל');
});

test('a late cancel response for an old invite leaves a newer invite link untouched', async ({ page, context, baseURL }, testInfo) => {
  await context.addCookies([{ name: 'sid', value: E2E_SESSION_TOKEN, url: baseURL, httpOnly: true, sameSite: 'Lax' }]);
  await page.goto('/dashboard.html');
  await expect(page.locator('.dash-main')).toBeVisible();
  const addInvitee = async label => {
    await page.evaluate(() => openModal('staff'));
    await page.locator('#staffForm [name="name"]').fill(`E2E ${label} ${testInfo.project.name} ${Date.now()}`);
    await page.locator('#staffForm button[type="submit"]').click();
    await expect(page.locator('#inviteModal')).toBeVisible();
    return page.locator('#inviteLinkInput').inputValue();
  };

  await addInvitee('first');
  let release;
  const held = new Promise(resolve => { release = resolve; });
  await page.route('**/api/invites?action=revoke', async route => { await held; await route.continue(); });
  await page.locator('#inviteRevokeBtn').click();
  await page.locator('#confirmOkBtn').click();
  // Close while the cancellation is still in flight, and invite someone else.
  await page.locator('#inviteModal [data-close]').click();
  const secondLink = await addInvitee('second');

  release();
  await page.waitForResponse('**/api/invites?action=revoke');
  await page.waitForTimeout(200);
  await expect(page.locator('#inviteLinkInput')).toHaveValue(secondLink);
  await expect(page.locator('#inviteRevokeBtn')).toHaveText('ביטול הקישור');
  await expect(page.locator('#inviteRevokeBtn')).toBeEnabled();
  await expect(page.locator('#inviteWhatsappBtn')).toBeVisible();
});
