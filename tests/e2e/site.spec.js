const { test, expect } = require('@playwright/test');
const AxeBuilder = require('@axe-core/playwright').default;
const jwt = require('jsonwebtoken');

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
  const session = jwt.sign({ userId: '30000000-0000-4000-8000-000000000001' }, process.env.SESSION_SECRET);
  await context.addCookies([{ name: 'session', value: session, url: baseURL, httpOnly: true, sameSite: 'Lax' }]);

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
  const session = jwt.sign({ userId: '30000000-0000-4000-8000-000000000001' }, process.env.SESSION_SECRET);
  await context.addCookies([{ name: 'session', value: session, url: baseURL, httpOnly: true, sameSite: 'Lax' }]);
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
  const session = jwt.sign({ userId: '30000000-0000-4000-8000-000000000001' }, process.env.SESSION_SECRET);
  await context.addCookies([{ name: 'session', value: session, url: baseURL, httpOnly: true, sameSite: 'Lax' }]);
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
  const session = jwt.sign({ userId: '30000000-0000-4000-8000-000000000001' }, process.env.SESSION_SECRET);
  await context.addCookies([{ name: 'session', value: session, url: baseURL, httpOnly: true, sameSite: 'Lax' }]);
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
  const session = jwt.sign(
    { userId: '30000000-0000-4000-8000-000000000001' },
    process.env.SESSION_SECRET
  );
  await context.addCookies([{
    name: 'session',
    value: session,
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

const signIn = (context, baseURL, userId = '30000000-0000-4000-8000-000000000001') => context.addCookies([{
  name: 'session', value: jwt.sign({ userId }, process.env.SESSION_SECRET), url: baseURL, httpOnly: true, sameSite: 'Lax'
}]);
// Stands in for Google's script, which the test decides when to load.
const FAKE_GOOGLE = `window.google = { accounts: { id: {
  initialize() { window.googleInitialized = true; }, disableAutoSelect() {},
  renderButton(el) { el.innerHTML = '<div style="width:200px;height:40px">Google</div>'; }
} } };`;

test('Google loading after the session check never replaces the account menu', async ({ page, context, baseURL }) => {
  await signIn(context, baseURL);
  await page.route('https://accounts.google.com/**', route => route.abort());
  await page.goto('/dashboard.html');
  await expect(page.locator('#accountMenuWrap')).toBeVisible();

  await page.evaluate(FAKE_GOOGLE);
  await page.waitForFunction(() => window.googleInitialized);
  await expect(page.locator('#googleSignInBtn')).toBeHidden();
  await page.locator('#accountMenuToggle').click();
  await page.locator('#settingsBtn').click();
  await expect(page.locator('#settingsModal')).toBeVisible();
});

test('signed-out visitors get the Google button, and signing out brings it back', async ({ page, context, baseURL }) => {
  await page.route('https://accounts.google.com/**', route => route.fulfill({ contentType: 'text/javascript', body: FAKE_GOOGLE }));
  await page.goto('/dashboard.html');
  await expect(page.locator('#googleSignInBtn')).toContainText('Google');
  await expect(page.locator('#accountMenuWrap')).toBeHidden();

  await signIn(context, baseURL);
  await page.reload();
  await expect(page.locator('#accountMenuWrap')).toBeVisible();
  await expect(page.locator('#googleSignInBtn')).toBeHidden();
  await page.locator('#accountMenuToggle').click();
  await page.locator('#signOutBtn').click();
  await expect(page.locator('#googleSignInBtn')).toContainText('Google');
});

test('a failed session check offers a retry instead of a sign-in', async ({ page, context, baseURL }) => {
  await signIn(context, baseURL);
  await page.route('**/api/me', route => route.fulfill({ status: 500, body: '' }));
  await page.goto('/dashboard.html');
  await expect(page.locator('#offlineView')).toBeVisible();
  await expect(page.locator('#authGateView')).toBeHidden();
  await expect(page.locator('#googleSignInBtn')).toBeHidden();
  await page.unroute('**/api/me');
  await page.locator('#offlineRetryBtn').click();
  await expect(page.locator('.dash-main')).toBeVisible();
  await expect(page.locator('#offlineView')).toBeHidden();
});

test('a pending ticket can be approved from the search results', async ({ page, context, baseURL }, testInfo) => {
  await signIn(context, baseURL, '30000000-0000-4000-8000-000000000002');
  await page.route('**/api/ticket-orders/*', route => route.request().method() === 'PATCH'
    ? route.fulfill({ json: { order: {}, tickets: [] } }) // keep the seeded order pending for the other project
    : route.continue());
  await page.goto('/dashboard.html');
  await page.locator('#ticketsNavBtn').click();
  await expect(page.locator('#ticketsOrdersList .ticket-swipe-pending')).toBeVisible();
  await page.locator('#ticketsSearchOpen').click();
  await page.locator('#ticketsOrdersSearch').fill('Pending Buyer');

  const row = page.locator('#ticketsSearchResultsList .ticket-swipe-pending');
  const box = await row.boundingBox();
  const y = box.y + box.height / 2;
  const x = box.x + box.width / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  if (testInfo.project.name === 'mobile-chromium') await page.mouse.move(x - 90, y);
  await page.mouse.up();
  await expect(row).toHaveClass(/is-open/);
  const approved = page.waitForRequest(request => request.method() === 'PATCH');
  await row.locator('[data-action="approve-order"]').click();
  expect((await approved).postDataJSON()).toEqual({ status: 'confirmed' });
});

test('a project page keeps dated comments, photos and files, and lists every file', async ({ page, context, baseURL }, testInfo) => {
  await signIn(context, baseURL);
  await page.goto('/dashboard.html');
  await page.locator('#bottomNav [data-page="jobs"]').click();
  await page.locator('#ongoingJobsList .job-card').filter({ hasText: 'E2E dateless project' }).locator('[data-action="open-project"]').click();
  await expect(page.locator('#projectPage')).toBeVisible();
  await expect(page.locator('#projectTitle')).toHaveText('E2E dateless project');
  await expect(page.locator('#projectPlan')).toContainText('תזכורות');

  if (testInfo.project.name === 'chromium') {
    // The desktop side menu must not cover the page.
    const [content, menu] = await Promise.all([page.locator('.project-columns').boundingBox(), page.locator('#bottomNav').boundingBox()]);
    expect(content.x + content.width).toBeLessThanOrEqual(menu.x);
  }

  const form = page.locator('#jobUpdateForm');
  const comment = `<b>שכבה ראשונה</b> ${testInfo.project.name}`;
  await form.locator('textarea').fill(comment);
  // Photos and files are picked separately and add up; one can be taken off again.
  await form.locator('input[type="file"]').nth(1).setInputFiles([
    { name: 'plan.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4') },
    { name: 'mistake.txt', mimeType: 'text/plain', buffer: Buffer.from('x') }
  ]);
  await form.locator('input[type="file"]').nth(0).setInputFiles({ name: 'site.png', mimeType: 'image/png', buffer: await page.screenshot() });
  await form.locator('li').filter({ hasText: 'mistake.txt' }).locator('button').click();
  await expect(form.locator('li')).toHaveCount(2);
  await form.locator('[type="submit"]').click();

  const log = page.locator('#jobUpdatesList .job-update');
  const withComment = log.filter({ hasText: comment });
  await expect(withComment).toContainText('plan.pdf');
  await expect(withComment).toContainText('E2E Test User');
  await expect(withComment.locator('time')).toHaveText(/\d{2}\.\d{2}\.\d{4}, \d{2}:\d{2}/);
  await expect(form.locator('textarea')).toHaveValue('');
  await expect(log.filter({ hasText: 'mistake.txt' })).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  await page.locator('#projectFilesBtn').click();
  const image = page.locator('#jobFilesList .job-update').filter({ hasText: 'site.jpg' }).first();
  await image.locator('.job-update-file').click();
  await expect(image.locator('img')).toBeVisible();
  await page.locator('#jobFilesModal [data-close]').click();

  // An unsupported file is refused before anything is sent.
  let message = '';
  page.once('dialog', dialog => { message = dialog.message(); dialog.dismiss(); });
  await form.locator('input[type="file"]').nth(1).setInputFiles({ name: 'page.html', mimeType: 'text/html', buffer: Buffer.from('<b>') });
  await form.locator('[type="submit"]').click();
  await expect.poll(() => message).toContain('page.html');

  await withComment.locator('[data-action="delete-update"]').click();
  await page.locator('#confirmOkBtn').click();
  await expect(withComment).toHaveCount(0);

  await page.locator('#projectBackBtn').click();
  await expect(page.locator('#jobsPage')).toBeVisible();
});

test('a file can be added straight from a project card, also on a completed project', async ({ page, context, baseURL }, testInfo) => {
  await signIn(context, baseURL);
  await page.goto('/dashboard.html');
  await page.locator('#bottomNav [data-page="jobs"]').click();
  await page.locator('#doneJobsToggle').click();
  const row = page.locator('.done-job-row').filter({ hasText: 'E2E dated completed project' });
  for (const [target, name] of [[page.locator('#ongoingJobsList .job-card').filter({ hasText: 'E2E dateless project' }), 'quick'], [row, 'done']]) {
    await target.locator('[data-action="add-file"]').click();
    const form = page.locator('#addFileForm');
    await form.locator('input[type="file"]').nth(1).setInputFiles({ name: `${name}-${testInfo.project.name}.txt`, mimeType: 'text/plain', buffer: Buffer.from('ok') });
    await form.locator('[type="submit"]').click(); // no comment: it's optional
    await expect(page.locator('#addFileModal')).toBeHidden();
  }
  await row.locator('[data-action="open-project"]').click();
  await expect(page.locator('#jobUpdatesList')).toContainText(`done-${testInfo.project.name}.txt`);
  await expect(page.locator('#jobUpdatesList')).not.toContainText('quick-');
  await expect(page.locator('#projectPage [data-action="undo"]')).toBeVisible();
});
