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

test('public page and sign-in gate have no critical or serious axe violations', async ({ page }) => {
  const severe = [];
  const prepareForA11yAudit = async () => {
    await page.addStyleTag({
      content: '*, *::before, *::after { animation: none !important; transition: none !important; } .reveal { opacity: 1 !important; transform: none !important; }'
    });
    await page.locator('.reveal').evaluateAll(elements => elements.forEach(element => element.classList.add('is-visible')));
  };
  await page.goto('/');
  await prepareForA11yAudit();
  severe.push(...(await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze()).violations.filter(v => ['critical', 'serious'].includes(v.impact)));
  await page.goto('/dashboard.html');
  await expect(page.locator('#authGateView')).toBeVisible();
  await prepareForA11yAudit();
  const quickAdd = page.locator('#quickAddToggle');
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
  await expect(quickAdd).toHaveCSS('color', 'rgb(18, 20, 28)');
  const audit = async () => (await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze()).violations.filter(v => ['critical', 'serious'].includes(v.impact));
  severe.push(...await audit());

  await page.evaluate(({ index, cssText }) => {
    const sheet = [...document.styleSheets].find(item => item.href?.endsWith('/css/dashboard.css'));
    sheet.insertRule(cssText, index);
  }, hoverRule);
  await quickAdd.hover();
  await expect(quickAdd).toHaveCSS('color', 'rgb(18, 20, 28)');
  severe.push(...await audit());
  expect(severe.map(v => ({ id: v.id, impact: v.impact, nodes: v.nodes.map(node => node.target) })),
    'severe accessibility violations').toEqual([]);
});

test('a seeded owner session can create a job through the dashboard and API', async ({ page, context }, testInfo) => {
  const session = jwt.sign(
    { userId: '30000000-0000-4000-8000-000000000001' },
    process.env.SESSION_SECRET
  );
  await context.addCookies([{
    name: 'session',
    value: session,
    url: 'http://127.0.0.1:4173',
    httpOnly: true,
    sameSite: 'Lax'
  }]);

  await page.goto('/dashboard.html');
  await expect(page.locator('#authGateView')).toBeHidden();
  await expect(page.locator('.dash-main')).toBeVisible();
  await page.locator('#bottomNav [data-page="jobs"]').click();
  await page.locator('#openAddJobBtn').click();

  const form = page.locator('#jobForm');
  const title = `E2E project ${Date.now()}`;
  await form.locator('[name="title"]').fill(title);
  await form.locator('[name="location"]').fill('Test address');
  await form.locator('[name="contactName"]').fill('Test contact');
  await form.locator('[name="contactPhone"]').fill('0500000000');
  await form.locator('[name="date"]').evaluate(input => input.click());
  await expect(page.locator('.date-picker-pop')).toBeVisible();
  const availableDays = page.locator('[data-dp-grid] .cal-day:not(:disabled)');
  if (testInfo.project.name === 'mobile-chromium') await availableDays.last().click();
  else await availableDays.first().click();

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
