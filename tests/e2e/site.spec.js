const { test, expect } = require('@playwright/test');
const AxeBuilder = require('@axe-core/playwright').default;
const jwt = require('jsonwebtoken');
const { Pool } = require('pg');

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

// Sheets spring into place. Measuring one on its way gives a spot it has left by the time a finger lands.
async function settledBox(sheet, target) {
  await expect(sheet).toBeVisible();
  await sheet.evaluate(el => Promise.all(el.getAnimations().map(animation => animation.finished)));
  return target.boundingBox();
}

// A real finger: the page gets touch and pointer events, and the browser may scroll with it.
async function swipe(page, [x1, y1], [x2, y2], { midway } = {}) {
  const client = await page.context().newCDPSession(page);
  const touch = (type, points) => client.send('Input.dispatchTouchEvent', { type, touchPoints: points });
  await touch('touchStart', [{ x: x1, y: y1 }]);
  for (let step = 1; step <= 10; step++) {
    await touch('touchMove', [{ x: x1 + (x2 - x1) * step / 10, y: y1 + (y2 - y1) * step / 10 }]);
    await page.waitForTimeout(16);
    if (step === 4) await midway?.();
  }
  await touch('touchEnd', []);
  await client.detach();
}

// Animations and scroll-reveal would otherwise make axe measure half-faded text.
async function prepareForA11yAudit(page) {
  await page.addStyleTag({
    content: '*, *::before, *::after { animation: none !important; transition: none !important; } .reveal { opacity: 1 !important; transform: none !important; }'
  });
  await page.locator('.reveal').evaluateAll(elements => elements.forEach(element => element.classList.add('is-visible')));
}

// axe measures the inside of a letter and not the line around it. Lettering drawn only as an outline has the background's color inside, and
// its line is the text color, whose contrast tests/unit/event-pages.test.js checks. The strips' repeats are hidden from screen readers.
async function severeA11yViolations(page, label, { only, skip } = {}) {
  // What's still fading in is measured only once it's there. Strips and patterns never stop, and don't change any color.
  await page.waitForFunction(() => document.getAnimations().every(a => a.playState !== 'running' || a.effect.getTiming().iterations === Infinity));
  const axe = new AxeBuilder({ page });
  if (only) axe.include(only);
  if (skip) axe.exclude(skip);
  const { violations } = await axe
    .exclude('.t-outline > h2').exclude('.echo-top').exclude('.echo-end').exclude('.window')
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
    const quickAddColor = 'rgb(255, 255, 255)'; // on the gradient, in both themes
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

  // The project keeps the approved quote: a comment with its description, and the PDF.
  const { job } = await response.json();
  await page.locator('#bottomNav [data-page="jobs"]').click();
  await page.locator(`.job-card[data-id="${job.id}"] [data-action="open-project"]`).click();
  const entry = page.locator('#jobUpdatesList .job-update');
  await expect(entry).toHaveCount(1);
  await expect(entry).toContainText('הצעת המחיר אושרה: E2E quote with bad job date');
  await expect(entry).toContainText('Two coats in the living room');
  await expect(entry.locator('.job-update-file')).toContainText('.pdf');
  const { updates } = await (await page.request.get(`/api/job-updates?jobId=${job.id}`)).json();
  const { update } = await (await page.request.get(`/api/job-updates/${updates[0].id}`)).json();
  expect(Buffer.from(update.fileDataUrl.split(',')[1], 'base64').subarray(0, 5).toString()).toBe('%PDF-');
  expect(update.fileSize).toBeGreaterThan(5000);
});

test('a quote stays in the list when it could not be saved to its project', async ({ page, context, baseURL }, testInfo) => {
  await signIn(context, baseURL);
  const title = `E2E unsaved quote ${testInfo.project.name}`;
  await page.request.post('/api/quotes', { data: { title, lines: [{ text: 'Paint', qty: 1, price: 100 }] } });
  await page.route('**/api/job-updates', route => route.fulfill({ status: 500, json: {} }));
  let message = '';
  page.on('dialog', dialog => { message = dialog.message(); dialog.dismiss(); });
  await page.goto('/dashboard.html');
  await page.locator('#bottomNav [data-page="quotes"]').click();
  const card = page.locator('#quotesList .quote-card').filter({ hasText: title });
  await card.locator('[data-action="approve"]').click();
  await page.locator('#confirmOkBtn').click();
  await expect.poll(() => message, { timeout: 15_000 }).toContain('הפרויקט נוצר'); // making the PDF takes a while
  await expect(card).toHaveCount(1);
});

test('projects can be searched by name, client and phone number', async ({ page, context, baseURL }, testInfo) => {
  await signIn(context, baseURL);
  const tag = testInfo.project.name;
  const phone = tag === 'chromium' ? ['052-111 2233', '+972521112233'] : ['+972 54-999-8877', '0549998877'];
  const title = `E2E Search ${tag}`;
  await page.request.post('/api/jobs', { data: { title, contactName: `Client of ${tag}`, contactPhone: phone[0], date: '2099-01-01' } });
  await page.goto('/dashboard.html');
  await page.locator('#bottomNav [data-page="jobs"]').click();
  const search = page.locator('#jobsSearch');
  const cards = page.locator('#jobsPage .job-card');
  for (const text of [`search ${tag}`, `client OF ${tag}`, phone[1], phone[1].slice(-7)]) {
    await search.fill(text);
    await expect(cards).toHaveCount(1);
    await expect(cards).toContainText(title);
  }
  // Finished projects show up without opening their list first.
  await search.fill('dated completed');
  await expect(page.locator('.done-job-row').filter({ hasText: 'E2E dated completed project' })).toBeVisible();
  await expect(page.locator('#ongoingJobsGroup')).toBeHidden();
  await search.fill('nothing like this');
  await expect(page.locator('#jobsSearchEmpty')).toBeVisible();
  await search.fill('');
  await expect(page.locator('#ongoingJobsGroup')).toBeVisible();
  await expect(page.locator('#doneJobsList')).toBeHidden();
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
  await expect(page.locator('#jobSubmitBtn')).toHaveCSS('color', 'rgb(255, 255, 255)');
  await page.locator('#jobSubmitBtn').hover();
  await expect(page.locator('#jobSubmitBtn')).toHaveCSS('color', 'rgb(255, 255, 255)');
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

  // The staff page opens from this menu, right under settings.
  await page.keyboard.press('Escape');
  await expect(page.locator('#bottomNav [data-page="staff"]')).toHaveCount(0);
  await page.locator('#accountMenuToggle').click();
  expect(await page.locator('#settingsBtn + button').getAttribute('id')).toBe('staffPageBtn');
  await page.locator('#staffPageBtn').click();
  await expect(page.locator('.page[data-page="staff"]')).toBeVisible();
  await expect(page.locator('#accountDropdown')).toBeHidden();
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
  await expect(page.locator('#ticketsOrdersList [data-status="pending"]')).toBeVisible();
  await page.locator('#ticketsSearchOpen').click();
  await page.locator('#ticketsOrdersSearch').fill('Pending Buyer');

  // It slides: on a phone with a finger to the left, on a computer with a click.
  const row = page.locator('#ticketsSearchResultsList .ticket-swipe-pending');
  const box = await settledBox(page.locator('#ticketSearchModal'), row);
  const x = box.x + box.width * 0.6;
  const y = box.y + 14;
  if (testInfo.project.name === 'mobile-chromium') {
    await swipe(page, [x, y], [x - 90, y]);
  } else {
    await page.mouse.click(x, y);
  }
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
  await expect(page.locator('#jobFilesList')).toContainText('plan.pdf');
  await expect(page.locator('#galleryPhotos img').first()).toBeVisible();
  await page.locator('#jobFilesModal [data-close]').click();
  // A photo in the log opens straight in the preview.
  await log.filter({ hasText: 'site.jpg' }).first().locator('.job-update-file').click();
  await expect(page.locator('#galleryInfo')).toContainText('site.jpg');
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
    await target.locator('[data-action="open-files"]').click();
    await page.locator('#galleryAddBtn').click();
    const form = page.locator('#addFileForm');
    await form.locator('input[type="file"]').nth(1).setInputFiles({ name: `${name}-${testInfo.project.name}.txt`, mimeType: 'text/plain', buffer: Buffer.from('ok') });
    await form.locator('[type="submit"]').click(); // no comment: it's optional
    await expect(page.locator('#jobFilesList')).toContainText(`${name}-${testInfo.project.name}.txt`); // back in the gallery
    await page.locator('#jobFilesModal [data-close]').click();
  }
  await row.locator('[data-action="open-project"]').click();
  await expect(page.locator('#jobUpdatesList')).toContainText(`done-${testInfo.project.name}.txt`);
  await expect(page.locator('#jobUpdatesList')).not.toContainText('quick-');
  await expect(page.locator('#projectPage [data-action="undo"]')).toBeVisible();
});

test('the file icon opens a gallery with a photo preview and its details', async ({ page, context, baseURL }, testInfo) => {
  await signIn(context, baseURL);
  await page.goto('/dashboard.html');
  // A project of its own, since both browsers share the seeded business.
  const title = `E2E gallery ${testInfo.project.name} ${Date.now()}`;
  const created = await page.request.post('/api/jobs', { data: { title, date: '2099-01-01' } });
  const { job } = await created.json();
  await page.reload();
  await page.locator('#bottomNav [data-page="jobs"]').click();
  await page.locator(`.job-card[data-id="${job.id}"] [data-action="open-files"]`).click();
  await expect(page.locator('#jobFilesStatus')).toHaveText('אין עדיין תמונות או קבצים.');

  const photo = await page.screenshot();
  for (const [name, note] of [['before.png', '<i>לפני</i>'], ['after.png', 'אחרי']]) {
    await page.locator('#galleryAddBtn').click();
    await page.locator('#addFileForm input[type="file"]').first().setInputFiles({ name, mimeType: 'image/png', buffer: photo });
    await page.locator('#addFileForm textarea').fill(note);
    await page.locator('#addFileForm [type="submit"]').click();
    await expect(page.locator('#jobFilesModal')).toBeVisible();
  }
  const tiles = page.locator('#galleryPhotos .gallery-tile');
  await expect(tiles).toHaveCount(2);
  const image = page.locator('#galleryImage');
  const info = page.locator('#galleryInfo');
  const imageWidth = () => image.evaluate(img => img.naturalWidth);

  await tiles.first().click(); // newest first
  await expect(info).toContainText('אחרי');
  await expect(info).toContainText('E2E Test User');
  await expect(info.locator('time')).toHaveText(/\d{2}\.\d{2}\.\d{4}, \d{2}:\d{2}/);
  await expect.poll(imageWidth).toBeGreaterThan(320); // the full photo replaced the small copy
  await expect(page.locator('#galleryPrevBtn')).toBeHidden();
  await page.locator('#galleryNextBtn').click();
  await expect(info).toContainText('<i>לפני</i>');
  await page.keyboard.press('ArrowRight');
  await expect(info).toContainText('after.jpg');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  // Deleting returns to the thumbnails, and Escape leaves the preview before the gallery.
  await info.locator('[data-action="delete-photo"]').click();
  await page.locator('#confirmOkBtn').click();
  await expect(tiles).toHaveCount(1);
  await tiles.first().click();
  await page.keyboard.press('Escape');
  await expect(tiles).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#jobFilesModal')).toBeHidden();
});

test('the inbox answers a customer, keeps notes apart and warns before a doubtful resend', async ({ page, context, baseURL }, testInfo) => {
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  const mobile = testInfo.project.name === 'mobile-chromium';
  // Checked at several points: each shows text on a different background.
  const checkA11y = async label => {
    await prepareForA11yAudit(page);
    const severe = [];
    for (const theme of ['dark', 'light']) {
      await page.evaluate(value => { document.documentElement.dataset.theme = value; }, theme);
      severe.push(...await severeA11yViolations(page, `${label}, ${theme} theme`));
    }
    expect(severe).toEqual([]);
  };
  const customer = `<b>דנה</b> ${testInfo.project.name}`;
  const phone = mobile ? '050-1110002' : '050-1110001';
  await signIn(context, baseURL);
  await page.goto('/dashboard.html');
  await page.locator('#messagesNavBtn').click();

  await page.locator('#testMessageBtn').click();
  await page.locator('#testMessageForm [name="name"]').fill(customer);
  await page.locator('#testMessageForm [name="phone"]').fill(phone);
  await page.locator('#testMessageForm [name="text"]').fill('אפשר הצעת מחיר?');
  await page.locator('#testMessageSend').click();
  await expect(page.locator('#testMessageModal')).toBeHidden();

  await page.locator('#inboxSearch').fill(phone);
  const row = page.locator('.inbox-row');
  await expect(row).toHaveCount(1);
  await expect(row).toContainText(customer);
  await expect(row.locator('.inbox-count')).toHaveText('1');
  await expect(page.locator('#messagesNavBadge')).toBeVisible();
  await row.click();
  await expect(page.locator('.chat-msg-in')).toContainText('אפשר הצעת מחיר?');
  if (mobile) await expect(page.locator('#inboxList')).toBeHidden();
  expect((await page.locator('#replyInput').boundingBox()).height).toBeGreaterThanOrEqual(42);
  await checkA11y('waiting conversation');

  // Take it, reply and see it sent.
  await page.locator('#chatTakeBtn').click();
  await expect(page.locator('#chatTakeBtn')).toBeHidden();
  await expect(page.locator('#chatAssignee')).toHaveValue('30000000-0000-4000-8000-000000000001');
  await page.locator('#replyInput').fill('בטח, מתי נוח?');
  await page.locator('#replySend').click();
  await expect(page.locator('.chat-msg-out')).toContainText('נשלחה');
  await expect(page.locator('#replyInput')).toHaveValue('');

  // A note is its own form, and an unsent reply survives writing one.
  await page.locator('#replyInput').fill('טיוטה');
  await page.locator('#noteOpenBtn').click();
  await expect(page.locator('#replyForm')).toBeHidden();
  await page.locator('#noteInput').fill('לקוחה חוזרת');
  await checkA11y('writing a note');
  await page.locator('#noteSave').click();
  await expect(page.locator('.chat-note')).toContainText('לקוחה חוזרת');
  await expect(page.locator('.chat-msg-out')).toHaveCount(1);
  await expect(page.locator('#replyInput')).toHaveValue('טיוטה');

  // It may have arrived, so sending it again takes a yes.
  await page.locator('#replyInput').fill('הודעה #timeout');
  await page.locator('#replySend').click();
  const doubtful = page.locator('.chat-msg-out').filter({ hasText: '#timeout' });
  await expect(doubtful).toContainText('לא ברור אם נשלחה');
  await doubtful.locator('[data-action="resend"]').click();
  await expect(page.locator('#confirmMessage')).toContainText('ייתכן שההודעה כבר הגיעה');
  await page.locator('#confirmCancelBtn').click();

  // Something new arrived that this screen hasn't shown yet.
  await page.route('**/api/messages', route => route.fulfill({ status: 409, json: { reason: 'new_messages' } }));
  await page.locator('#replyInput').fill('תשובה שנייה');
  await page.locator('#replySend').click();
  await expect(page.locator('#chatNotice')).toContainText('הגיעה הודעה חדשה');
  await expect(page.locator('#replyInput')).toHaveValue('תשובה שנייה');
  await page.unroute('**/api/messages');

  await page.locator('#chatNameBtn').click();
  await checkA11y('notice, failed message and customer details');
  await page.locator('#customerForm [name="email"]').fill('dana@example.test');
  await page.locator('#customerSave').click();
  await expect(page.locator('#customerForm')).toBeHidden();

  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.locator('#chatStatusBtn').click();
  await expect(page.locator('#replyInput')).toBeDisabled();
  await expect(page.locator('#chatProblem')).toContainText('השיחה סגורה');
  await checkA11y('closed conversation');
  if (mobile) {
    await page.locator('#chatBackBtn').click();
    await checkA11y('conversation list');
  }
  await expect(page.locator('.inbox-row')).toHaveCount(0);
  await page.locator('#inboxFilters [data-filter="closed"]').click();
  await expect(page.locator('.inbox-row')).toHaveCount(1);
  expect(pageErrors).toEqual([]);
});

test('businesses without messaging see no inbox, even if it was the last page open', async ({ page, context, baseURL }) => {
  await signIn(context, baseURL, '30000000-0000-4000-8000-000000000002');
  const requests = [];
  page.on('request', request => { if (request.url().includes('/api/conversations')) requests.push(request.url()); });
  await page.addInitScript(() => localStorage.setItem('tzviaBenoamDashboard_page', 'messages'));
  await page.goto('/dashboard.html');
  await expect(page.locator('#homePage')).toBeVisible();
  await expect(page.locator('#messagesNavBtn')).toBeHidden();
  expect(requests).toEqual([]);
});

test('the reply bar stays whole and in view on every screen size', async ({ page, context, baseURL }, testInfo) => {
  test.skip(testInfo.project.name !== 'chromium', 'sets its own screen sizes');
  await signIn(context, baseURL);
  await page.goto('/dashboard.html');
  await page.evaluate(() => fetch('/api/test-channel', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'message', name: 'מסכים', phone: '0501110003', text: 'שלום' })
  }));
  await page.locator('#messagesNavBtn').click();
  await page.locator('#inboxSearch').fill('0501110003');
  // By name: tests run side by side, and their conversations show until the search takes effect.
  await page.locator('.inbox-row').filter({ hasText: 'מסכים' }).click();
  await expect(page.locator('.chat-msg-in').last()).toBeVisible();

  // Small phones to desktops, a phone held sideways, and one with its keyboard open.
  const sizes = [[320, 568], [360, 640], [390, 844], [430, 932], [390, 420], [667, 375], [844, 390], [768, 1024], [1024, 768], [1440, 900]];
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height });
    for (const typing of [false, true]) {
      if (typing) await page.locator('#replyInput').focus();
      else await page.locator('#replyInput').blur();
      const seen = await page.evaluate(() => {
        const box = id => document.getElementById(id).getBoundingClientRect();
        const clear = id => { // nothing covers it and it isn't cut off
          const { left, right, top, bottom } = box(id);
          return [[left + 3, top + 12], [right - 3, bottom - 12]].every(([x, y]) => document.elementFromPoint(x, y)?.closest(`#${id}`));
        };
        return {
          input: clear('replyInput') && box('replyInput').height >= 42 && box('replyInput').width >= 130,
          send: clear('replySend'), close: clear('chatStatusBtn'), take: clear('chatTakeBtn'),
          messages: box('chatLog').height >= 60,
          noSideScroll: document.documentElement.scrollWidth <= window.innerWidth
        };
      });
      expect(seen, `${width}x${height}${typing ? ' while typing' : ''}`)
        .toEqual({ input: true, send: true, close: true, take: true, messages: true, noSideScroll: true });
    }
  }

  await page.setViewportSize({ width: 390, height: 420 });
  await page.locator('#replyInput').fill('נשלח מהטלפון');
  await page.locator('#replySend').click();
  await expect(page.locator('.chat-msg-out').last()).toContainText('נשלח מהטלפון');
  await expect(page.locator('#replyInput')).toBeFocused();
});

test('the home page opens with today, and every number there leads somewhere', async ({ page, context, baseURL }) => {
  await signIn(context, baseURL);
  await page.goto('/dashboard.html');
  await expect(page.locator('#todayDay')).toHaveText(String(new Date().getDate()));
  await expect(page.locator('#todayJobs')).toContainText('E2E dateless project'); // in progress
  await page.locator('#todayJobs [data-open-job]').filter({ hasText: 'E2E dateless project' }).click();
  await expect(page.locator('#projectTitle')).toHaveText('E2E dateless project');
});

// Every way to add something must exist under the name the instructions use.
test('empty lists point at a button that is really there', async ({ page, context, baseURL }) => {
  await signIn(context, baseURL);
  await page.goto('/dashboard.html');
  await expect(page.locator('#homePage')).toBeVisible();
  const missing = await page.evaluate(() => [...document.querySelectorAll('.empty-state .needs-edit, .empty-state .needs-admin')].flatMap(hint => {
    const [, name] = /"([^"]+)"/.exec(hint.textContent) || [];
    const pageEl = hint.closest('.page');
    return [...pageEl.querySelectorAll('.add-btn')].some(btn => btn.textContent.trim() === name && !btn.hidden) ? [] : [hint.textContent];
  }));
  expect(missing).toEqual([]);
});

test('a tap on a date low on the screen opens the picker, and the date shows as people write it', async ({ page, context, baseURL }) => {
  await signIn(context, baseURL);
  await page.goto('/dashboard.html');
  await expect(page.locator('#homePage')).toBeVisible();
  await page.evaluate(() => openAddQuoteModal());
  const date = page.locator('#quoteForm [name="jobDate"]');
  await date.click();
  const picker = page.locator('.date-picker-pop');
  await expect(picker).toBeVisible();
  const day = await picker.locator('.cal-day[data-date$="-15"]').getAttribute('data-date');
  await picker.locator('.cal-day[data-date$="-15"]').click();
  await expect(picker).toBeHidden();
  expect(await page.evaluate(() => new FormData(document.getElementById('quoteForm')).get('jobDate'))).toBe(day);
  await expect(page.locator('#quoteForm .date-field-wrap').nth(1).locator('.date-field-text')).toHaveText(day.split('-').reverse().join('.'));
});

test('text on every screen has enough contrast, in both themes', async ({ page, context, baseURL }) => {
  test.setTimeout(90_000);
  await signIn(context, baseURL);
  await page.request.post('/api/tasks', { data: { text: 'E2E contrast task', dueDate: '2020-01-01' } });
  await page.request.post('/api/expenses', { data: { description: 'E2E contrast expense', amount: 10, date: '2026-01-01' } });
  const weak = [];
  for (const theme of ['light', 'dark']) {
    await page.goto('/dashboard.html');
    await expect(page.locator('#bottomNav')).toBeVisible();
    await prepareForA11yAudit(page);
    await page.evaluate(value => { document.documentElement.dataset.theme = value; }, theme);
    for (const name of ['home', 'jobs', 'quotes', 'messages', 'staff', 'finance', 'hours', 'tickets']) {
      await page.evaluate(value => showPage(value), name);
      await expect(page.locator(`.page[data-page="${name}"]`)).toBeVisible();
      weak.push(...(await severeA11yViolations(page, `${name}, ${theme}`)).filter(v => v.id === 'color-contrast'));
    }
    for (const name of await page.evaluate(() => Object.keys(modals))) {
      await page.evaluate(value => openModal(value), name);
      weak.push(...(await severeA11yViolations(page, `${name} dialog, ${theme}`)).filter(v => v.id === 'color-contrast'));
    }
  }
  expect(weak).toEqual([]);
});

test('waiting-message numbers line up in one column at the far end', async ({ page, context, baseURL }) => {
  await signIn(context, baseURL);
  await page.goto('/dashboard.html');
  await expect(page.locator('#homePage')).toBeVisible();
  // The rows' own markup, with names and counts of very different lengths.
  const places = await page.evaluate(() => {
    showPage('messages');
    const list = document.getElementById('inboxList');
    list.innerHTML = [['דן', 1], ['שם ארוך מאוד של חברת ניהול ואחזקת מבנים בצפון', 128], ['אורי', 12]].map(([name, count]) => `
      <button type="button" class="inbox-row is-waiting">
        <span class="inbox-row-main"><strong>${name}</strong><span class="inbox-row-text">הודעה</span><span class="inbox-row-who">לא משויך</span></span>
        <span class="inbox-row-end"><time>22:15</time><span class="inbox-count">${count}</span></span>
      </button>`).join('');
    const listLeft = list.getBoundingClientRect().left;
    return [...list.querySelectorAll('.inbox-count')].map(el => {
      const { left, width } = el.getBoundingClientRect();
      return { fromEnd: Math.round(left - listLeft), width: Math.round(width), fits: el.scrollWidth <= el.clientWidth };
    });
  });
  expect(new Set(places.map(p => `${p.fromEnd}/${p.width}`)).size).toBe(1);
  expect(places[0].fromEnd).toBeLessThan(40);
  expect(places.every(p => p.fits)).toBe(true);
});

test('swiping moves between tabs, along the menu, and out of projects, chats and forms', async ({ page, context, baseURL }, testInfo) => {
  test.skip(testInfo.project.name !== 'mobile-chromium', 'needs a touch screen');
  test.setTimeout(90_000);
  await signIn(context, baseURL);
  await page.goto('/dashboard.html');
  const active = page.locator('#bottomNav .active');
  const { width, height } = page.viewportSize();
  const mid = height * 0.55;
  const right = () => swipe(page, [width * 0.2, mid], [width * 0.75, mid]);
  const left = () => swipe(page, [width * 0.8, mid], [width * 0.25, mid]);
  await expect(active).toHaveAttribute('data-page', 'home');

  // Right-to-left: the next tab is on the left, so it's pulled in by moving right.
  await right();
  await expect(active).toHaveAttribute('data-page', 'jobs');
  await left();
  await expect(active).toHaveAttribute('data-page', 'home');
  await left(); // nothing before the first tab
  await swipe(page, [width * 0.3, mid], [width * 0.36, mid]); // too short
  await swipe(page, [width / 2, height * 0.7], [width / 2 + 20, height * 0.3]); // scrolling
  await expect(active).toHaveAttribute('data-page', 'home');
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(50);
  await expect(page.locator('#homePage')).toHaveCSS('transform', 'none');

  // Also when what's under the finger is redrawn on the way, as a refreshing list does.
  await page.evaluate(() => { scrollTo(0, 0); document.getElementById('homePage').insertAdjacentHTML('beforeend', '<div id="redrawn" style="position:fixed;inset:0"></div>'); });
  await swipe(page, [width * 0.2, mid], [width * 0.75, mid], { midway: () => page.evaluate(() => document.getElementById('redrawn').remove()) });
  await expect(active).toHaveAttribute('data-page', 'jobs');
  await expect(page.locator('#jobsPage')).toHaveCSS('transform', 'none');
  await left();
  await expect(active).toHaveAttribute('data-page', 'home');

  // Along the menu itself.
  const at = async name => { const b = await page.locator(`#bottomNav [data-page="${name}"]`).boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
  await swipe(page, await at('home'), await at('finance'));
  await expect(active).toHaveAttribute('data-page', 'finance');
  await swipe(page, await at('finance'), await at('jobs'));
  await expect(active).toHaveAttribute('data-page', 'jobs');

  // From an almost empty page all the way to the last tab, starting below everything on it.
  const low = height * 0.8;
  await page.locator('#bottomNav [data-page="quotes"]').click();
  await page.evaluate(() => { document.getElementById('quotesList').innerHTML = ''; });
  await swipe(page, [width * 0.2, low], [width * 0.75, low], {
    midway: async () => { // the next page is already coming in, and the screen hasn't grown to fit it
      await page.waitForTimeout(100);
      await expect(page.locator('.page[data-page="finance"]')).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    }
  });
  await expect(active).toHaveAttribute('data-page', 'finance');
  await expect(page.locator('#quotesPage')).toBeHidden();
  await expect(page.locator('.is-beside, .is-swiping, .is-dragging')).toHaveCount(0);
  await page.locator('#bottomNav [data-page="jobs"]').click();

  // A project closes by a swipe either way, and by the phone's back button.
  const open = () => page.locator('#ongoingJobsList .job-card').filter({ hasText: 'E2E dateless project' }).locator('[data-action="open-project"]').click();
  for (const leave of [right, left, () => page.goBack()]) {
    await open();
    await expect(page.locator('#projectTitle')).toHaveText('E2E dateless project');
    await leave();
    await expect(page.locator('#jobsPage')).toBeVisible();
    await expect(page.locator('#projectPage')).toBeHidden();
  }

  // A chat goes back to the list.
  await page.evaluate(() => fetch('/api/test-channel', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'message', name: 'החלקה', phone: '0501110077', text: 'שלום' })
  }));
  await page.locator('#messagesNavBtn').click();
  await page.locator('#inboxSearch').fill('0501110077');
  for (const leave of [left, () => page.goBack()]) {
    await page.locator('.inbox-row').filter({ hasText: 'החלקה' }).click();
    await expect(page.locator('.chat-msg-in').last()).toBeVisible();
    await leave();
    await expect(page.locator('.inbox-row').filter({ hasText: 'החלקה' })).toBeVisible();
    await expect(page.locator('#chatBody')).toBeHidden();
  }

  // An empty form can be pulled down; one with something typed in asks first.
  await page.locator('#bottomNav [data-page="quotes"]').click();
  const form = page.locator('#quoteModal');
  const head = async () => { const b = await settledBox(form, form.locator('.modal-head')); return [b.x + b.width / 2, b.y + b.height / 2]; };
  await page.locator('#openAddQuoteBtn').click();
  let [x, y] = await head();
  await swipe(page, [x, y], [x, y + 260]);
  await expect(form).toBeHidden();
  await page.locator('#openAddQuoteBtn').click();
  await form.locator('[name="title"]').fill('לא לאבד');
  [x, y] = await head();
  await swipe(page, [x, y], [x, y + 260]);
  await expect(page.locator('#confirmTitle')).toHaveText('לצאת בלי לשמור?');
  await page.locator('#confirmCancelBtn').click();
  await expect(form.locator('[name="title"]')).toHaveValue('לא לאבד');
  await page.goBack();
  await page.locator('#confirmOkBtn').click();
  await expect(form).toBeHidden();
});

test('a quote line keeps its description, quantity and price on one row on every phone', async ({ page, context, baseURL }, testInfo) => {
  test.skip(testInfo.project.name !== 'mobile-chromium', 'sets its own screen sizes');
  await signIn(context, baseURL);
  await page.goto('/dashboard.html');
  await expect(page.locator('#bottomNav')).toBeVisible();
  await page.evaluate(() => openAddQuoteModal());
  for (const width of [320, 360, 390, 430, 440]) {
    await page.setViewportSize({ width, height: 844 });
    const row = await page.locator('.quote-line-row').first().evaluate(el => {
      const boxes = ['text', 'qty', 'price', 'remove'].map(name => el.querySelector(`.quote-line-${name}`).getBoundingClientRect());
      const middles = boxes.map(box => Math.round(box.top + box.height / 2));
      return { oneLine: Math.max(...middles) - Math.min(...middles) <= 2, text: boxes[0].width, fits: el.scrollWidth <= el.clientWidth };
    });
    expect(row, `${width}px`).toMatchObject({ oneLine: true, fits: true });
    expect(row.text, `${width}px`).toBeGreaterThan(75);
  }
});

test('every tab can be reached by swiping in both kinds of business, also right after switching', async ({ page, context, baseURL }, testInfo) => {
  test.skip(testInfo.project.name !== 'mobile-chromium', 'needs a touch screen');
  test.setTimeout(90_000);
  const kinds = [
    // The remembered page is one the other kind of business has and this one doesn't.
    { user: '30000000-0000-4000-8000-000000000001', remembered: 'tickets', tabs: ['home', 'jobs', 'messages', 'quotes', 'finance'] },
    { user: '30000000-0000-4000-8000-000000000002', remembered: 'quotes', tabs: ['home', 'jobs', 'tickets', 'finance'] }
  ];
  for (const { user, remembered, tabs } of kinds) {
    await signIn(context, baseURL, user);
    await page.goto('/dashboard.html');
    await expect(page.locator('#bottomNav')).toBeVisible();
    await page.evaluate(name => localStorage.setItem('tzviaBenoamDashboard_page', name), remembered);
    await page.reload();
    await expect(page.locator('#homePage')).toBeVisible();
    await expect.poll(() => page.locator('.bottom-nav-btn').evaluateAll(all => all.filter(b => b.offsetWidth).map(b => b.dataset.page))).toEqual(tabs);

    const { width, height } = page.viewportSize();
    const y = height * 0.6;
    const arrived = async name => {
      await expect(page.locator('#bottomNav .active')).toHaveAttribute('data-page', name);
      await expect(page.locator('.is-swiping')).toHaveCount(0);
      // The highlight ends exactly on the tab.
      await expect.poll(() => page.evaluate(() => {
        const [thumb, tab] = ['.glide', '.active'].map(sel => document.querySelector(`#bottomNav ${sel}`).getBoundingClientRect());
        return Math.abs(thumb.left - tab.left) + Math.abs(thumb.width - tab.width) < 2;
      })).toBe(true);
    };
    for (const name of tabs.slice(1)) { await swipe(page, [width * 0.2, y], [width * 0.75, y]); await arrived(name); }
    for (const name of tabs.slice(0, -1).reverse()) { await swipe(page, [width * 0.8, y], [width * 0.25, y]); await arrived(name); }
  }
});

test('an event gets its own page, where tickets are ordered, approved and shown', async ({ page, context, baseURL, browser }) => {
  test.setTimeout(240_000); // the longest test: GitHub's machines have no graphics card and draw the live backgrounds slowly. Each step still has its own limit
  const errors = [];
  const title = `E2E night ${Date.now()}`;
  // Without templates of the admin's test, which runs beside this one: a new page could be built from one of them.
  await page.route('**/api/event-pages', async route => { if (route.request().method() !== 'GET') return route.fallback(); const response = await route.fetch(), body = await response.json(); return route.fulfill({ response, json: { ...body, templates: [] } }); });
  // Three of the styles that are no longer offered are offered here, because pages that wear them must keep working in the editor.
  await context.route('**/js/event-render.js*', async route => { const response = await route.fetch(); return route.fulfill({ response, body: (await response.text()).replace(/(\n    (?:plain|tape|liquid): \{) old: true,/g, '$1') }); });
  await signIn(context, baseURL, '30000000-0000-4000-8000-000000000002');
  // What the flyer reading service would answer; the tests never call it.
  await page.route('**/api/flyer-reader', route => route.fulfill({ json: { reading: {
    title, tagline: 'All night', description: '', date: '2099-09-04', endDate: '2099-09-05', time: '22:00', endTime: '', location: 'Tel Aviv', minAge: 18, slug: 'e2e-night',
    artists: [{ name: 'DJ One', note: 'Label', startTime: '23:00' }], logoBox: null,
    design: { font: 'groovy', namesFont: 'poster', shape: 'soft', background: 'solid', palette: { bg: '#17a3a8', bg2: '#17a3a8', text: '#ffffff', accent: '#ff8088' }, flyer: { place: 'side', side: 'start', size: 42, sticky: true, ratio: 0 } }
  } } }));
  await page.goto('/dashboard.html');
  await page.locator('.bottom-nav-btn[data-page="jobs"]').click();
  await page.locator('#openAddJobBtn').click();
  await page.setInputFiles('#wizardFlyerInput', 'assets/dashboard-icon-512.png');
  await expect(page.locator('#wizardFlyerImg')).toBeVisible();
  await page.locator('#wizardFlyerUse select').selectOption('show');
  await page.locator('#wizardWords').fill('techno, beach');
  await page.locator('.word-chip').first().click();
  await expect(page.locator('#wizardWordsCount')).toHaveText('3 מתוך 10');
  await page.locator('#wizardRounds .round-line-name').fill('Early');
  await page.locator('#wizardRounds .round-line-price').fill('120');
  await page.locator('#wizardNext').click();
  const review = page.locator('#eventReviewForm');
  await expect(review.locator('[name="title"]')).toHaveValue(title);
  await expect(review.locator('[name="endDate"]')).toHaveValue('2099-09-05');
  await review.locator('[name="description"]').fill('First paragraph.\n\nSecond paragraph.');
  await review.locator('[name="extraText"]').fill('Food stands');
  await review.locator('[name="rules"]').fill('1. Bring an ID.');
  await page.locator('#reviewSave').click();
  // The event's own page opens, and everything about the event is managed there.
  await expect(page.locator('#projectTitle')).toHaveText(title);
  const box = page.locator('#eventPageBox');
  if (page.viewportSize().width < 720) await expect(page.locator('#projectCover')).toBeVisible();
  await expect(page.locator('#eventRounds')).toContainText('Early');
  await expect(page.locator('#artistLines')).toContainText('DJ One');
  await page.locator('#addArtistLineBtn').click();
  await page.locator('#artistLines .artist-line-name').fill('DJ Two');
  await expect(page.locator('#artistsStatus')).toHaveText('נשמר');
  expect(await severeA11yViolations(page, 'event management')).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  const url = await box.locator('.event-page-link').getAttribute('href');

  // The event's card leads straight to its site.
  const card = page.locator('.job-card-event').filter({ hasText: title });
  await expect(card.locator('.card-action', { hasText: 'אתר' })).toHaveAttribute('href', new URL(url, baseURL).pathname);
  await expect(card.locator('[data-action="open-files"]')).toHaveCount(0);

  const buyerContext = await browser.newContext({ baseURL, viewport: page.viewportSize() });
  const buyer = await buyerContext.newPage();
  buyer.on('pageerror', error => errors.push(error.message));
  expect((await buyer.goto(url)).status()).toBe(404); // still a draft
  await box.locator('[data-page-action="publish"]').click();
  // The rooms and stands are still examples: the producer is told that buyers won't see them.
  await expect(page.locator('#confirmMessage')).toContainText('דוכנים');
  await page.locator('#confirmOkBtn').click();
  await expect(box.locator('[data-page-action="unpublish"]')).toBeVisible();
  // A link with a name of its own. Whoever came through it is counted, also when they order after coming back without it.
  const links = page.locator('#eventLinksModal');
  await box.locator('[data-page-action="links"]').click();
  await links.locator('[data-kind="name"]').click();
  await links.locator('[name="name"]').fill('Story');
  await links.locator('#linkNameForm button').click();
  await expect(links.locator('.link-row').first()).toContainText('Story');
  expect(await severeA11yViolations(page, 'tracking links', { only: '#eventLinksModal' })).toEqual([]);
  const { links: [made] } = await (await page.request.get(`/api/event-links?jobId=${await page.evaluate(() => projectPageId)}`)).json();
  await links.locator('[data-close]').click();
  await Promise.all([buyer.waitForResponse('**/api/event-visits'), buyer.goto(`${url}?via=${made.code}`)]);
  expect((await buyer.goto(url)).status()).toBe(200);
  await expect(buyer.locator('h1')).toHaveText(title);
  await expect(buyer.locator('.artist-note')).toHaveText('Label');
  await expect(buyer.locator('.lineup li')).toHaveCount(2);
  await expect(buyer.locator('.rules')).toContainText('Bring an ID');
  // The flyer is there whole, and on a computer stays beside the text that scrolls.
  const flyerImage = buyer.locator('.flyer img');
  await expect.poll(() => flyerImage.evaluate(img => img.naturalWidth)).toBeGreaterThan(100);
  const shape = await flyerImage.evaluate(img => [img.width / img.height, img.naturalWidth / img.naturalHeight]);
  expect(Math.abs(shape[0] - shape[1])).toBeLessThan(0.02);
  if (page.viewportSize().width > 900) {
    await buyer.evaluate(() => scrollTo({ top: 400, behavior: 'instant' }));
    expect(await buyer.locator('.flyer').evaluate(el => Math.round(el.getBoundingClientRect().top))).toBe(24);
  }
  expect(await buyer.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  expect(await severeA11yViolations(buyer, 'event page')).toEqual([]);

  await expect(buyer.locator('.ticket-cost')).toHaveText('120 ₪ מחיר כרטיס + 6 ₪ דמי רכישה אונליין');
  // Sharing gives the page's own address, without the key to a ticket.
  await buyer.evaluate(() => { history.replaceState(null, '', '#ticket=secret'); navigator.share = async data => { window.shared = data.url; }; });
  await buyer.locator('[data-share]').click();
  expect(await buyer.evaluate(() => window.shared)).toBe(new URL(new URL(url, baseURL).pathname, baseURL).href);
  await buyer.evaluate(() => history.replaceState(null, '', location.pathname));

  await buyer.locator('[data-round]').click();
  // Nothing in the form reaches outside of it, to either side.
  expect(await buyer.locator('dialog[open]').evaluate(el => { el.scrollLeft = -500; const x = el.scrollLeft; el.scrollLeft = 0; return [el.scrollWidth <= el.clientWidth, x]; })).toEqual([true, 0]);
  const form = buyer.locator('.order-form');
  for (const [name, value] of Object.entries({ buyerName: 'E2E Dana', buyerPhone: '0521234567', buyerBirthDate: '1999-05-20', buyerEmail: 'dana@example.com', buyerInstagram: '@dana', idNumber: '123456789' })) {
    await form.locator(`[name="${name}"]`).fill(value);
  }
  await form.locator('[name="buyerGender"][value="female"]').check();
  await form.locator('[type="submit"]').click();
  await expect(form.locator('.form-error')).toContainText('תעודת הזהות');
  await form.locator('[name="idNumber"]').fill('123456782');
  await form.locator('[type="submit"]').click();
  await expect(form.locator('.form-error')).toContainText('תקנון');
  await form.locator('[name="rules"]').check();
  expect(await severeA11yViolations(buyer, 'order form')).toEqual([]);
  await form.locator('[type="submit"]').click();
  await expect(buyer.locator('.pass')).toContainText('מחכה לאישור');
  await expect(buyer.locator('.pass')).toContainText('126 ₪');
  await expect(buyer.locator('.entry-code')).toHaveCount(0);

  // The producer sees everything that was filled in, and approves.
  const jobId = new URL(await box.locator('a[href*="event-editor"]').getAttribute('href'), baseURL).searchParams.get('event');
  const { orders } = await (await page.request.get(`/api/ticket-orders?jobId=${jobId}`)).json();
  await page.evaluate(id => document.dispatchEvent(new CustomEvent('order:open', { detail: { id } })), orders[0].id);
  await expect(page.locator('#orderDetailBody')).toContainText('123456782');
  await expect(page.locator('#orderDetailBody')).toContainText('דמי רכישה אונליין');
  await expect(page.locator('#orderDetailBody')).toContainText('Story');
  expect((await page.request.patch(`/api/ticket-orders/${orders[0].id}`, { data: { status: 'confirmed' } })).ok()).toBe(true);
  await buyer.reload();
  await expect(buyer.locator('.entry-code img')).toBeVisible();
  await expect(buyer.locator('.entry-pass h3')).toHaveText(title);
  expect(await severeA11yViolations(buyer, 'ticket')).toEqual([]);

  // At the door: a scan shows who it is, and the ticket is used only once the entry is approved.
  const { tickets: [{ code }] } = await (await page.request.get(`/api/tickets?orderId=${orders[0].id}`)).json();
  const found = page.locator('#scanResult'), scan = value => page.evaluate(v => handleScannedCode(v), value);
  await page.evaluate(() => { closeModals(); openModal('scan'); });
  await scan(code);
  for (const words of ['E2E Dana', '123456782', '20.5.1999']) await expect(found).toContainText(words);
  expect(await severeA11yViolations(page, 'scan result', { only: '#scanResult' })).toEqual([]);
  await found.locator('[data-scan="cancel"]').click();
  await expect(found).toBeHidden();
  await scan(code);
  await found.locator('[data-scan="approve"]').click();
  await expect(found).toContainText('הכניסה אושרה');
  await expect(found).toBeHidden();
  await scan(code);
  await expect(found).toContainText('כבר נסרק');
  await expect(found).not.toContainText('123456782');
  await found.locator('[data-scan="next"]').click();
  await scan('nothing');
  await expect(found).toContainText('לא קיים');
  expect(await severeA11yViolations(page, 'scan refused', { only: '#scanResult' })).toEqual([]);
  // The ticket icon shows the same ticket that the buyer has.
  await page.evaluate(id => { closeModals(); return openTicketQrModal(id); }, orders[0].id);
  await expect(page.locator('#ticketQrModal .entry-pass')).toContainText('נסרק בכניסה');
  await expect(page.locator('#ticketQrModal .entry-pass h3')).toHaveText(title);

  // The editor: what's clicked on the page is changed there, and every change shows at once.
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(`/event-editor.html?event=${jobId}`);
  const preview = page.frameLocator('#editorPreview'), panel = page.locator('#editorPanel');
  const tool = name => page.locator(`#editorRail [data-open="${name}"]`).click();
  const category = name => panel.locator(`[data-cat-pick="${name}"]`).click();
  const phone = page.viewportSize().width < 860;
  await expect(preview.locator('h1')).toHaveText(title);
  // The simplest kit, with the flyer on the page.
  if (phone) await tool('layout');
  await panel.locator('[data-kit="plain"]').click();
  await expect(preview.locator('#lineup')).toHaveClass(/l-photos/);
  if (phone) await panel.locator('[data-close]').click();
  // The title of a section, written on the page itself.
  await preview.locator('#about h2').click();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type('Our story');
  await expect(preview.locator('#about h2')).toHaveText('Our story');
  await page.locator('#editorBar select').selectOption('book');
  await expect(preview.locator('#about h2')).toHaveAttribute('style', /Frank Ruhl Libre/);
  await page.locator('#editorBar .is-bold').click();
  await expect(preview.locator('#about h2')).toHaveAttribute('style', /font-weight:400/);
  await page.locator('#editorUndo').click();
  await expect(preview.locator('#about h2')).toHaveAttribute('style', /font-weight:700/);
  await page.locator('#editorRedo').click();
  await expect(preview.locator('#about h2')).toHaveAttribute('style', /font-weight:400/);
  // Its width, by dragging the grip beside it, and the whole section's.
  if (!phone) {
    const drag = async by => {
      const grip = page.locator('.width-grip:visible').first(), box = await grip.boundingBox(), y = box.y + box.height / 2;
      await page.mouse.move(box.x + box.width / 2, y);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width / 2 + by, y, { steps: 6 });
      await page.mouse.up();
    };
    await drag(-60);
    await expect(preview.locator('#about h2')).toHaveAttribute('style', /--own:(1\.\d+|2)/);
    await page.locator('#editorUndo').click();
    await expect(preview.locator('#about h2')).not.toHaveAttribute('style', /--own/);
    await preview.locator('#about').click({ position: { x: 4, y: 4 } });
    await drag(120);
    await expect(preview.locator('#about')).toHaveAttribute('style', /max-width:max\(\d+%/);
    await category('place');
    await panel.locator('[data-rewide="section.about.wide"]').click();
    await expect(preview.locator('#about')).not.toHaveAttribute('style', /max-width/);
  }
  // Only the marked words change: a double click marks one.
  // The first word is looked for: where it is depends on the font and on how the title breaks into lines.
  const markFirstWord = async () => {
    const name = preview.locator('h1');
    await name.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' })); // clear of the bar that opens
    const [x, y] = await name.evaluate(el => {
      const text = document.createTreeWalker(el, NodeFilter.SHOW_TEXT).nextNode(), word = document.createRange(), all = el.getBoundingClientRect();
      word.setStart(text, 0);
      word.setEnd(text, 3);
      const r = word.getBoundingClientRect();
      return [(r.left + r.width / 2 - all.left) / all.width, (r.top + r.height / 2 - all.top) / all.height];
    });
    const nameBox = await name.boundingBox();
    await name.dblclick({ position: { x: x * nameBox.width, y: y * nameBox.height } });
    await expect(page.locator('#editorBar .is-on')).toHaveCount(1);
  };
  await markFirstWord();
  await page.locator('#editorBar [aria-label="צבע"]').fill('#101010');
  await expect(preview.locator('h1 span')).toHaveAttribute('style', /color:#101010/);
  await expect(preview.locator('h1')).toHaveText(title);
  await expect(preview.locator('h1 span')).toHaveText('E2E');
  await page.locator('#editorBar .is-deep').click();
  await expect(preview.locator('h1 span')).toHaveAttribute('style', /text-shadow:0.012em/);
  await expect(preview.locator('h1')).not.toHaveAttribute('style', /text-shadow/);
  // Two lines in the header's name, each with a color of its own.
  const brand = preview.locator('.brand-name');
  await brand.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await brand.click();
  const brandName = (await brand.textContent()).trim();
  await page.keyboard.press('ControlOrMeta+End');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Events');
  expect(await brand.evaluate(el => el.textContent)).toBe(`${brandName}\nEvents`);
  await page.keyboard.press('Shift+Home');
  await expect(page.locator('#editorBar .is-on')).toHaveCount(1);
  await page.locator('#editorBar [aria-label="צבע"]').fill('#1a0033');
  await expect(brand.locator('span')).toHaveText('Events');
  await expect(brand.locator('span')).toHaveAttribute('style', /color:#1a0033/);
  await expect(preview.locator('.foot')).toContainText(`${brandName} Events`);
  // Lines and lists, written on the page itself: every Enter is a line, and in a list the next item.
  const about = preview.locator('[data-text="description"]');
  await about.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await about.click();
  await page.keyboard.press('ControlOrMeta+End');
  for (let i = 0; i < 3; i++) await page.keyboard.press('Enter');
  await page.keyboard.type('Bring');
  await page.keyboard.press('Enter');
  await page.locator('#editorBar [data-list="•"]').click();
  await page.keyboard.type('water');
  await page.keyboard.press('Enter');
  await page.keyboard.type('hat');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Bye');
  await expect(about).toHaveText(/\n\n\nBring\n• water\n• hat\nBye$/, { useInnerText: false });
  await expect(about.locator('.item')).toHaveCount(2);
  await expect(about.locator('.item-mark')).toHaveText(['•', '•']);
  // The two strips, each from its own click.
  await preview.locator('.ticket-info').first().evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await preview.locator('.ticket-info h3').first().click();
  await page.locator('#editorBar [aria-label="צבע הרקע"]').fill('#203040');
  await expect(preview.locator('.tickets')).toHaveAttribute('style', /--ui-surface:#203040/);
  await preview.locator('.ticket-cost').first().click();
  await page.locator('#editorBar [aria-label="צבע"]').fill('#ffcc00');
  await expect(preview.locator('.ticket-cost').first()).toHaveAttribute('style', /color:#ffcc00/);
  if (phone) {
    await preview.locator('.buy-bar-text').click();
    await page.locator('#editorBar [aria-label="צבע הרקע"]').fill('#402030');
    await expect(preview.locator('.buy-bar')).toHaveAttribute('style', /--ui-surface:#402030/);
  }
  // A button of its own, and the way the date is written.
  await preview.locator('.hero-buy .buy').evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' })); // clear of the bar
  await preview.locator('.hero-buy .buy').click();
  await page.locator('#editorBar [aria-label="צבע הכפתור"]').fill('#ffffff');
  await expect(preview.locator('.hero-buy .buy')).toHaveAttribute('style', /background:#ffffff/);
  await expect(preview.locator('#tickets .buy').first()).not.toHaveAttribute('style', /./);
  await tool('sections');
  await panel.locator('[data-open="intro"]').click();
  await category('button');
  await panel.locator('[data-set="button.heroBuy:text"]').fill('Get tickets');
  await expect(preview.locator('.hero-buy .buy')).toHaveText('Get tickets');
  await category('details');
  await panel.locator('[data-value="short"]').click();
  await expect(preview.locator('.when .line').first()).toHaveText(/\d+\.\d+\.\d{4}/);
  expect(await severeA11yViolations(page, 'event editor, opening')).toEqual([]);
  if (phone) await panel.locator('[data-close]').click();
  // The first thing in a section's panel is whether its title shows.
  await tool('sections');
  await panel.locator('[data-open="lineup"]').click();
  await expect(panel.locator('[data-set]').first()).toHaveAttribute('data-set', 'section.lineup.title');
  await panel.locator('[data-set="section.lineup.title"]').uncheck();
  await expect(preview.locator('#lineup h2')).toHaveClass(/unseen/);
  await expect(preview.locator('#tickets h2')).not.toHaveClass(/unseen/);
  // An artist's picture, shown in the columns.
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), panel.locator('[data-image="artist"]').first().click()]);
  await chooser.setFiles('assets/dashboard-icon-512.png');
  await expect(preview.locator('#lineup.l-photos img')).toHaveCount(1);
  await category('place');
  await panel.locator('[data-set="section.lineup.space"]').fill('200');
  await expect(preview.locator('#lineup')).toHaveAttribute('style', '--space:200px');
  expect(await severeA11yViolations(page, 'event editor, a section')).toEqual([]);
  await panel.locator('[data-open="sections"]').click();
  await panel.locator('[data-move="-1"][data-key="tickets"]').click();
  await expect(preview.locator('main > section').nth(2)).toHaveAttribute('id', 'tickets');
  await panel.locator('[data-toggle="extra"]').click();
  await expect(preview.locator('#extra')).toHaveCount(0);
  // A section of the producer's own, with a picture and a link.
  await panel.locator('[data-add]').click();
  await panel.locator('[data-new="beside"]').click();
  await panel.locator('[data-set="section.text1.heading"]').fill('Parking');
  await panel.locator('[data-set="section.text1.text"]').fill('Next to the gate');
  await category('button');
  await panel.locator('[data-set="section.text1.link"]').fill('example.com/map');
  await category('content');
  const [picker] = await Promise.all([page.waitForEvent('filechooser'), panel.locator('[data-image="section:text1"]').click()]);
  await picker.setFiles('assets/dashboard-icon-512.png');
  await expect(preview.locator('#text1 img')).toHaveCount(1);
  await expect(preview.locator('#text1 a')).toHaveAttribute('href', 'https://example.com/map');
  // What a producer types is only ever text, also in the list of sections.
  await panel.locator('[data-set="section.text1.heading"]').fill('Parking <b>free</b>');
  await tool('sections');
  await expect(panel.locator('[data-open="text1"]')).toHaveText('Parking <b>free</b>');
  await expect(panel.locator('#partList b')).toHaveCount(0);
  await panel.locator('[data-open="brand"]').click();
  await panel.locator('[data-set="design.stickyTop"]').check();
  await category('look');
  await panel.locator('[data-set="header.bg"][type="checkbox"]').check();
  await panel.locator('[data-set="header.bg"][type="color"]').fill('#e8e0ff');
  await expect(preview.locator('.top')).toHaveClass(/is-filled/);
  await expect(preview.locator('body')).toHaveClass(/has-sticky-top/);
  await tool('layout');
  await category('opening');
  await panel.locator('[data-template="top"]').click();
  await expect(preview.locator('body')).toHaveClass(/f-top .*a-center/);
  expect(await severeA11yViolations(page, 'event editor, templates')).toEqual([]);
  await tool('design');
  await panel.locator('[data-set="design.background"][data-value="down"]').click();
  await expect(preview.locator('body')).toHaveAttribute('style', /linear-gradient/);
  await tool('settings');
  await category('shown');
  await panel.locator('[data-set="show.when"]').uncheck();
  await expect(preview.locator('.facts')).not.toContainText('מתי');
  expect(await severeA11yViolations(page, 'event editor, settings')).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  if (phone) await panel.locator('[data-close]').click();
  await page.locator('#editorSave').click();
  await expect(page.locator('#editorStatus')).toContainText('נשמר,');
  await buyer.goto(url);
  await expect(buyer.locator('body')).toHaveClass(/f-top .*a-center/);
  await expect(buyer.locator('main > section').nth(2)).toHaveAttribute('id', 'tickets');
  await expect(buyer.locator('#about h2')).toHaveText('Our story');
  await expect(buyer.locator('#lineup h2')).toHaveClass(/unseen/);
  await expect(buyer.locator('#lineup img')).toHaveCount(1);
  await expect(buyer.locator('#text1')).toContainText('Next to the gate');
  await expect(buyer.locator('h1 span')).toHaveCSS('color', 'rgb(16, 16, 16)');
  await expect(buyer.locator('.top')).toHaveCSS('background-color', 'rgb(232, 224, 255)');
  await expect.poll(() => buyer.locator('#text1 img').evaluate(img => img.naturalWidth)).toBeGreaterThan(100);
  await expect(buyer.locator('.facts')).not.toContainText('מתי');
  // The header stays in view, and its menu leads to a section without the header covering it.
  const menu = buyer.locator('.menu');
  await menu.locator('summary').click();
  expect(await severeA11yViolations(buyer, 'redesigned event page')).toEqual([]);
  await menu.locator('a', { hasText: 'Our story' }).click();
  await expect(menu.locator('nav')).toBeHidden();
  await expect.poll(() => buyer.evaluate(() => {
    const top = document.querySelector('.top').getBoundingClientRect(), title = document.querySelector('#about h2').getBoundingClientRect();
    return top.top === 0 && title.top >= top.bottom && title.bottom <= innerHeight;
  })).toBe(true);

  // The word goes back to the title's own look, which every style below keeps readable.
  await markFirstWord();
  if (phone) await page.locator('#editorBar [data-more]').click();
  await panel.locator('[data-plain="title"]').click();
  await expect(preview.locator('h1 span')).toHaveCount(0);

  // The same page as a site in the flyer's style: a large opening, and the rooms once they're approved.
  await tool('layout');
  await category('style');
  await panel.locator('[data-kit="tape"]').click();
  await category('opening');
  await panel.locator('[data-use="hero"]').click();
  await expect(preview.locator('.hero.h-flyer .hero-flyer img')).toHaveCount(1);
  const inHero = await preview.locator('.hero-flyer img').evaluate(img => [img.width / img.height, img.naturalWidth / img.naturalHeight]);
  expect(Math.abs(inHero[0] - inHero[1])).toBeLessThan(0.02);
  await panel.locator('[data-use="style"]').click();
  await expect(preview.locator('.hero.h-tape h1')).toHaveText(title);
  await expect(preview.locator('.flyer')).toHaveCount(0);
  expect(await severeA11yViolations(page, 'event editor, kits')).toEqual([]);
  // Asking for a change in words. The answer's changes are drawn at once, and can be undone from where they were asked for.
  await page.route('**/api/page-assistant', route => {
    const { prompt, page: sent } = route.request().postDataJSON();
    route.fulfill({ json: prompt === 'fail' ? { answer: null, reason: 'limit' } : { answer: { reply: `Done for ${sent.event.title}`, changes: [{ path: 'design.titles', value: 'glow' }, { path: 'event.tagline', value: 'Until sunrise' }, { path: 'rounds.0.price', value: '1' }] } } });
  });
  await tool('ai');
  await panel.locator('[data-ask]').fill('Make the titles shine');
  await panel.locator('[data-ask]').press('Enter');
  await expect(panel.locator('.answer')).toHaveText(`Done for ${title}`);
  await expect(preview.locator('.tagline')).toHaveText('Until sunrise');
  await expect(preview.locator('#about')).toHaveClass(/t-glow/);
  expect(await severeA11yViolations(page, 'event editor, AI')).toEqual([]);
  await panel.locator('[data-ai-undo]').click();
  await expect(preview.locator('.tagline')).not.toHaveText('Until sunrise');
  await panel.locator('[data-ask]').fill('fail');
  await panel.locator('[data-send]').click();
  await expect(panel.locator('.answer.is-bad')).toHaveCount(1);
  await expect(panel.locator('[data-ask]')).toHaveValue('fail'); // still there to try again
  await tool('layout');
  // A kit with a moving scene: it's drawn behind the opening, and goes on being there while the page is edited.
  await category('style');
  // A whole art direction, and an ordinary style after it.
  await panel.locator('[data-kit="cover"]').click();
  await expect(preview.locator('body.is-art.k-cover .ticker')).toHaveCount(1);
  await expect(preview.locator('.ticker')).toHaveCSS('overflow', 'hidden'); // its own stylesheet is there as well
  await expect(preview.locator('.hero h1')).toHaveText(title);
  expect(await preview.locator('body').evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  // Another opening, and another design for one section, each chosen by how it looks with this event's own words.
  const designs = page.locator('#designDialog');
  await category('opening');
  await panel.locator('[data-designs="intro"]').click();
  await expect(designs.locator('.design-pic.is-ready').first()).toBeVisible();
  await expect(designs.frameLocator('iframe').first().locator('h1')).toHaveText(title);
  await expect(designs.locator('[aria-pressed="true"]')).toHaveCount(1);
  expect(await severeA11yViolations(page, 'event editor, designs', { only: '#designDialog', skip: '.design-pic' })).toEqual([]);
  await designs.getByRole('button', { name: 'שם וסוגריים' }).click();
  await expect(designs).toBeHidden();
  await expect(preview.locator('body.k-agency.z-cover .hero.h-agency')).toHaveCount(1);
  await tool('sections');
  await panel.locator('[data-open="rooms"]').click();
  await category('template');
  await panel.locator('[data-designs="rooms"]').click();
  await expect(designs.locator('.design-pic.is-ready').first()).toBeVisible();
  await designs.locator('[data-choice="3"]').click();
  await expect(preview.locator('#rooms.is-set.s-gazette')).toHaveCount(1);
  await expect(preview.locator('#lineup.s-cover')).toHaveCount(1); // the others stay as they were
  await tool('layout');
  await category('style');
  await panel.locator('[data-kit="liquid"]').click();
  await expect(preview.locator('.scene canvas')).toHaveCount(1);
  await tool('design');
  await category('back');
  await panel.locator('[data-set="design.scene"][data-value="lava"]').click();
  await expect(preview.locator('.scene.s-lava canvas')).toHaveCount(1);
  expect(await severeA11yViolations(page, 'event editor, scenes')).toEqual([]);
  await tool('sections');
  await panel.locator('[data-open="rooms"]').click();
  await expect(preview.locator('#rooms .sample-note')).toHaveCount(1);
  await category('content');
  await panel.locator('[data-set="item.rooms.0.name"]').fill('Main floor');
  await expect(preview.locator('#rooms h3').first()).toHaveText('Main floor');
  await expect(preview.locator('#rooms .sample-note')).toHaveCount(0);
  // One card in a color of its own, and one behind the whole section.
  await panel.locator('[data-fill="item.rooms.1.color"]').fill('#ffee00');
  await expect(preview.locator('#rooms .tile').nth(1)).toHaveAttribute('style', /--fill:#ffee00/);
  await category('look');
  await panel.locator('[data-fill="section.rooms.bg"]').fill('#ffffff');
  await expect(preview.locator('#rooms')).toHaveAttribute('style', /--bg:#ffffff/);
  await panel.locator('[data-blend="section.rooms.bg"]').click();
  await expect(preview.locator('#rooms')).toHaveAttribute('style', /--under:linear-gradient/);
  await panel.locator('[data-blend="section.rooms.bg"]').click();
  await expect(preview.locator('#rooms')).not.toHaveAttribute('style', /linear-gradient/);
  // Choosing by name: a section, and then one thing in it, which is marked on the page and has its own place.
  await panel.locator('[data-jump="section"]').selectOption('intro');
  await panel.locator('[data-jump="element"]').selectOption('style:tagline');
  await expect(preview.locator('.tagline')).toHaveClass(/is-picked/);
  await panel.locator('[data-fold="spot"] summary:visible').last().click();
  await panel.locator('[data-set="spot.tagline:align"][data-value="left"]').click();
  await expect(preview.locator('.tagline')).toHaveCSS('text-align', 'left');
  await panel.locator('[data-jump="element"]').selectOption('button:heroBuy');
  await expect(panel.locator('[data-set="button.heroBuy:text"]')).toBeVisible();
  await panel.locator('[data-jump="section"]').selectOption('rooms');
  await panel.locator('[data-jump="element"]').selectOption({ label: 'חדר: Main floor' });
  await expect(panel.locator('[data-set="item.rooms.0.name"]')).toBeVisible();
  expect(await severeA11yViolations(page, 'event editor, choosing by name')).toEqual([]);
  // The end of the page: its own layout, color, words and links.
  await panel.locator('[data-jump="section"]').selectOption('foot');
  await panel.locator('[data-set="footer.text"]').fill('Since 2019');
  await expect(preview.locator('.foot-text')).toHaveText('Since 2019');
  await panel.locator('[data-link-more]').click();
  await panel.locator('[data-set="footlink.0.url"]').fill('instagram.com/night');
  await expect(preview.locator('.foot-links a')).toHaveText('אינסטגרם');
  await panel.locator('[data-cat-pick="look"]').click();
  await panel.locator('[data-set="footer.layout"][data-value="giant"]').click();
  await panel.locator('[data-fill="footer.bg"]').first().fill('#ffce1f');
  await expect(preview.locator('.foot')).toHaveCSS('background-color', 'rgb(255, 206, 31)');
  expect(await severeA11yViolations(page, 'event editor, footer')).toEqual([]);
  if (phone) await panel.locator('[data-close]').click();
  await page.locator('#editorSave').click();
  await expect(page.locator('#editorStatus')).toContainText('נשמר,');
  await buyer.goto(url);
  await expect(buyer.locator('h1')).toBeVisible();
  await expect(buyer.locator('#rooms')).toHaveClass(/has-bg/);
  await expect(buyer.locator('.foot.is-giant .foot-links a')).toHaveAttribute('href', 'https://instagram.com/night');
  await expect(buyer.locator('#rooms h3').first()).toHaveText('Main floor');
  await expect(buyer.locator('#stands')).toHaveCount(0); // still an example
  await expect(buyer.locator('.scene.s-lava')).toHaveCount(1);
  // Everything comes into view on the way down, and nothing on the page can be reached sideways.
  for (const key of ['lineup', 'rooms', 'tickets', 'rules']) {
    await buyer.locator(`#${key}`).evaluate(el => el.scrollIntoView({ behavior: 'instant' }));
    await expect(buyer.locator(`#${key}`)).toHaveClass(/is-in/);
  }
  expect(await buyer.evaluate(() => { scrollTo({ left: -500, behavior: 'instant' }); return Math.round(scrollX); })).toBe(0);
  expect(await severeA11yViolations(buyer, 'event page as a site')).toEqual([]);
  expect(errors).toEqual([]);
  await buyerContext.close();
});

test('backgrounds are matched to the flyer, unchanged, and every one of them can be read on', async ({ page, context, baseURL }) => {
  await signIn(context, baseURL, '30000000-0000-4000-8000-000000000002');
  await page.goto('/dashboard.html');
  const result = await page.evaluate(async () => {
    const flyer = (bg, ...boxes) => {
      const canvas = document.createElement('canvas');
      canvas.width = 600; canvas.height = 900;
      const ctx = canvas.getContext('2d');
      for (const [color, ...at] of [[bg, 0, 0, 600, 900], ...boxes]) { ctx.fillStyle = color; ctx.fillRect(...at); }
      return canvas.toDataURL();
    };
    const all = {
      teal: await Flyer.looksOf(flyer('#17a3a8', ['#ff8088', 100, 300, 200, 200], ['#ffffff', 100, 600, 300, 60])),
      pale: await Flyer.looksOf(flyer('#faeee1', ['#e63c3c', 100, 300, 200, 200])),
      black: await Flyer.looksOf(flyer('#000000', ['#78ff28', 100, 300, 200, 200])),
      plain: await Flyer.looksOf(flyer('#ffffff'))
    };
    const readable = looks => looks.every(look => { const c = EventPage.colorsFor(EventPage.cleanDesign(Flyer.wear({ flyer: {} }, look))); return EventPage.worst(c.text, c.on) >= 4.5 && EventPage.worst(c.accent, c.on) >= 3; });
    const own = looks => looks.every(look => [look.bg, look.accent, look.second].every(color => [...Object.values(look.colors), '#ffffff', '#000000'].includes(color)));
    return { counts: Object.values(all).map(l => l.length >= 3), readable: Object.values(all).map(readable), own: Object.values(all).map(own), first: Object.values(all).map(l => l[0].bg), strong: all.teal[0].colors.accent };
  });
  expect(result).toEqual({ counts: [true, true, true, false], readable: [true, true, true, true], own: [true, true, true, true], first: ['#17a3a8', '#faeee1', '#000000', '#ffffff'], strong: '#ff8088' });
});

test('the platform admin rates templates, and sees what Claude costs', async ({ context, page, baseURL }, testInfo) => {
  test.setTimeout(150_000);
  const id = testInfo.project.name.startsWith('mobile') ? '30000000-0000-4000-8000-0000000000a1' : '30000000-0000-4000-8000-0000000000a2';
  const pool = new Pool({ connectionString: process.env.POSTGRES_URL });
  await pool.query(`insert into users (id, google_sub, email, name, is_super_admin) values ($1, $2, $3, 'Admin', true) on conflict (id) do nothing`, [id, `sub-${id}`, `${id}@example.test`]);
  await pool.query(`insert into ai_calls (use, model, status, input_tokens, output_tokens, cost_micros, duration_ms) values ('page', 'claude-sonnet-5-6', 'ok', 5000, 900, 19000, 9000)`);
  await pool.end();
  await context.addCookies([{ name: 'session', value: jwt.sign({ userId: id }, process.env.SESSION_SECRET), url: baseURL, httpOnly: true, sameSite: 'Lax' }]);
  await page.goto('/admin.html');
  await expect(page.locator('#adminContent')).toBeVisible();
  await page.locator('#aiSection').scrollIntoViewIfNeeded();
  await expect(page.locator('#aiUsage')).toContainText('הוצאה החודש');
  await expect(page.locator('#aiUsage .ai-table').first()).toContainText('עריכה עם AI');
  await page.locator('#templatesSection').scrollIntoViewIfNeeded();
  const site = page.frameLocator('#templateFrame'), title = page.locator('.tpl-name strong');
  // Templates are made only when they're asked for.
  await expect(page.locator('#templateWishForm')).toBeVisible();
  await page.locator('#templateWishForm [type="submit"]').click();
  await expect(site.locator('h1')).toBeVisible({ timeout: 20000 });
  await expect(site.locator('.foot')).toHaveCount(1);
  await expect(page.locator('.tpl-form [type="submit"]')).toBeDisabled();
  await page.locator('.tpl-stars label').nth(3).click();
  await page.locator('[data-part="titles"]').click();
  await expect(page.locator('[data-part="titles"]')).toHaveClass('is-good');
  await page.locator('[data-about="titles"]').fill('גדולות וברורות');
  expect(await severeA11yViolations(page, 'admin, rating templates', { only: '#templatesSection', skip: '#templateFrame' })).toEqual([]);
  expect(await severeA11yViolations(page, 'admin, Claude usage', { only: '#aiSection' })).toEqual([]);
  const rated = await title.textContent();
  await page.locator('.tpl-form [type="submit"]').click();
  // Two side by side: the one that was chosen gives way to another pair, and nothing is rated.
  await page.locator('[data-way="duel"]').click();
  for (const side of ['a', 'b']) await expect(page.frameLocator(`[data-duel="${side}"] iframe`).locator('h1')).toBeVisible();
  await page.locator('[data-reason="opening"]').click();
  await expect(page.locator('[data-reason="opening"]')).toHaveAttribute('aria-pressed', 'true');
  expect(await severeA11yViolations(page, 'admin, comparing templates', { only: '#templatesSection', skip: '.tpl-stage' })).toEqual([]);
  const answered = page.waitForResponse(r => r.url().endsWith('/api/admin-templates') && r.request().method() === 'POST');
  await page.locator('[data-better="a"]').click();
  expect(await (await answered).json()).toEqual({ chosen: 'a' });
  await expect(page.locator('[data-reason="opening"][aria-pressed="true"]')).toHaveCount(0);
  await page.locator('[data-way="stars"]').click();
  await expect(page.locator('.tpl-stars')).toBeVisible();
  // The library: found by name, edited with a preview, and deleted after another question.
  await page.locator('#librarySection').scrollIntoViewIfNeeded();
  await page.locator('#librarySearch').fill(rated);
  const card = page.locator('.lib-card').filter({ has: page.getByText(rated, { exact: true }) }).filter({ hasText: '4 מתוך 5' }).first();
  await expect(card).toBeVisible();
  await card.locator('.lib-tools [data-edit]').click();
  const editor = page.locator('.tpl-editor'), name = `Edited ${testInfo.project.name}`;
  await editor.locator('[data-to="label"]').fill(name);
  await editor.locator('[data-group="opening"] > summary').click();
  await editor.locator('[data-to="hero"]').selectOption('drawn');
  await expect(page.frameLocator('.tpl-editor iframe').locator('.h-drawn .drawing svg')).toBeVisible();
  await editor.locator('[data-invent]').click();
  expect(await severeA11yViolations(page, 'admin, template editor', { only: '.tpl-editor', skip: '.tpl-stage' })).toEqual([]);
  await editor.locator('[data-save]').click();
  await expect(editor).toHaveCount(0);
  await page.locator('#librarySearch').fill(name);
  await expect(page.locator('.lib-card')).toHaveCount(1);
  expect(await severeA11yViolations(page, 'admin, library', { only: '#librarySection', skip: '.lib-shot' })).toEqual([]);
  await page.locator('[data-ask]').click();
  await page.locator('[data-delete]').click();
  await expect(page.locator('.lib-card')).toHaveCount(0);
  // Several at once: two are marked, hidden, and deleted after another question.
  await page.locator('#librarySearch').fill('');
  await page.locator('[data-pick]').click();
  const chosen = await page.locator('[data-mark]').evaluateAll(all => all.slice(0, 2).map(b => b.dataset.mark));
  for (const id of chosen) await page.locator(`[data-mark="${id}"]`).click();
  await expect(page.locator('.lib-many')).toContainText('נבחרו 2');
  expect(await severeA11yViolations(page, 'admin, choosing templates', { only: '#librarySection', skip: '.lib-shot' })).toEqual([]);
  await page.locator('[data-many="hide"]').click();
  await expect(page.locator('#librarySaid')).toContainText('הוסתרו');
  for (const id of chosen) await page.locator(`[data-mark="${id}"]`).click();
  await page.locator('[data-many="ask"]').click();
  await page.locator('[data-many="delete"]').click();
  await expect(page.locator('#librarySaid')).toContainText('נמחקו');
  for (const id of chosen) await expect(page.locator(`[data-mark="${id}"]`)).toHaveCount(0);
  await page.locator('[data-pick]').click();
  await expect(page.locator('.lib-many')).toBeHidden();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});
