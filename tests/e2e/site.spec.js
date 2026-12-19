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
  // Park the pointer on the heading so the quick-add button is audited in its resting state
  // (the pointer starts at 0,0, which is on top of the button in RTL), then again on hover.
  await page.locator('#authGateView h2').hover();
  severe.push(...await severeA11yViolations(page, 'sign-in gate'));
  await page.locator('#quickAddToggle').hover();
  severe.push(...await severeA11yViolations(page, 'sign-in gate, quick-add hovered'));

  expect(severe, 'severe accessibility violations').toEqual([]);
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
  await form.locator('[name="date"]').evaluate(input => input.click());
  await expect(page.locator('.date-picker-pop')).toBeVisible();
  // Choosing a day that already has a project opens a confirm() that Playwright dismisses, so
  // the two projects running in parallel against the same business must pick different days.
  const day = testInfo.project.name === 'mobile-chromium' ? '-20' : '-10';
  await page.locator(`[data-dp-grid] .cal-day[data-date$="${day}"]`).click();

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
