// Rebuild the README screenshot gallery from the local preview.
// Usage: node scripts/shoot-readme.mjs  (requires `pnpm preview:local` on :8788)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, 'docs', 'screenshots');
const base = (process.env.COROLLARY_LOCAL_URL ?? 'http://127.0.0.1:8788').replace(/\/$/, '');
fs.mkdirSync(outDir, { recursive: true });
for (const entry of fs.readdirSync(outDir)) {
  if (entry.endsWith('.webp')) fs.rmSync(path.join(outDir, entry));
}

const browser = await chromium.launch({ channel: 'msedge', headless: true });
const errors = [];

async function newContext(viewport) {
  const context = await browser.newContext({ viewport, locale: 'zh-CN' });
  return context;
}

async function newPage(context) {
  const page = await context.newPage();
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  return page;
}

async function shot(page, name) {
  await page.screenshot({ path: path.join(outDir, name), animations: 'disabled' });
  console.log('shot', name);
}

// 1. Home, configure, workbench, decision brief, guide and case study.
{
  const context = await newContext({ width: 1440, height: 1000 });
  const page = await newPage(context);

  await page.goto(`${base}/#/`, { waitUntil: 'load' });
  await page.waitForSelector('.entry--primary');
  await page.waitForFunction(() => document.querySelector('.home-claim')?.getAttribute('data-bit-state') === 'done', null, { timeout: 8000 }).catch(() => undefined);
  await page.waitForTimeout(900);
  await shot(page, '01-home.png');

  await page.goto(`${base}/#/configure`, { waitUntil: 'load' });
  await page.waitForSelector('.cf-panel');
  await page.waitForTimeout(700);
  await shot(page, '02-configure.png');

  await page.goto(`${base}/#/workbench`, { waitUntil: 'load' });
  await page.waitForSelector('[data-wb-preface]');
  await page.waitForTimeout(800);
  console.log('workbench snapshot', JSON.stringify(await page.evaluate(() => ({
    findings: document.querySelectorAll('.insight').length,
    selected: document.querySelectorAll('.adopt-button[aria-pressed="true"]').length,
    bag: document.querySelector('[data-evidence-bag] summary strong')?.textContent,
  }))));
  await shot(page, '03-workbench.png');

  await page.goto(`${base}/#/report`, { waitUntil: 'load' });
  await page.waitForSelector('.report-topbar');
  await page.waitForTimeout(700);
  await shot(page, '04-decision-brief.png');

  await page.goto(`${base}/#/guide`, { waitUntil: 'load' });
  await page.waitForSelector('.guide-step-list');
  await page.waitForTimeout(700);
  await shot(page, '10-guide.png');

  await page.goto(`${base}/#/case-study`, { waitUntil: 'load' });
  await page.waitForSelector('.case-section');
  await page.waitForTimeout(800);
  await shot(page, '11-case-study.png');

  await context.close();
}

// 2. AI feature PRD, generated from the selected evidence.
{
  const context = await newContext({ width: 1440, height: 1000 });
  const page = await newPage(context);
  await page.goto(`${base}/#/prd`, { waitUntil: 'load' });
  await page.waitForSelector('[data-prd-page]');
  await page.waitForTimeout(400);
  await page.locator('[data-prd-input="productName"]').fill('内容增长周报助手');
  await page.locator('[data-prd-input="targetUser"]').fill('每周要写内容复盘的增长运营');
  await page.locator('[data-prd-input="problem"]').fill('看完报表仍要手工拼接证据和结论，耗时且容易遗漏边界。');
  await page.locator('[data-prd-input="outcome"]').fill('十分钟内得到一份可追溯的周报草稿，并知道每条判断的依据。');
  await page.locator('[data-prd-generate]').click();
  await page.waitForSelector('[data-prd-draft]');
  await page.waitForTimeout(500);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(250);
  console.log('prd snapshot', JSON.stringify(await page.evaluate(() => ({
    sections: document.querySelectorAll('[data-prd-section]').length,
    evidence: document.querySelectorAll('.prd-evidence-option input:checked').length,
  }))));
  await shot(page, '05-ai-prd.png');

  // The generated PRD gives the evidence-lineage panel real section targets.
  await page.goto(`${base}/#/workbench`, { waitUntil: 'load' });
  await page.waitForSelector('[data-wb-preface]');
  await page.waitForTimeout(500);
  await page.locator('[data-evidence-bag] > summary').click();
  await page.locator('.workspace-bag-details').first().locator('summary').click();
  await page.waitForTimeout(200);
  await shot(page, '14-evidence-lineage.png');

  await page.locator('[data-evidence-bag] > summary').click();
  await page.locator('[data-workspace-backup] > summary').click();
  await page.waitForTimeout(200);
  await shot(page, '15-workspace-backup.png');
  await context.close();
}

// 3. AI quality with the two real Zhipu GLM-4-Flash runs (8/8 and the
// preserved original 7/8). Only the key-free exported run files are read.
{
  const context = await newContext({ width: 1440, height: 1000 });
  const run2 = JSON.parse(fs.readFileSync(path.join(root, 'docs/eval/2026-12-21-zhipu-glm-4-flash-run2-8-of-8.json'), 'utf8'));
  const run1 = JSON.parse(fs.readFileSync(path.join(root, 'docs/eval/2026-12-21-zhipu-glm-4-flash-run1-7-of-8.json'), 'utf8'));
  await context.addInitScript((runs) => localStorage.setItem('corollary:eval-runs', JSON.stringify(runs)), [run2, run1]);
  const page = await newPage(context);
  await page.goto(`${base}/#/eval`, { waitUntil: 'load' });
  await page.waitForSelector('[data-eval-page]');
  await page.waitForSelector('[data-eval-case-id]');
  await page.waitForTimeout(500);
  console.log('eval snapshot', JSON.stringify(await page.evaluate(() => ({
    runs: document.querySelectorAll('[data-eval-run-id]').length,
    hero: document.querySelector('.lab-stat--hero .lab-stat-value')?.textContent,
    cases: document.querySelectorAll('[data-eval-case-id]').length,
  }))));
  await shot(page, '06-ai-quality.png');
  await context.close();
}

// 4. Assistant embedded quality status and the feedback -> regression flow.
{
  const context = await newContext({ width: 1440, height: 1000 });
  const page = await newPage(context);
  await page.goto(`${base}/#/workbench`, { waitUntil: 'load' });
  await page.waitForSelector('.wb-main');
  await page.waitForTimeout(700);
  await page.locator('[data-agent-open]').click();
  await page.waitForSelector('.agent-drawer');
  await page.locator('[data-agent-tab="suggest"]').click();
  await page.waitForSelector('[data-agent-task="suggest"]', { timeout: 8000 });
  await page.waitForTimeout(250);
  await page.locator('[data-agent-rate="insufficient"]').click();
  await page.waitForTimeout(250);
  await shot(page, '07-assistant-quality.png');

  await page.goto(`${base}/#/eval`, { waitUntil: 'load' });
  await page.waitForSelector('[data-eval-page]');
  await page.waitForTimeout(250);
  await page.locator('[data-feedback-regression]').first().click();
  await page.waitForSelector('[data-eval-regression-editor]');
  await page.locator('[data-regression-field="title"]').fill('回归 · 给建议需要可核对依据');
  await page.locator('[data-regression-field="minCards"]').fill('2');
  await page.waitForTimeout(200);
  await page.locator('[data-eval-regression-editor]').scrollIntoViewIfNeeded();
  await page.waitForTimeout(200);
  await shot(page, '08-regression-editor.png');

  await page.locator('[data-regression-save]').click();
  await page.waitForTimeout(300);
  await page.locator('[data-eval-regression]').scrollIntoViewIfNeeded();
  await page.waitForTimeout(250);
  await shot(page, '09-regression-list.png');
  await context.close();
}

// 5. Mobile: home and the workbench orientation preface.
{
  const context = await newContext({ width: 390, height: 844 });
  const page = await newPage(context);
  await page.goto(`${base}/#/`, { waitUntil: 'load' });
  await page.waitForSelector('.entry--primary');
  await page.waitForTimeout(900);
  await shot(page, '12-mobile-home.png');

  await page.goto(`${base}/#/workbench`, { waitUntil: 'load' });
  await page.waitForSelector('[data-wb-preface]');
  await page.waitForTimeout(500);
  await page.locator('[data-wb-preface]').scrollIntoViewIfNeeded();
  await page.waitForTimeout(150);
  await shot(page, '13-mobile-workbench.png');
  await context.close();
}

await browser.close();
if (errors.length) {
  console.error('browser errors during screenshot capture:', errors);
  process.exitCode = 1;
} else {
  console.log('README screenshots written to docs/screenshots');
}
