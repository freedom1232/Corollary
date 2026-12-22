import { chromium } from '@playwright/test';

const siteUrl = (process.env.COROLLARY_LIVE_URL ?? 'https://corollary.mingxi-corollary.workers.dev').replace(/\/$/, '');
const liveHost = new URL(siteUrl).hostname;
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const failures = [];
const errors = [];
const external = [];

const check = (condition, message) => {
  if (!condition) failures.push(message);
};

const watch = (page) => {
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.hostname !== liveHost && url.protocol !== 'data:' && url.protocol !== 'blob:') {
      external.push(request.url());
    }
  });
  return page;
};

// 1. Home -> sample -> workbench, including the complete reveal transition.
const homeContext = await browser.newContext({ viewport: { width: 1440, height: 1000 }, locale: 'zh-CN' });
const homePage = watch(await homeContext.newPage());
await homePage.goto(`${siteUrl}/#/`, { waitUntil: 'load', timeout: 120000 });
await homePage.waitForSelector('.entry--primary');
await homePage.waitForTimeout(750);
const home = await homePage.evaluate(() => ({
  title: document.title,
  brand: document.querySelector('.brand')?.textContent?.replace(/\s+/g, ' ').trim() ?? '',
  heading: document.querySelector('.home-claim')?.textContent?.replace(/\s+/g, ' ').trim(),
  workflowSteps: document.querySelectorAll('.home-workflow-step').length,
  secondaryButtons: Array.from(document.querySelectorAll('.home-secondary .entry')).map((button) => {
    const label = button.querySelector('.entry-label');
    return { text: label?.textContent?.replace(/\s+/g, ' ').trim(), weight: label ? getComputedStyle(label).fontWeight : '' };
  }),
}));
const start = Date.now();
await homePage.locator('.entry--primary').click();
await homePage.waitForSelector('.home-transition[data-entry-transition-phase="holding"]', { timeout: 5000 });
const holding = await homePage.evaluate(() => ({
  hash: location.hash,
  destination: Boolean(document.querySelector('.wb-main')),
  preface: Boolean(document.querySelector('[data-wb-preface]')),
  overlay: Boolean(document.querySelector('.home-transition')),
}));
await homePage.waitForSelector('.home-transition[data-entry-transition-phase="revealing"]', { timeout: 5000 });
await homePage.waitForSelector('.home-transition', { state: 'detached', timeout: 5000 });
const transitionMs = Date.now() - start;
await homePage.waitForTimeout(250);
const workbench = await homePage.evaluate(() => ({
  heading: document.querySelector('.wb-lead h1')?.textContent?.trim(),
  preface: document.querySelector('[data-wb-preface]')?.textContent?.replace(/\s+/g, ' ').trim() ?? '',
  prefaceItems: document.querySelectorAll('.wb-preface-item').length,
  findings: document.querySelectorAll('.insight').length,
  tabs: Array.from(document.querySelectorAll('[data-workspace-tab]')).map((node) => node.getAttribute('data-workspace-tab')),
}));
await homePage.locator('[data-evidence-bag] > summary').click();
await homePage.locator('.workspace-bag-details').first().locator('summary').click();
await homePage.waitForTimeout(100);
const lineage = await homePage.evaluate(() => {
  const detail = document.querySelector('.workspace-bag-details');
  return {
    id: detail?.getAttribute('data-lineage-id') ?? '',
    refs: Array.from(detail?.querySelectorAll('.workspace-bag-ref') ?? []).map((node) => ({
      kind: node.getAttribute('data-lineage-kind'),
      href: node.getAttribute('href'),
    })),
    count: detail?.querySelector('[data-lineage-count]')?.getAttribute('data-lineage-count') ?? '',
  };
});
await homePage.locator('[data-evidence-bag] > summary').click();
await homePage.locator('[data-workspace-backup] > summary').click();
await homePage.waitForTimeout(100);
const backup = await homePage.evaluate(() => ({
  buttons: Array.from(document.querySelectorAll('.workspace-backup-action')).map((node) => node.textContent?.replace(/\s+/g, ' ').trim()),
  copy: document.querySelector('.workspace-backup-copy')?.textContent?.replace(/\s+/g, ' ').trim() ?? '',
}));

// 2. Fresh project context for report, guide, case study, PRD and AI quality.
const pageContext = await browser.newContext({ viewport: { width: 1440, height: 1000 }, locale: 'zh-CN' });
const page = watch(await pageContext.newPage());

await page.goto(`${siteUrl}/#/report`, { waitUntil: 'load', timeout: 120000 });
await page.waitForSelector('.report-topbar', { timeout: 30000 });
await page.waitForTimeout(400);
const report = await page.evaluate(() => ({
  current: document.querySelector('.report-topbar .wb-current')?.textContent?.trim(),
  paperTitle: document.querySelector('.paper-title')?.textContent?.trim(),
  tabs: Array.from(document.querySelectorAll('[data-workspace-tab]')).map((node) => node.getAttribute('data-workspace-tab')),
}));

await page.goto(`${siteUrl}/#/guide`, { waitUntil: 'load', timeout: 120000 });
await page.waitForSelector('.guide-step-list', { timeout: 30000 });
const guide = await page.evaluate(() => ({
  heading: document.querySelector('.guide-intro h1')?.textContent?.trim(),
  steps: document.querySelectorAll('.guide-step').length,
  images: document.querySelectorAll('.guide-shot img').length,
  links: Array.from(document.querySelectorAll('.guide-top-nav a')).map((node) => node.getAttribute('href')),
}));

await page.goto(`${siteUrl}/#/case-study`, { waitUntil: 'load', timeout: 120000 });
await page.waitForSelector('.case-section', { timeout: 30000 });
const caseStudy = await page.evaluate(() => ({
  heading: document.querySelector('.case-intro h1')?.textContent?.trim(),
  sections: document.querySelectorAll('.case-section').length,
  faqs: document.querySelectorAll('.case-faq details').length,
  hasRealEvaluation: Boolean(document.querySelector('.case-main')?.textContent?.includes('第一次真实 AI 评测')),
  hasFailAndRetest: Boolean(document.querySelector('.case-main')?.textContent?.includes('7/8') && document.querySelector('.case-main')?.textContent?.includes('8/8')),
}));

await page.goto(`${siteUrl}/#/prd`, { waitUntil: 'load', timeout: 120000 });
await page.waitForSelector('[data-prd-page]', { timeout: 30000 });
await page.locator('[data-prd-input="productName"]').fill('线上验证项目');
await page.locator('[data-prd-generate]').click();
await page.waitForSelector('[data-prd-draft]', { timeout: 30000 });
const prd = await page.evaluate(() => ({
  sections: document.querySelectorAll('[data-prd-section]').length,
  evidenceOptions: document.querySelectorAll('.prd-evidence-option input').length,
  hasBoundary: Boolean(document.querySelector('[data-prd-section="ai-boundary"] textarea')?.value.includes('AI 负责')),
  hasToConfirm: Boolean(document.querySelector('[data-prd-draft]')?.textContent?.includes('待确认')),
}));

await page.goto(`${siteUrl}/#/eval`, { waitUntil: 'load', timeout: 120000 });
await page.waitForSelector('[data-eval-page]', { timeout: 30000 });
await page.locator('[data-eval-run="rule"]').click();
await page.waitForSelector('[data-eval-results]', { timeout: 30000 });
await page.waitForTimeout(200);
const evaluation = await page.evaluate(() => ({
  cases: document.querySelectorAll('[data-eval-case-id]').length,
  passes: document.querySelectorAll('[data-eval-case-id][data-eval-status="pass"]').length,
  hero: document.querySelector('.lab-stat--hero .lab-stat-value')?.textContent?.trim(),
  hasRegressionPanel: Boolean(document.querySelector('[data-eval-regression]')),
  feedback: Boolean(document.querySelector('[data-eval-feedback]')),
  redteam: Boolean(document.querySelector('[data-eval-redteam]')),
}));

// This expected 401 is a health check, not an application error; run it on an
// unwatched page so it does not pollute the console-error budget above.
const proxyContext = await browser.newContext({ locale: 'zh-CN' });
const proxyPage = await proxyContext.newPage();
await proxyPage.goto(`${siteUrl}/`, { waitUntil: 'load', timeout: 120000 });
const proxyWithoutKey = await proxyPage.evaluate(async () => {
  const response = await fetch('/zhipu-api/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{}',
  });
  return { status: response.status, body: await response.text() };
});
await proxyContext.close();

// 3. Mobile: home and workbench must not overflow.
const mobileContext = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'zh-CN' });
const mobile = watch(await mobileContext.newPage());
await mobile.goto(`${siteUrl}/#/workbench`, { waitUntil: 'load', timeout: 120000 });
await mobile.waitForSelector('[data-wb-preface]', { timeout: 30000 });
await mobile.waitForTimeout(350);
const mobileWorkbench = await mobile.evaluate(() => ({
  overflow: document.documentElement.scrollWidth - window.innerWidth,
  preface: Boolean(document.querySelector('[data-wb-preface]')),
  items: document.querySelectorAll('.wb-preface-item').length,
}));

check(home.heading?.includes('从证据到 AI 功能'), 'home: new hero claim is missing');
check(home.title.includes('有据 Agent') && home.brand.includes('有据 Agent'), 'home: the Youju Agent brand/name is missing');
check(home.workflowSteps === 4, 'home: four workflow stages are missing');
check(home.secondaryButtons.length === 2 && home.secondaryButtons.every((button) => button.weight === '600'), 'home: secondary entry buttons are not emphasized');
check(holding.hash === '#/workbench' && holding.destination && holding.preface && holding.overlay, 'transition: destination does not mount under the holding gate');
check(transitionMs >= 700 && transitionMs <= 2600, `transition: unexpected handoff duration ${transitionMs}ms`);
check(!workbench.prefaceItems || workbench.prefaceItems === 3, 'workbench: preface is incomplete');
check(workbench.preface.includes('你是负责内容增长复盘的业务负责人') && workbench.preface.includes('不替你拍板'), 'workbench: preface copy is missing');
check(workbench.findings === 5, `workbench: expected 5 findings, got ${workbench.findings}`);
check(workbench.tabs.join(',') === 'workbench,report,prd,eval', 'workbench: stage tabs are missing');
check(lineage.id === 'trend' && lineage.refs.length >= 2 && lineage.count === String(lineage.refs.length), 'lineage: live evidence references are missing');
check(lineage.refs.some((ref) => ref.kind === 'brief' && ref.href?.startsWith('#/report?focus=report-finding-')) && lineage.refs.some((ref) => ref.kind === 'eval'), 'lineage: live references lack brief/eval deep links');
check(backup.buttons.length === 3 && backup.buttons.join(',') === '导出工作区,导入工作区,清空工作区', 'backup: live workspace backup actions are missing');
check(backup.copy.includes('不包含 API Key') && backup.copy.includes('上传的 CSV'), 'backup: live copy does not state the excluded sensitive scope');
check(report.current === '决策简报', `report: expected 决策简报 heading, got ${report.current}`);
check(Boolean(report.paperTitle), 'report: the decision-brief paper did not render');
check(guide.steps === 9 && guide.images >= 6, `guide: expected 9 steps and 6 images, got ${guide.steps}/${guide.images}`);
check(caseStudy.sections >= 11 && caseStudy.faqs === 7, 'case study: sections or FAQs are incomplete');
check(caseStudy.hasRealEvaluation && caseStudy.hasFailAndRetest, 'case study: real model evidence is missing');
check(prd.sections === 10 && prd.evidenceOptions >= 5 && prd.hasBoundary && prd.hasToConfirm, 'PRD: generation is incomplete');
check(evaluation.cases === 8 && evaluation.passes === 8 && evaluation.hero === '8/8', 'AI quality: live rule baseline is not 8/8');
check(evaluation.hasRegressionPanel && evaluation.feedback && evaluation.redteam, 'AI quality: feedback, redteam or regression panels are missing');
check(proxyWithoutKey.status === 401, `Zhipu bridge: expected 401 without a visitor key, got ${proxyWithoutKey.status}`);
check(mobileWorkbench.overflow <= 1 && mobileWorkbench.preface && mobileWorkbench.items === 3, 'mobile workbench: preface overflows or is missing');
check(errors.length === 0, `console/page errors: ${errors.join(' | ')}`);
check(external.length === 0, `unexpected external requests: ${external.join(' | ')}`);

console.log(JSON.stringify({
  siteUrl,
  home,
  holding,
  transitionMs,
  workbench: { heading: workbench.heading, prefaceItems: workbench.prefaceItems, findings: workbench.findings, tabs: workbench.tabs },
  lineage,
  backup,
  report,
  guide,
  caseStudy,
  prd,
  evaluation,
  proxyWithoutKey,
  mobileWorkbench,
  errors,
  external,
  failures,
}, null, 2));

await homeContext.close();
await pageContext.close();
await mobileContext.close();
await browser.close();
if (failures.length) process.exitCode = 1;
