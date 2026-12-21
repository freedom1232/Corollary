import { chromium } from '@playwright/test';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';

const root = path.resolve(import.meta.dirname, '..');
const fileUrl = pathToFileURL(path.join(root, 'dist', 'index.html')).href;
const outDir = path.join(root, 'shots');
const browser = await chromium.launch({
  channel: 'msedge',
  headless: true,
  args: [
    '--enable-webgl',
    '--ignore-gpu-blocklist',
  ],
});

const failures = [];
const requests = [];
const external = [];
const consoleErrors = [];

async function newOfflinePage(viewport, locale = 'zh-CN') {
  const context = await browser.newContext({
    viewport,
    deviceScaleFactor: 1,
    locale,
    offline: true,
  });
  const page = await context.newPage();
  page.on('request', (request) => {
    const url = request.url();
    requests.push(url);
    if (/^https?:/i.test(url)) external.push(url);
  });
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text());
  });
  page.on('pageerror', (error) => consoleErrors.push(error.message));
  return { context, page };
}

// 1. The built file must load the instrument-bench home with the network disabled.
{
  const { context, page } = await newOfflinePage({ width: 1440, height: 900 });
  await page.goto(`${fileUrl}#/`, { waitUntil: 'load' });
  await page.waitForTimeout(1900);
  const state = await page.evaluate(() => ({
    home: Boolean(document.querySelector('.home')),
    claim: document.querySelector('.home-claim')?.textContent?.replace(/\s+/g, ' ').trim(),
    entries: document.querySelectorAll('.home-entries .entry').length,
    loader: Boolean(document.querySelector('.loader')),
    canvas: Boolean(document.querySelector('.northline canvas')),
    font: document.fonts.check('16px "Manrope"'),
    monoFont: document.fonts.check('16px "Atkinson Hyperlegible Mono"'),
    cjkFont: document.fonts.check('16px "Noto Sans SC"'),
    width: document.documentElement.scrollWidth,
    viewport: window.innerWidth,
  }));
  console.log('offline home', JSON.stringify(state));
  if (!state.home || !state.claim) failures.push('home did not boot offline');
  if (state.entries !== 3) failures.push('home should expose three entry points');
  if (state.loader || state.canvas) failures.push('home still mounts the removed loader or canvas scene');
  if (!state.font || !state.monoFont || !state.cjkFont) failures.push('embedded fonts did not load offline');
  await page.locator('.entry--primary').hover();
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(outDir, 'home-hover.png') });
  await context.close();
}

// 1b. Reduced-motion: the home must still render without the removed canvas scene.
{
  const { context, page } = await newOfflinePage({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(`${fileUrl}#/`, { waitUntil: 'load' });
  await page.waitForTimeout(1900);
  const reduced = await page.evaluate(() => ({
    home: Boolean(document.querySelector('.home')),
    claim: document.querySelector('.home-claim')?.textContent?.trim(),
    canvas: Boolean(document.querySelector('.northline canvas')),
  }));
  if (!reduced.home || !reduced.claim) failures.push('reduced-motion home did not render');
  if (reduced.canvas) failures.push('home still mounts the removed canvas under reduced motion');
  await page.screenshot({ path: path.join(outDir, 'home-reduced.png') });
  await context.close();
}

// 2. Adopt an insight, check the count updates, and verify the report flow.
{
  const { context, page } = await newOfflinePage({ width: 1440, height: 900 });
  await page.goto(`${fileUrl}#/workbench`, { waitUntil: 'load' });
  await page.waitForTimeout(800);
  const defaultLede = await page.locator('.wb-lede').innerText();
  if (!defaultLede.includes('阅读率四周下降 3.4 个百分点')) {
    failures.push('bundled sample did not keep the authored synthesis');
  }
  const before = await page.locator('.wb-report-count').innerText();
  await page.locator('.adopt-button').last().click();
  const after = await page.locator('.wb-report-count').innerText();
  console.log('adopt count', before, '->', after);
  if (before !== '5' || after !== '4') failures.push('adopt count did not update to 4');
  await page.goto(`${fileUrl}#/report`, { waitUntil: 'load' });
  await page.waitForTimeout(500);
  const count = await page.locator('.paper-finding').count();
  if (count !== 4) failures.push(`report should contain 4 findings, found ${count}`);
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: '导出 .md' }).click();
  const download = await downloadPromise;
  const downloadPath = await download.path();
  if (downloadPath) {
    const content = fs.readFileSync(downloadPath, 'utf8');
    if (!content.includes('阅读率在退潮')) failures.push('exported markdown is missing the title');
  } else {
    failures.push('export did not produce a download');
  }
  await page.screenshot({ path: path.join(outDir, 'report-edited-state.png') });
  await context.close();
}

// 2b. The report framing follows the adopted set, not only the active request.
{
  const { context, page } = await newOfflinePage({ width: 1440, height: 900 });
  await page.goto(`${fileUrl}#/workbench`, { waitUntil: 'load' });
  await page.waitForTimeout(700);
  const initial = await page.evaluate(() => ({
    title: document.querySelector('.report-peek-title')?.textContent?.trim(),
    count: document.querySelector('.wb-report-count')?.textContent?.trim(),
  }));
  if (initial.title !== '阅读率在退潮，搜索在增长。') {
    failures.push('default report preview does not use the authored title');
  }
  await page.locator('.adopt-button').first().click();
  await page.waitForTimeout(300);
  const adopted = await page.evaluate(() => ({
    title: document.querySelector('.report-peek-title')?.textContent?.trim(),
    count: document.querySelector('.wb-report-count')?.textContent?.trim(),
  }));
  console.log('adopted framing', JSON.stringify({ initial, adopted }));
  if (adopted.count !== '4') failures.push('report preview count did not follow adoption');
  if (adopted.title === initial.title) failures.push('report preview title ignored the adopted subset');
  if (adopted.title !== '搜索是安静的反向支撑。') {
    failures.push('adopted-subset report title did not use the remaining structure finding');
  }
  await page.goto(`${fileUrl}#/report`, { waitUntil: 'load' });
  await page.waitForTimeout(350);
  const report = await page.evaluate(() => ({
    title: document.querySelector('.paper-title')?.textContent?.trim(),
    findings: document.querySelectorAll('.paper-finding').length,
    findingTitles: Array.from(document.querySelectorAll('.paper-finding h2')).map((node) => node.textContent?.trim()),
    toolbar: document.querySelector('.report-toolbar-status')?.textContent?.replace(/\s+/g, ' ').trim(),
  }));
  console.log('adopted report framing', JSON.stringify(report));
  if (report.title !== adopted.title) failures.push('report title did not match the adopted-subset preview');
  if (report.findings !== 4) failures.push('adopted report should contain 4 findings');
  if (report.findingTitles.includes('曝光没退，阅读率先退。')) {
    failures.push('un-adopted trend finding still appears in the report');
  }
  if (!report.toolbar?.includes('4/5')) failures.push('report toolbar lost the active finding total after adoption');
  await page.locator('[data-workspace-tab="workbench"]').click();
  await page.waitForFunction(() => Boolean(document.querySelector('.wb-main')));
  await page.locator('.adopt-button').first().click();
  await page.waitForTimeout(300);
  const restored = await page.evaluate(() => ({
    title: document.querySelector('.report-peek-title')?.textContent?.trim(),
    count: document.querySelector('.wb-report-count')?.textContent?.trim(),
  }));
  if (restored.title !== initial.title || restored.count !== '5') {
    failures.push('re-adopting the trend finding did not restore the authored report framing');
  }
  await context.close();
}

// 3. Report editing, the empty-report state and the illustrated guide.
{
  const { context, page } = await newOfflinePage({ width: 1440, height: 900 });
  await page.goto(`${fileUrl}#/workbench`, { waitUntil: 'load' });
  await page.waitForTimeout(600);
  const buttons = page.locator('.adopt-button[aria-pressed="true"]');
  for (let i = await buttons.count(); i > 0; i -= 1) {
    await buttons.nth(i - 1).click();
  }
  await page.goto(`${fileUrl}#/report`, { waitUntil: 'load' });
  await page.waitForTimeout(300);
  const emptyVisible = await page.locator('.report-empty').isVisible();
  if (!emptyVisible) failures.push('empty report state not shown after un-adopting everything');
  await page.goto(`${fileUrl}#/guide`, { waitUntil: 'load' });
  await page.waitForTimeout(400);
  const guide = await page.evaluate(() => ({
    heading: document.querySelector('.guide-intro h1')?.textContent?.trim() ?? '',
    images: document.querySelectorAll('.guide-shot img').length,
    links: Array.from(document.querySelectorAll('a')).map((element) => element.getAttribute('href') ?? ''),
  }));
  console.log('guide heading', guide.heading, 'images', guide.images);
  if (!guide.heading.includes('9 步')) failures.push('illustrated guide did not open');
  if (guide.images < 6) failures.push('the guide is missing its example images');
  if (guide.links.some((href) => /^(mailto:|tel:)/i.test(href) || href.includes('github.com') || href === '#/about')) {
    failures.push('the guide contains a personal contact link or the removed About entry');
  }
  await page.goto(`${fileUrl}#/case-study`, { waitUntil: 'load' });
  await page.waitForTimeout(300);
  const caseStudy = await page.evaluate(() => ({
    heading: document.querySelector('.case-intro h1')?.textContent?.trim() ?? '',
    sections: document.querySelectorAll('.case-section').length,
    faqs: document.querySelectorAll('.case-faq details').length,
    panels: document.querySelectorAll('.what-panel').length,
    primerQuestions: document.querySelectorAll('.primer-questions li').length,
  }));
  console.log('product case', JSON.stringify(caseStudy));
  if (!caseStudy.heading.includes('AI 产品工作流')) failures.push('the product case page did not open');
  if (caseStudy.sections < 11 || caseStudy.faqs !== 7) failures.push('the product case is missing its sections or FAQ');
  if (caseStudy.panels !== 4 || caseStudy.primerQuestions !== 3) failures.push('the moved explanation blocks are missing from the product case');
  if (!guide.links.includes('#/case-study')) failures.push('the product case entry link is missing from the guide');
  await context.close();
}

// 4. Editing the report title changes its status.
{
  const { context, page } = await newOfflinePage({ width: 1440, height: 900 });
  await page.goto(`${fileUrl}#/report`, { waitUntil: 'load' });
  await page.waitForTimeout(500);
  await page.getByRole('button', { name: '编辑', exact: true }).click();
  const titleInput = page.locator('.paper-title-input');
  await titleInput.fill('A headline I rewrote');
  await titleInput.blur();
  const status = await page.locator('.report-toolbar-status').innerText();
  console.log('report edit status', status);
  if (!status.includes('已由你改写')) failures.push('report title edit did not update status');
  await context.close();
}

// 5. The home primary entry hands off to the sample workbench with the audit hint.
{
  const { context, page } = await newOfflinePage({ width: 1440, height: 900 });
  await page.goto(`${fileUrl}#/`, { waitUntil: 'load' });
  await page.waitForTimeout(800);
  const homeEntry = await page.evaluate(() => ({
    primaryTag: document.querySelector('.entry--primary')?.tagName ?? null,
    primaryText: document.querySelector('.entry--primary')?.textContent?.replace(/\s+/g, ' ').trim() ?? '',
    entryCount: document.querySelectorAll('.home-entries .entry').length,
    canvas: Boolean(document.querySelector('.northline canvas')),
    loader: Boolean(document.querySelector('.loader')),
  }));
  console.log('home entry', JSON.stringify(homeEntry));
  if (homeEntry.primaryTag !== 'BUTTON') failures.push('home primary entry should be a native button');
  if (!homeEntry.primaryText.includes('用样例数据开始')) failures.push('home primary entry label is missing');
  if (homeEntry.entryCount !== 3) failures.push('home should expose exactly three entries');
  if (homeEntry.canvas || homeEntry.loader) failures.push('home still mounts the removed loader/canvas');

  await page.locator('.entry--primary').click();
await page.waitForFunction(
  () => location.hash === '#/workbench' && Boolean(document.querySelector('.wb-main')),
  null,
  { timeout: 6000 },
);
await page.waitForSelector('.home-transition', { state: 'detached', timeout: 2500 });
const started = await page.evaluate(() => ({
    selected: document.querySelectorAll('.adopt-button[aria-pressed="true"]').length,
    cards: document.querySelectorAll('.insight').length,
    hint: document.querySelectorAll('.audit-annotation').length,
  }));
  console.log('primary sample start', JSON.stringify(started));
  if (started.selected !== 0) failures.push('primary sample path did not start with zero selected findings');
  if (started.cards !== 5) failures.push('primary sample path did not show the five findings');
  if (started.hint !== 1) failures.push('the first audit annotation should appear once');
  const audit = page.locator('.insight--driver .audit-button');
  const auditBox = await audit.boundingBox();
  if (!auditBox || auditBox.height < 44) failures.push('audit button is smaller than 44px high');
  await audit.click();
  await page.waitForTimeout(400);
  if ((await audit.getAttribute('aria-expanded')) !== 'true') failures.push('audit button did not open');
  if ((await audit.innerText()).includes('收起依据') === false) failures.push('audit button did not switch to close label');
  if ((await page.locator('.audit-annotation').count()) !== 0) failures.push('audit annotation was not removed after opening');
  const auditText = await page.locator('.insight--driver .insight-audit').innerText();
  if (!auditText.includes('2,190') || !auditText.includes('3,285') || !auditText.includes('66.6667%')) {
    failures.push('the driver audit does not show its exact formula');
  }
  await context.close();
}

// 6. Analysis setup: four steps, stateful options, live KPI and workbench handoff.
{
  const { context, page } = await newOfflinePage({ width: 1440, height: 900 });
  await page.goto(`${fileUrl}#/configure`, { waitUntil: 'load' });
  await page.waitForTimeout(1800);
  const entry = await page.evaluate(() => ({
    step: document.querySelector('.cf-step-tab.is-current .cf-step-label')?.textContent?.trim(),
    kpi: document.querySelector('.cf-kpi-value')?.textContent?.trim(),
    canvas: Boolean(document.querySelector('.cf-artifact-host canvas')),
    fallback: Boolean(document.querySelector('.cf-artifact-fallback')),
    title: document.title,
    overflowX: document.documentElement.scrollWidth - window.innerWidth,
    scrollHeight: document.documentElement.scrollHeight,
    innerHeight: window.innerHeight,
  }));
  console.log('configure entry', JSON.stringify(entry));
  if (entry.step !== '对比时间') failures.push('configurator did not open on the compare-time step');
  if (entry.kpi !== '512') failures.push('configurator did not start with 512 rows compared');
  if (!entry.canvas || entry.fallback) failures.push('configurator evidence artifact did not render');
  if (entry.overflowX > 1) failures.push('configurator has horizontal overflow at desktop');
  if (entry.scrollHeight > entry.innerHeight + 180) failures.push('configurator should stay reasonably close to one desktop screen');

  await page.locator('.cf-option', { hasText: '最近 6 周对比前 6 周' }).click();
  await page.waitForTimeout(250);
  const allWeeks = await page.locator('.cf-kpi-value').innerText();
  if (allWeeks.trim() !== '768') failures.push('configurator window choice did not update rows compared');

  await page.locator('input[name="cf-window"][value="full"]').focus();
  await page.keyboard.press('ArrowDown');
  await page.waitForTimeout(250);
  const arrowChoice = await page.locator('.cf-kpi-value').innerText();
  if (arrowChoice.trim() !== '256') failures.push('configurator radio options did not respond to arrow keys');

  await page.getByRole('button', { name: '下一步', exact: true }).click();
  await page.waitForTimeout(500);
  if ((await page.locator('.cf-step-tab.is-current .cf-step-label').innerText()).trim() !== '分析问题') {
    failures.push('configurator Next did not reach the questions step');
  }
  if ((await page.locator('.cf-kpi-value').innerText()).trim() !== '5 / 5') {
    failures.push('configurator did not start with all five skills selected');
  }
  for (const skill of ['拆解变化', '异常']) {
    await page.locator('.cf-option--skill', { hasText: skill }).click();
  }
  await page.waitForTimeout(350);
  if ((await page.locator('.cf-kpi-value').innerText()).trim() !== '3 / 5') {
    failures.push('configurator skill selection did not update the live preview');
  }

  await page.getByRole('button', { name: '下一步', exact: true }).click();
  await page.waitForTimeout(450);
  if ((await page.locator('.cf-step-tab.is-current .cf-step-label').innerText()).trim() !== '证据') {
    failures.push('configurator Next did not reach the Evidence step');
  }
  await page.locator('.cf-option', { hasText: '只看关键数字' }).click();
  await page.waitForTimeout(300);
  if ((await page.locator('.cf-kpi-value').innerText()).trim() !== '3') {
    failures.push('configurator evidence choice did not update the evidence-point KPI');
  }

  await page.getByRole('button', { name: '下一步', exact: true }).click();
  await page.waitForTimeout(600);
  if (!(await page.locator('.cf-finish').isVisible())) failures.push('configurator finish panel is missing');
  if ((await page.locator('.cf-step-tab.is-current .cf-step-label').innerText()).trim() !== '报告') {
    failures.push('configurator Next did not reach the report-format step');
  }
  await page.locator('.cf-option', { hasText: '决策备忘' }).click();
  await page.waitForTimeout(300);
  if ((await page.locator('.cf-kpi-value').innerText()).trim() !== '决策备忘') {
    failures.push('configurator report choice did not update the finish preview');
  }
  await page.screenshot({ path: path.join(outDir, 'configure-qa-finish.png') });

  await page.getByRole('button', { name: '重新分析', exact: true }).click();
  await page.waitForFunction(() => Boolean(document.querySelector('.wb-main')), null, { timeout: 8000 });
  if (!(await page.locator('.wb-main').isVisible())) {
    failures.push('configurator finish did not open the workbench');
  }
  if (!page.url().endsWith('#/workbench')) failures.push('configurator finish landed on the wrong route');
  // The KPI figures animate up to their final strings; wait for every count-up to
  // land before the values are read (the copy assertions below are unchanged).
  try {
    await page.waitForFunction(
      () =>
        Array.from(document.querySelectorAll('.kpi-value')).every(
          (node) => node.querySelector('[data-countup-done="true"]') !== null,
        ),
      null,
      { timeout: 6000 },
    );
  } catch {
    failures.push('workbench: KPI count-up did not finish before the values were read');
  }
  const configured = await page.evaluate(() => ({
    windowId: document.querySelector('.wb')?.getAttribute('data-window'),
    evidenceMode: document.querySelector('.wb')?.getAttribute('data-evidence-mode'),
    reportMode: document.querySelector('.wb')?.getAttribute('data-report-mode'),
    micro: document.querySelector('.wb-lead .micro')?.textContent?.trim(),
    insights: document.querySelectorAll('.insight').length,
    evidenceItems: document.querySelectorAll('.evidence-item').length,
    reportCount: document.querySelector('.wb-report-count')?.textContent?.trim(),
    kpis: Array.from(document.querySelectorAll('.kpi-value')).map((node) => node.textContent?.trim()),
    configureLink: document.querySelector('.wb-top-config')?.getAttribute('href'),
    lede: document.querySelector('.wb-lede')?.textContent?.trim(),
    titles: Array.from(document.querySelectorAll('.insight-title')).map((node) => node.textContent?.trim() ?? ''),
  }));
  console.log('configured workbench', JSON.stringify(configured));
  if (configured.windowId !== 'latest') failures.push('configured window did not reach the workbench');
  if (configured.evidenceMode !== 'headline') failures.push('configured evidence mode did not reach the workbench');
  if (configured.reportMode !== 'memo') failures.push('configured report mode did not reach the workbench');
  if (configured.micro !== '两周复盘') failures.push('configured window heading is missing in the workbench');
  if (configured.insights !== 3) failures.push(`configured skills should produce 3 findings, found ${configured.insights}`);
  if (configured.evidenceItems !== 3) failures.push(`headline evidence should show 3 evidence rows, found ${configured.evidenceItems}`);
  if (configured.reportCount !== '3') failures.push('selected skills were not adopted for the configured report');
  if (!configured.kpis.includes('110.6万')) failures.push('configured window did not recompute the KPI values');
  if (configured.configureLink !== '#/configure') failures.push('workbench reconfigure link is missing');
  if (!configured.lede || configured.lede === configured.titles.join('')) {
    failures.push('generated workbench lede is still a title list');
  }
  if (!configured.lede?.includes('单次咨询成本')) {
    failures.push('generated workbench lede should synthesize the efficiency finding');
  }
  await page.screenshot({ path: path.join(outDir, 'configure-qa-workbench.png') });

  await page.goto(`${fileUrl}#/report`, { waitUntil: 'load' });
  await page.waitForTimeout(500);
  const configuredReport = await page.evaluate(() => ({
    reportMode: document.querySelector('.report-paper')?.getAttribute('data-report-mode'),
    findings: document.querySelectorAll('.paper-finding').length,
    figures: document.querySelectorAll('.paper-figure').length,
    closing: document.querySelectorAll('.paper-closing').length,
    evidence: document.querySelectorAll('.paper-evidence > div').length,
    hasMethod: (document.querySelector('.paper-footer')?.textContent ?? '').includes('阅读率 = '),
    standfirst: document.querySelector('.paper-standfirst')?.textContent?.trim(),
    titles: Array.from(document.querySelectorAll('.paper-finding h2')).map((node) => node.textContent?.trim() ?? ''),
    actions: Array.from(document.querySelectorAll('.paper-next li')).map((node) => ({
      type: node.querySelector('.next-type')?.textContent?.trim() ?? '',
      action: node.lastElementChild?.textContent?.trim() ?? '',
    })),
  }));
  console.log('configured report', JSON.stringify(configuredReport));
  if (configuredReport.reportMode !== 'memo') failures.push('configured report mode did not reach the report');
  if (configuredReport.findings !== 3) failures.push('configured report should contain 3 findings');
  if (configuredReport.figures !== 0) failures.push('decision memo should not render charts');
  if (configuredReport.closing !== 0) failures.push('decision memo should not render its closing');
  if (configuredReport.evidence !== 3) failures.push('headline evidence mode did not reach the report');
  if (configuredReport.hasMethod) failures.push('decision memo should not render the method note');
  if (!configuredReport.standfirst || configuredReport.standfirst === configuredReport.titles.join('')) {
    failures.push('generated report standfirst is still a title list');
  }
  if (!configuredReport.standfirst?.includes('单次咨询成本')) {
    failures.push('generated report standfirst should synthesize the efficiency finding');
  }
  const configuredAction = (type) =>
    configuredReport.actions.find((item) => item.type === type)?.action ?? '';
  const configuredTrendAction = configuredAction('趋势');
  if (
    !configuredTrendAction.includes('整体阅读率持平') ||
    !configuredTrendAction.includes('推荐渠道里的视频') ||
    !configuredTrendAction.includes('个百分点')
  ) {
    failures.push('flat-window trend action did not name the offsetting content × channel moves');
  }
  const configuredStructureAction = configuredAction('结构');
  if (
    !configuredStructureAction.includes('新增 90 条咨询') ||
    !configuredStructureAction.includes('是否可重复')
  ) {
    failures.push('structure action did not state the new leads and the repeatability check');
  }
  const configuredEfficiencyAction = configuredAction('效率');
  if (
    !configuredEfficiencyAction.includes('单次咨询成本下降') ||
    !configuredEfficiencyAction.includes('活动渠道里的视频')
  ) {
    failures.push('efficiency action did not name the costliest segment on a falling cost line');
  }
  await page.screenshot({ path: path.join(outDir, 'configure-qa-report.png') });
  await context.close();
}

// 6b. Caveat-first evidence and the working brief are applied to both product surfaces.
{
  const { context, page } = await newOfflinePage({ width: 1440, height: 900 });
  await page.goto(`${fileUrl}#/configure`, { waitUntil: 'load' });
  await page.waitForTimeout(900);
  await page.locator('.cf-step-tab').nth(2).click();
  await page.waitForTimeout(350);
  await page.locator('.cf-option', { hasText: '先看边界' }).click();
  await page.locator('.cf-step-tab').nth(3).click();
  await page.waitForTimeout(350);
  await page.locator('.cf-option', { hasText: '工作简报' }).click();
  await page.getByRole('button', { name: '重新分析', exact: true }).click();
  await page.waitForFunction(() => Boolean(document.querySelector('.wb-main')));
  await page.waitForTimeout(350);
  const workbench = await page.evaluate(() => ({
    caveatFirst: document.querySelector('.insight-copy')?.classList.contains('is-caveat-first'),
    charts: document.querySelectorAll('.insight-figure .chart').length,
    insights: document.querySelectorAll('.insight').length,
  }));
  console.log('brief workbench', JSON.stringify(workbench));
  if (!workbench.caveatFirst) failures.push('caveat-first evidence mode did not reach the workbench');
  if (workbench.charts !== 5 || workbench.insights !== 5) {
    failures.push('working brief workbench did not keep all findings and charts');
  }
  await page.goto(`${fileUrl}#/report`, { waitUntil: 'load' });
  await page.waitForTimeout(400);
  const report = await page.evaluate(() => ({
    mode: document.querySelector('.report-paper')?.getAttribute('data-report-mode'),
    figures: document.querySelectorAll('.paper-figure').length,
    closings: document.querySelectorAll('.paper-closing').length,
    method: (document.querySelector('.paper-footer')?.textContent ?? '').includes('阅读率 = '),
  }));
  console.log('brief report', JSON.stringify(report));
  if (report.mode !== 'brief') failures.push('working brief mode did not reach the report');
  if (report.figures !== 5) failures.push('working brief should keep all five charts');
  if (report.closings !== 1) failures.push('working brief should keep its closing');
  if (report.method) failures.push('working brief should not render the method note');
  const briefDownload = page.waitForEvent('download');
  await page.getByRole('button', { name: '导出 .md' }).click();
  const briefMd = fs.readFileSync(await (await briefDownload).path(), 'utf8');
  if (!briefMd.includes('工作简报') || !briefMd.includes('四周复盘')) {
    failures.push('exported brief markdown did not name its window and format');
  }
  if (briefMd.includes('## 方法')) failures.push('exported brief markdown should not carry the method section');
  if (!briefMd.includes('> ')) failures.push('exported brief markdown lost its closing paragraph');
  await context.close();
}

// 6c. Reduced motion: configurator step content stays visible and animations rest.
{
  const { context, page } = await newOfflinePage({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(`${fileUrl}#/configure`, { waitUntil: 'load' });
  await page.waitForTimeout(1200);
  const reduced = await page.evaluate(() => {
    const body = document.querySelector('.cf-step-body');
    const reveal = document.querySelector('.cf-circle-reveal');
    return {
      bodyAnimation: body ? getComputedStyle(body).animationName : null,
      revealAnimation: reveal ? getComputedStyle(reveal).animationName : null,
      visible: Boolean(body && body.getBoundingClientRect().height > 0),
      canvas: Boolean(document.querySelector('.cf-artifact-host canvas')),
    };
  });
  console.log('configure reduced', JSON.stringify(reduced));
  if (reduced.bodyAnimation !== 'none' || reduced.revealAnimation !== 'none') {
    failures.push('configurator motion is still running under reduced motion');
  }
  if (!reduced.visible || !reduced.canvas) {
    failures.push('configurator reduced-motion state is missing content or artifact');
  }
  await context.close();
}

// 6d. CSV upload: infer the schema, correct a missed mapping, and carry the table into both surfaces.
{
  const { context, page } = await newOfflinePage({ width: 1440, height: 900 });
  const uploadDates = [
    '2026-09-21',
    '2026-09-28',
    '2026-10-05',
    '2026-10-12',
    '2026-10-19',
    '2026-10-26',
    '2026-11-02',
    '2026-11-09',
  ];
  const uploadRows = [];
  uploadDates.forEach((date, index) => {
    uploadRows.push(
      `"${date}","Video","Search",${1000 + index * 40},${420 - index * 8},${100 + index * 4},${22 + index}`,
    );
    uploadRows.push(
      `"${date}","Image + text","Recommendation",${1200 - index * 20},${520 - index * 9},${150 + index * 3},${31 - index * 2}`,
    );
  });
  const manualCsv = ['date,format,channel,impressions,reads,spend,bookings', ...uploadRows].join('\n');

  await page.goto(`${fileUrl}#/configure`, { waitUntil: 'load' });
  await page.waitForTimeout(900);
  await page.locator('.cf-source-button').click();
  await page.waitForSelector('.di-panel');
  const dialogEntry = await page.evaluate(() => ({
    modal: Boolean(document.querySelector('.di-panel')),
    title: document.querySelector('#di-title')?.textContent,
  }));
  console.log('upload dialog', JSON.stringify(dialogEntry));
  if (!dialogEntry.modal) failures.push('upload dialog did not open');

  await page.locator('.di-panel input[type="file"]').setInputFiles({
    name: 'qa-upload.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(manualCsv, 'utf8'),
  });
  await page.waitForSelector('.di-map-group');
  const inferred = await page.evaluate(() => ({
    leads: document.querySelector('#di-select-leads')?.value,
    count: document.querySelector('.di-count')?.textContent?.replace(/\s+/g, ' ').trim(),
    applyDisabled: document.querySelector('.di-actions .di-button--primary')?.hasAttribute('disabled'),
    required: document.querySelectorAll('.di-map-group:first-of-type .di-field').length,
    optional: document.querySelectorAll('.di-map-group:nth-of-type(2) .di-field').length,
  }));
  console.log('upload inferred', JSON.stringify(inferred));
  if (inferred.leads !== '') failures.push('upload inference should have missed the unmapped leads column');
  if (inferred.applyDisabled !== true) failures.push('upload apply should be disabled while a required field is unmapped');
  if (inferred.required !== 7 || inferred.optional !== 3) {
    failures.push('upload dialog did not show the expected required/optional field groups');
  }

  await page.locator('#di-select-leads').selectOption({ label: 'bookings' });
  await page.waitForSelector('.di-ready');
  const corrected = await page.evaluate(() => ({
    count: document.querySelector('.di-count')?.textContent?.replace(/\s+/g, ' ').trim(),
    ready: Boolean(document.querySelector('.di-ready')),
    applyDisabled: document.querySelector('.di-actions .di-button--primary')?.hasAttribute('disabled'),
  }));
  console.log('upload corrected', JSON.stringify(corrected));
  if (corrected.applyDisabled !== false) failures.push('upload apply did not enable after mapping the leads column');
  await page.screenshot({ path: path.join(outDir, 'upload-qa-dialog.png') });

  await page.getByRole('button', { name: '使用这张表', exact: true }).click();
  await page.waitForSelector('.di-panel', { state: 'detached' });
  await page.waitForFunction(() => document.querySelector('.cf')?.getAttribute('data-source') === 'upload');
  const uploaded = await page.evaluate(() => ({
    source: document.querySelector('.cf')?.getAttribute('data-source'),
    name: document.querySelector('.cf-source-name')?.textContent,
    meta: document.querySelector('.cf-source-meta')?.textContent,
    kpi: document.querySelector('.cf-kpi-value')?.textContent,
    windows: document.querySelectorAll('input[name="cf-window"]').length,
    windowLabels: Array.from(document.querySelectorAll('.cf-source ~ .cf-options .cf-option-label')).map((item) => item.textContent),
    chip: document.querySelector('.cf-chip')?.textContent,
  }));
  console.log('upload applied', JSON.stringify(uploaded));
  if (uploaded.source !== 'upload') failures.push('uploaded dataset did not reach the configurator');
  if (uploaded.kpi !== '16') failures.push('uploaded dataset did not recompute the rows-compared KPI');
  if (uploaded.windows !== 2) failures.push('an 8-week upload should expose two comparison windows');
  if (uploaded.meta !== '16 行 · 8 周') failures.push('uploaded dataset summary is incorrect');
  if (!uploaded.chip?.includes('上传文件')) failures.push('configurator chip did not report the uploaded CSV');
  await page.screenshot({ path: path.join(outDir, 'upload-qa-config.png') });

  await page.locator('.cf-step-tab').nth(3).click();
  await page.waitForTimeout(400);
  await page.getByRole('button', { name: '重新分析', exact: true }).click();
  await page.waitForFunction(() => Boolean(document.querySelector('.wb-main')));
  await page.waitForTimeout(400);
  const workbench = await page.evaluate(() => ({
    source: document.querySelector('.wb')?.getAttribute('data-dataset-source'),
    title: document.querySelector('.wb-dataset-title')?.textContent,
    file: document.querySelector('.wb-dataset-file')?.textContent,
    tags: Array.from(document.querySelectorAll('.wb-tags span')).map((item) => item.textContent),
    agent: Array.from(document.querySelectorAll('.agent-detail')).map((item) => item.textContent?.replace(/\s+/g, ' ').trim()),
    chip: document.querySelector('.wb-chip')?.textContent,
    formulas: document.querySelectorAll('.formula-list > div').length,
    insights: document.querySelectorAll('.insight').length,
    lede: document.querySelector('.wb-lede')?.textContent?.trim(),
    titles: Array.from(document.querySelectorAll('.insight-title')).map((node) => node.textContent?.trim() ?? ''),
  }));
  console.log('upload workbench', JSON.stringify(workbench));
  if (workbench.source !== 'upload') failures.push('uploaded dataset did not reach the workbench');
  if (workbench.title !== '上传的数据表') failures.push('workbench dataset title did not switch to the uploaded table');
  if (workbench.file !== 'qa-upload.csv') failures.push('workbench does not show the uploaded file name');
  if (workbench.agent[0] !== '1. 16 行 · 7 个字段') failures.push('workbench does not show the uploaded field count');
  if (workbench.agent[1] !== '2. 2 个维度 · 4 个度量') failures.push('workbench does not reflect the uploaded schema dimensions/measures');
  if (workbench.formulas !== 2) failures.push('workbench should hide the engagement formula when engagements were not mapped');
  if (workbench.insights !== 5) failures.push('workbench should still run all five findings on the upload');
  if (!workbench.chip?.includes('上传文件')) failures.push('workbench chip did not report the uploaded CSV');
  if (!workbench.lede || workbench.lede === workbench.titles.join('')) {
    failures.push('uploaded workbench lede is still a title list');
  }
  if (!workbench.lede?.includes('单次咨询成本')) {
    failures.push('uploaded workbench lede should synthesize the efficiency finding');
  }
  await page.screenshot({ path: path.join(outDir, 'upload-qa-workbench.png') });

  await page.goto(`${fileUrl}#/report`, { waitUntil: 'load' });
  await page.waitForTimeout(500);
  const report = await page.evaluate(() => ({
    source: document.querySelector('.report-page')?.getAttribute('data-dataset-source'),
    sourceLine: document.querySelector('.paper-source')?.textContent,
    method: document.querySelector('.paper-footer p')?.textContent,
    prototype: document.querySelector('.paper-prototype')?.textContent,
    standfirst: document.querySelector('.paper-standfirst')?.textContent?.trim(),
    titles: Array.from(document.querySelectorAll('.paper-finding h2')).map((node) => node.textContent?.trim() ?? ''),
    caveats: Array.from(document.querySelectorAll('.paper-caveat')).map((node) => node.textContent?.trim() ?? ''),
    actions: Array.from(document.querySelectorAll('.paper-next li')).map((node) => ({
      type: node.querySelector('.next-type')?.textContent?.trim() ?? '',
      action: node.lastElementChild?.textContent?.trim() ?? '',
    })),
  }));
  console.log('upload report', JSON.stringify(report));
  if (report.source !== 'upload') failures.push('uploaded dataset did not reach the report');
  if (!report.sourceLine?.includes('qa-upload.csv')) failures.push('report source does not name the uploaded file');
  if (!report.method?.includes('上传文件')) failures.push('report method does not describe the uploaded source');
  if (!report.prototype?.includes('上传 CSV')) failures.push('report prototype label did not switch for an upload');
  if (!report.standfirst || report.standfirst === report.titles.join('')) {
    failures.push('uploaded report standfirst is still a title list');
  }
  if (!report.standfirst?.includes('单次咨询成本')) {
    failures.push('uploaded report standfirst should synthesize the efficiency finding');
  }
  const anomalyAction = report.actions.find((item) => item.type === '异常')?.action ?? '';
  if (!anomalyAction.includes('搜索') || !anomalyAction.includes('11 月 9 日') || anomalyAction.includes('推荐')) {
    failures.push('generated anomaly action did not follow the uploaded anomaly segment');
  }
  const driverAction = report.actions.find((item) => item.type === '拆解变化')?.action ?? '';
  if (driverAction.includes('话题')) {
    failures.push('driver action mentioned a topic dimension that was not mapped');
  }
  const trendAction = report.actions.find((item) => item.type === '趋势')?.action ?? '';
  if (
    !trendAction.includes('搜索渠道里的视频') ||
    !trendAction.includes('7.7 个百分点') ||
    trendAction.includes('下滑最多的内容类型')
  ) {
    failures.push('trend action did not name the uploaded read-through mover and its point change');
  }
  if (
    !driverAction.includes('推荐渠道里的图文') ||
    !driverAction.includes('最大的渠道贡献项')
  ) {
    failures.push('driver action did not name the largest channel inside the driver content');
  }
  if (!anomalyAction.includes('中位数') || !anomalyAction.includes('6.9 个百分点')) {
    failures.push('anomaly action did not quantify the gap to its median');
  }
  const structureAction = report.actions.find((item) => item.type === '结构')?.action ?? '';
  if (
    !structureAction.includes('新增 16 条咨询') ||
    !structureAction.includes('是否可重复')
  ) {
    failures.push('uploaded structure action did not state the added leads and the repeatability check');
  }
  const efficiencyAction = report.actions.find((item) => item.type === '效率')?.action ?? '';
  if (
    !efficiencyAction.includes('推荐渠道里的图文') ||
    !efficiencyAction.includes('最贵的内容 × 渠道组合') ||
    !efficiencyAction.includes('57.7%')
  ) {
    failures.push('efficiency action did not name the costliest uploaded segment');
  }
  if (!report.caveats[1]?.includes('图文') || report.caveats[1]?.includes('视频')) {
    failures.push('driver caveat did not name the actual uploaded driver');
  }
  if (!report.caveats[3]?.includes('上传表')) {
    failures.push('structure caveat still described the bundled sample instead of the upload');
  }
  await page.screenshot({ path: path.join(outDir, 'upload-qa-report.png') });

  await page.locator('[data-workspace-tab="workbench"]').click();
  await page.waitForFunction(() => Boolean(document.querySelector('.wb-main')));
  await page.locator('.wb-top-config').click();
  await page.waitForFunction(() => Boolean(document.querySelector('.cf')));
  await page.waitForTimeout(400);
  await page.locator('.cf-source-link').click();
  await page.waitForFunction(() => document.querySelector('.cf')?.getAttribute('data-source') === 'sample');
  const reset = await page.evaluate(() => ({
    source: document.querySelector('.cf')?.getAttribute('data-source'),
    name: document.querySelector('.cf-source-name')?.textContent,
    kpi: document.querySelector('.cf-kpi-value')?.textContent,
    windows: document.querySelectorAll('input[name="cf-window"]').length,
    chip: document.querySelector('.cf-chip')?.textContent,
  }));
  console.log('upload reset', JSON.stringify(reset));
  if (reset.name !== '合成样本' || reset.kpi !== '512' || reset.windows !== 3) {
    failures.push('Use sample did not restore the bundled sample');
  }
  if (!reset.chip?.includes('固定样本')) failures.push('configurator chip did not return to the fixed sample');
  await context.close();
}

// 6e. CSV validation: a bad metric blocks apply and Escape closes the dialog.
{
  const { context, page } = await newOfflinePage({ width: 1440, height: 900 });
  const invalidCsv = [
    'date,format,channel,impressions,reads,leads,spend',
    '2026-09-21,Video,Search,1000,400,20,100',
    '2026-09-28,Video,Search,many,400,20,100',
    '2026-10-05,Video,Search,1000,400,20,100',
    '2026-10-12,Video,Search,1000,400,20,100',
  ].join('\n');
  await page.goto(`${fileUrl}#/configure`, { waitUntil: 'load' });
  await page.waitForTimeout(800);
  await page.locator('.cf-source-button').click();
  await page.waitForSelector('.di-panel');
  await page.locator('.di-panel input[type="file"]').setInputFiles({
    name: 'bad-value.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(invalidCsv, 'utf8'),
  });
  await page.waitForSelector('.di-issues');
  const invalid = await page.evaluate(() => ({
    issues: Array.from(document.querySelectorAll('.di-issues li')).map((item) => item.textContent),
    applyDisabled: document.querySelector('.di-actions .di-button--primary')?.hasAttribute('disabled'),
    count: document.querySelector('.di-count')?.textContent?.replace(/\s+/g, ' ').trim(),
  }));
  console.log('upload invalid metric', JSON.stringify(invalid));
  if (invalid.applyDisabled !== true) failures.push('upload with a non-numeric metric should remain disabled');
  if (!invalid.issues.some((message) => message?.includes('不是'))) {
    failures.push('upload validation did not report the invalid numeric value');
  }
  await page.keyboard.press('Escape');
  await page.waitForSelector('.di-panel', { state: 'detached' });
  await context.close();
}

// 6f. English generated synthesis: alternate window reads as a summary, not joined titles.
{
  const { context, page } = await newOfflinePage({ width: 1440, height: 900 }, 'en-US');
  await page.goto(`${fileUrl}#/configure`, { waitUntil: 'load' });
  await page.waitForTimeout(900);
  await page.locator('.cf-option', { hasText: 'Recent 6 vs prior 6' }).click();
  await page.locator('.cf-step-tab').nth(3).click();
  await page.waitForTimeout(300);
  await page.getByRole('button', { name: 'Re-analyse', exact: true }).click();
  await page.waitForFunction(() => Boolean(document.querySelector('.wb-main')));
  await page.waitForTimeout(300);
  const workbench = await page.evaluate(() => ({
    lede: document.querySelector('.wb-lede')?.textContent?.trim(),
    titles: Array.from(document.querySelectorAll('.insight-title')).map((node) => node.textContent?.trim() ?? ''),
  }));
  console.log('english generated workbench', JSON.stringify(workbench));
  if (!workbench.lede || workbench.lede === workbench.titles.join(' ')) {
    failures.push('English generated lede is still a title list');
  }
  if (!workbench.lede?.includes('read-through fell 2.3 points')) {
    failures.push('English generated lede is missing the trend synthesis');
  }
  if (!workbench.lede?.includes('Video was the biggest drag on leads')) {
    failures.push('English generated lede is missing the driver synthesis');
  }
  if (!workbench.lede?.includes('A lead now costs')) {
    failures.push('English generated lede is missing the efficiency synthesis');
  }
  await page.goto(`${fileUrl}#/report`, { waitUntil: 'load' });
  await page.waitForTimeout(300);
  const reportStandfirst = await page.locator('.paper-standfirst').innerText();
  if (reportStandfirst.trim() !== workbench.lede) {
    failures.push('generated report standfirst did not reuse the English synthesis');
  }
  const reportActions = await page.evaluate(() =>
    Array.from(document.querySelectorAll('.paper-next li')).map((node) => ({
      type: node.querySelector('.next-type')?.textContent?.trim() ?? '',
      action: node.lastElementChild?.textContent?.trim() ?? '',
    })),
  );
  console.log('english generated actions', JSON.stringify(reportActions));
  const englishAction = (type) =>
    reportActions.find((item) => item.type === type)?.action ?? '';
  const englishTrend = englishAction('Trend');
  const englishDriver = englishAction('Change breakdown');
  const englishAnomaly = englishAction('Anomaly');
  const englishStructure = englishAction('Structure');
  const englishEfficiency = englishAction('Efficiency');
  if (
    !englishTrend.includes('Video on Recommendation') ||
    !englishTrend.includes('6 pp') ||
    !englishTrend.includes('31.9% → 25.9%')
  ) {
    failures.push('English trend action did not name the segment read-through mover');
  }
  if (
    !englishDriver.includes('Video on Recommendation') ||
    !englishDriver.includes('largest channel contributor') ||
    !englishDriver.includes('55%') ||
    !englishDriver.includes('2,352')
  ) {
    failures.push('English driver action did not quantify the largest channel inside the driver');
  }
  if (
    !englishAnomaly.includes('17.3 pp below') ||
    !englishAnomaly.includes('12-week median')
  ) {
    failures.push('English anomaly action did not quantify the gap to its median');
  }
  if (
    !englishStructure.includes('505 leads') ||
    !englishStructure.includes('3,075') ||
    !englishStructure.includes('repeatable')
  ) {
    failures.push('English structure action did not state channel gain and the repeatability check');
  }
  if (
    !englishEfficiency.includes('Video on Campaign') ||
    !englishEfficiency.includes('¥6.60 per lead') ||
    !englishEfficiency.includes('costliest active content × channel segment')
  ) {
    failures.push('English efficiency action did not name the costliest segment');
  }
  await context.close();
}

// 6g. Local session persistence: reload restores the uploaded table, request and adopted subset; Use sample clears it.
{
  const { context, page } = await newOfflinePage({ width: 1440, height: 900 });
  const persistedCsv = fs.readFileSync(path.join(root, 'data', 'content-growth-weekly.csv'));
  await page.goto(`${fileUrl}#/configure`, { waitUntil: 'load' });
  await page.waitForTimeout(900);
  await page.locator('.cf-source-button').click();
  await page.waitForSelector('.di-panel');
  await page.locator('.di-panel input[type="file"]').setInputFiles({
    name: 'persisted-sample.csv',
    mimeType: 'text/csv',
    buffer: persistedCsv,
  });
  await page.waitForSelector('.di-ready', { timeout: 10000 });
  await page.getByRole('button', { name: '使用这张表', exact: true }).click();
  await page.waitForSelector('.di-panel', { state: 'detached' });
  await page.waitForFunction(() => document.querySelector('.cf')?.getAttribute('data-source') === 'upload');

  await page.locator('.cf-option', { hasText: '最近 2 周对比前 2 周' }).click();
  await page.waitForTimeout(250);
  await page.getByRole('button', { name: '下一步', exact: true }).click();
  await page.waitForTimeout(450);
  for (const skill of ['拆解变化', '异常']) {
    await page.locator('.cf-option--skill', { hasText: skill }).click();
  }
  await page.waitForTimeout(250);
  await page.getByRole('button', { name: '下一步', exact: true }).click();
  await page.waitForTimeout(350);
  await page.locator('.cf-option', { hasText: '先看边界' }).click();
  await page.waitForTimeout(250);
  await page.getByRole('button', { name: '下一步', exact: true }).click();
  await page.waitForTimeout(450);
  await page.locator('.cf-option', { hasText: '工作简报' }).click();
  await page.waitForTimeout(250);
  await page.getByRole('button', { name: '重新分析', exact: true }).click();
  await page.waitForFunction(() => Boolean(document.querySelector('.wb-main')), null, { timeout: 8000 });
  await page.waitForTimeout(400);
  await page.locator('.adopt-button').last().click();
  await page.waitForTimeout(500);

  const readSession = () =>
    page.evaluate(() => ({
      source: document.querySelector('.wb')?.getAttribute('data-dataset-source'),
      windowId: document.querySelector('.wb')?.getAttribute('data-window'),
      evidenceMode: document.querySelector('.wb')?.getAttribute('data-evidence-mode'),
      reportMode: document.querySelector('.wb')?.getAttribute('data-report-mode'),
      micro: document.querySelector('.wb-lead .micro')?.textContent?.trim(),
      insights: document.querySelectorAll('.insight').length,
      reportCount: document.querySelector('.wb-report-count')?.textContent?.trim(),
      file: document.querySelector('.wb-dataset-file')?.textContent,
      note: document.querySelector('.wb-side-note')?.textContent?.replace(/\s+/g, ' ').trim(),
    }));
  const beforeReload = await readSession();
  console.log('persistence before reload', JSON.stringify(beforeReload));
  if (
    beforeReload.source !== 'upload' ||
    beforeReload.windowId !== 'latest' ||
    beforeReload.evidenceMode !== 'caveat' ||
    beforeReload.reportMode !== 'brief' ||
    beforeReload.insights !== 3 ||
    beforeReload.reportCount !== '2'
  ) {
    failures.push('persistence fixture did not reach the expected pre-reload state');
  }

  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => Boolean(document.querySelector('.wb-main')), null, { timeout: 5000 });
  await page.waitForTimeout(350);
  const afterReload = await readSession();
  console.log('persistence after reload', JSON.stringify(afterReload));
  if (
    afterReload.source !== 'upload' ||
    afterReload.windowId !== 'latest' ||
    afterReload.evidenceMode !== 'caveat' ||
    afterReload.reportMode !== 'brief' ||
    afterReload.micro !== '两周复盘' ||
    afterReload.insights !== 3 ||
    afterReload.reportCount !== '2' ||
    afterReload.file !== 'persisted-sample.csv'
  ) {
    failures.push('reload did not restore the uploaded table, request and adopted subset');
  }
  if (!afterReload.note?.includes('保存在这个浏览器')) {
    failures.push('restored upload does not explain its local storage');
  }

  await page.locator('.wb-top-config').click();
  await page.waitForFunction(() => Boolean(document.querySelector('.cf')));
  await page.waitForTimeout(450);
  const storedConfig = await page.evaluate(() => ({
    source: document.querySelector('.cf')?.getAttribute('data-source'),
    name: document.querySelector('.cf-source-name')?.textContent?.trim(),
  }));
  if (storedConfig.source !== 'upload' || storedConfig.name !== 'persisted-sample.csv') {
    failures.push('configurator did not reopen with the restored upload');
  }
  await page.locator('.cf-source-link').click();
  await page.waitForFunction(() => document.querySelector('.cf')?.getAttribute('data-source') === 'sample');
  await page.locator('.cf-step-tab').nth(3).click();
  await page.waitForTimeout(400);
  await page.getByRole('button', { name: '重新分析', exact: true }).click();
  await page.waitForFunction(() => Boolean(document.querySelector('.wb-main')), null, { timeout: 8000 });
  await page.waitForTimeout(300);
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => Boolean(document.querySelector('.wb-main')), null, { timeout: 5000 });
  await page.waitForTimeout(300);
  const cleared = await readSession();
  console.log('persistence after clear', JSON.stringify(cleared));
  if (
    cleared.source !== 'sample' ||
    cleared.windowId !== 'review' ||
    cleared.micro !== '四周复盘' ||
    cleared.insights !== 5 ||
    cleared.reportCount !== '5'
  ) {
    failures.push('Use sample did not clear the saved upload or return to defaults after reload');
  }
  await context.close();
}

// 7. Responsive checks: no horizontal overflow at the target widths.
for (const [label, width, height] of [
  ['desktop', 1440, 900],
  ['laptop', 1024, 768],
  ['tablet', 768, 1024],
  ['mobile', 390, 844],
]) {
  const { context, page } = await newOfflinePage({ width, height });
  await page.goto(`${fileUrl}#/workbench`, { waitUntil: 'load' });
  await page.waitForTimeout(700);
  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  console.log(label, 'workbench overflow', metrics);
  if (metrics.scrollWidth > metrics.innerWidth + 1) {
    failures.push(`${label}: horizontal overflow on workbench (${metrics.scrollWidth} > ${metrics.innerWidth})`);
  }
  await page.screenshot({ path: path.join(outDir, `workbench-${label}.png`) });
  for (const [route, selector] of [
    ['/report', '.report-paper, .report-empty'],
    ['/guide', '.guide-main'],
    ['/configure', '.cf-main'],
  ]) {
    await page.goto(`${fileUrl}#${route}`, { waitUntil: 'load' });
    await page.waitForTimeout(300);
    const m = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    if (m.scrollWidth > m.innerWidth + 1) {
      failures.push(`${label}: horizontal overflow on ${route} (${m.scrollWidth} > ${m.innerWidth})`);
    }
    if (!(await page.locator(selector).first().isVisible())) {
      failures.push(`${label}: ${route} main content is not visible`);
    }
  }
  await page.goto(`${fileUrl}#/configure`, { waitUntil: 'load' });
  await page.waitForTimeout(500);
  await page.locator('.cf-step-tab').nth(3).click();
  await page.waitForTimeout(400);
  const finishMetrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  if (finishMetrics.scrollWidth > finishMetrics.innerWidth + 1) {
    failures.push(`${label}: horizontal overflow on configurator finish (${finishMetrics.scrollWidth} > ${finishMetrics.innerWidth})`);
  }
  if (!(await page.locator('.cf-finish').isVisible())) {
    failures.push(`${label}: configurator finish panel is not visible`);
  }
  await page.goto(`${fileUrl}#/`, { waitUntil: 'load' });
  await page.waitForTimeout(1900);
  const homeMetrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
    home: Boolean(document.querySelector('.home')),
    canvas: Boolean(document.querySelector('.northline canvas')),
  }));
  console.log(label, 'home overflow', homeMetrics);
  if (homeMetrics.scrollWidth > homeMetrics.innerWidth + 1) {
    failures.push(`${label}: horizontal overflow on home (${homeMetrics.scrollWidth} > ${homeMetrics.innerWidth})`);
  }
  if (!homeMetrics.home) failures.push(`${label}: home content is missing`);
  if (homeMetrics.canvas) failures.push(`${label}: home still mounts the removed canvas`);
  await page.screenshot({ path: path.join(outDir, `home-${label}.png`) });
  await context.close();
}

// 7b. CSV issue list: the real total is reported, "Show all issues" expands the
//     list, each row-level issue jumps to its mapped field, and a blank required
//     metric is reported instead of silently becoming zero.
{
  const { context, page } = await newOfflinePage({ width: 1440, height: 900 });
  const header = '日期,内容类型,渠道,话题方向,曝光量,阅读量,互动量,新增关注,引流咨询,投放花费';
  const badRows = [header];
  for (let index = 0; index < 200; index += 1) {
    badRows.push(`not-a-date-${index},图文,搜索,话题,100,20,5,1,1,10`);
  }
  await page.goto(`${fileUrl}#/configure`, { waitUntil: 'load' });
  await page.waitForTimeout(800);
  await page.locator('.cf-source-button').click();
  await page.waitForSelector('.di-panel');
  await page.locator('.di-panel input[type="file"]').setInputFiles({
    name: 'bad-rows.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(badRows.join('\n'), 'utf8'),
  });
  await page.waitForSelector('.di-issues');
  const collapsed = await page.evaluate(() => ({
    listed: document.querySelectorAll('.di-issues li').length,
    more: document.querySelector('.di-issues-more')?.textContent?.trim() ?? '',
    toggle: document.querySelector('.di-issues-toggle')?.textContent?.trim() ?? '',
    expanded: document.querySelector('.di-issues-toggle')?.getAttribute('aria-expanded'),
    raw: document.querySelector('.di-issue-raw')?.textContent?.trim() ?? '',
    applyDisabled: document.querySelector('.di-actions .di-button--primary')?.hasAttribute('disabled'),
  }));
  console.log('csv issues collapsed', JSON.stringify(collapsed));
  if (collapsed.listed !== 6) failures.push(`csv issues: preview should list 6 issues, got ${collapsed.listed}`);
  if (!collapsed.more.includes('194')) {
    failures.push(`csv issues: remaining count should use the real total (expected 194), got "${collapsed.more}"`);
  }
  if (collapsed.expanded !== 'false' || !collapsed.toggle) failures.push('csv issues: expand control is missing or not collapsed');
  if (!collapsed.raw.includes('曝光量=')) failures.push('csv issues: row excerpt is missing from the issue row');
  if (collapsed.applyDisabled !== true) failures.push('csv issues: apply should stay disabled for an invalid table');

  await page.locator('.di-issues-toggle').click();
  await page.waitForTimeout(300);
  const expanded = await page.evaluate(() => ({
    listed: document.querySelectorAll('.di-issues li').length,
    more: document.querySelector('.di-issues-more')?.textContent?.trim() ?? null,
    expanded: document.querySelector('.di-issues-toggle')?.getAttribute('aria-expanded'),
    toggle: document.querySelector('.di-issues-toggle')?.textContent?.trim() ?? '',
  }));
  console.log('csv issues expanded', JSON.stringify(expanded));
  if (expanded.listed !== 200) failures.push(`csv issues: expand should list all 200 issues, got ${expanded.listed}`);
  if (expanded.expanded !== 'true') failures.push('csv issues: expand control did not report aria-expanded=true');
  if (expanded.more !== null) failures.push('csv issues: expanded list should not claim hidden issues');

  await page.locator('.di-issue').first().click();
  await page.waitForTimeout(400);
  const focused = await page.evaluate(() => document.activeElement?.id ?? '');
  console.log('csv issue click focus', focused);
  if (focused !== 'di-select-date') failures.push(`csv issues: clicking an issue should focus its field, got "${focused}"`);
  await context.close();

  const { context: blankCtx, page: blankPage } = await newOfflinePage({ width: 1440, height: 900 });
  const blankRows = ['date,format,channel,impressions,reads,leads,spend'];
  for (let week = 0; week < 8; week += 1) {
    const day = new Date(Date.UTC(2026, 8, 21 + week * 7)).toISOString().slice(0, 10);
    blankRows.push(`${day},Video,Search,${week === 2 ? '' : 1000},400,20,100`);
  }
  await blankPage.goto(`${fileUrl}#/configure`, { waitUntil: 'load' });
  await blankPage.waitForTimeout(800);
  await blankPage.locator('.cf-source-button').click();
  await blankPage.waitForSelector('.di-panel');
  await blankPage.locator('.di-panel input[type="file"]').setInputFiles({
    name: 'blank-metric.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(blankRows.join('\n'), 'utf8'),
  });
  await blankPage.waitForSelector('.di-issues');
  const blank = await blankPage.evaluate(() => ({
    issues: Array.from(document.querySelectorAll('.di-issues li')).map((item) => item.textContent?.trim() ?? ''),
    applyDisabled: document.querySelector('.di-actions .di-button--primary')?.hasAttribute('disabled'),
    ready: Boolean(document.querySelector('.di-ready')),
  }));
  console.log('csv blank metric', JSON.stringify(blank));
  if (!blank.issues.some((text) => text.includes('曝光量') && text.includes('为空'))) {
    failures.push('csv blank metric: an empty required metric should be reported as empty');
  }
  if (blank.applyDisabled !== true || blank.ready) {
    failures.push('csv blank metric: a blank required metric should block import');
  }
  await blankCtx.close();
}

// 8. Print styles: the dark anchor must not print light ink on white paper, and
//    the ambient canvas must stay out of the printout.
{
  const { context, page } = await newOfflinePage({ width: 1440, height: 900 });
  await page.goto(`${fileUrl}#/`, { waitUntil: 'load' });
  await page.waitForTimeout(500);
  await page.locator('.entry').nth(1).click();
  await page.waitForSelector('.report-paper', { timeout: 8000 });
  await page.waitForTimeout(400);
  await page.emulateMedia({ media: 'print' });
  await page.waitForTimeout(150);
  const printStyles = await page.evaluate(() => {
    const style = (selector) => {
      const node = document.querySelector(selector);
      if (!node) return null;
      const computed = getComputedStyle(node);
      return { background: computed.backgroundColor, color: computed.color, display: computed.display };
    };
    const facts = document.querySelector('.paper-facts');
    const titleNode = document.querySelector('.paper-title');
    const titlePiece = document.querySelector('.paper-title .split-char');
    return {
      facts: style('.paper-facts'),
      dd: style('.paper-facts dd'),
      dt: style('.paper-facts dt'),
      delta: style('.paper-facts .fact-delta'),
      deltaBad: style('.paper-facts .fact-delta.is-bad'),
      factsBefore: facts ? getComputedStyle(facts, '::before').display : null,
      ambient: style('.ambient'),
      topbar: style('.report-topbar'),
      toolbar: style('.report-toolbar'),
      paperBg: style('.report-paper'),
      titleText: titleNode?.textContent?.replace(/\s+/g, ' ').trim() ?? '',
      titleOpacity: titlePiece ? getComputedStyle(titlePiece).opacity : null,
      titleTransform: titlePiece ? getComputedStyle(titlePiece).transform : null,
    };
  });
  console.log('print styles', JSON.stringify(printStyles));
  if (!printStyles.facts) {
    failures.push('print styles: paper facts strip is missing');
  } else {
    if (printStyles.facts.background !== 'rgba(0, 0, 0, 0)') {
      failures.push(`print styles: facts strip still has a dark fill (${printStyles.facts.background})`);
    }
    if (printStyles.dd?.color !== 'rgb(23, 23, 23)' || printStyles.dt?.color !== 'rgb(74, 74, 74)') {
      failures.push(`print styles: facts text is still light (dd ${printStyles.dd?.color}, dt ${printStyles.dt?.color})`);
    }
    if (printStyles.delta?.color === 'rgb(134, 192, 171)' || printStyles.delta?.color?.startsWith('rgba(246')) {
      failures.push(`print styles: positive delta still uses the light anchor green (${printStyles.delta?.color})`);
    }
    if (printStyles.deltaBad?.color === 'rgb(224, 105, 91)') {
      failures.push('print styles: negative delta still uses the light anchor red');
    }
    if (printStyles.factsBefore !== 'none') {
      failures.push(`print styles: facts highlight line is still printed (${printStyles.factsBefore})`);
    }
  }
  if (printStyles.ambient?.display !== 'none') failures.push('print styles: ambient canvas is still printed');
  if (printStyles.topbar?.display !== 'none') failures.push('print styles: report top bar is still printed');
  if (printStyles.toolbar?.display !== 'none') failures.push('print styles: report toolbar is still printed');
  if (printStyles.paperBg?.background !== 'rgb(255, 255, 255)') {
    failures.push(`print styles: paper background is not white (${printStyles.paperBg?.background})`);
  }
  // React Bits SplitText: the cover title must print whole, with no residual
  // transform / opacity from the character rise.
  if (printStyles.titleText !== '阅读率在退潮，搜索在增长。') {
    failures.push(`print styles: report title text is incomplete (${printStyles.titleText})`);
  }
  if (printStyles.titleOpacity !== '1' || printStyles.titleTransform !== 'none') {
    failures.push(
      `print styles: report title still carries motion styles (opacity ${printStyles.titleOpacity}, transform ${printStyles.titleTransform})`,
    );
  }
  try {
    await page.pdf({ path: path.join(outDir, 'print-report.pdf'), format: 'A4', printBackground: false });
  } catch {
    // PDF export is best-effort; the computed-style assertions above are the gate.
  }
  await context.close();
}

// 9. Storage failures must surface as a visible notice instead of silently losing the upload.
{
  const { context, page } = await newOfflinePage({ width: 1440, height: 900 });
  await page.addInitScript(() => {
    try {
      Object.defineProperty(window, 'indexedDB', {
        configurable: true,
        get() {
          throw new DOMException('Storage is blocked', 'SecurityError');
        },
      });
    } catch {
      // Ignore — the assertions below still gate the visible outcome.
    }
    try {
      Storage.prototype.setItem = function blockedSetItem() {
        throw new DOMException('Storage is blocked', 'QuotaExceededError');
      };
    } catch {
      // Ignore.
    }
  });

  const dates = [
    '2026-09-21', '2026-09-28', '2026-10-05', '2026-10-12',
    '2026-10-19', '2026-10-26', '2026-11-02', '2026-11-09',
  ];
  const csvRows = [];
  dates.forEach((date, index) => {
    csvRows.push(`"${date}","Video","Search",${1000 + index * 40},${420 - index * 8},${100 + index * 4},${22 + index}`);
    csvRows.push(`"${date}","Image + text","Recommendation",${1200 - index * 20},${520 - index * 9},${150 + index * 3},${31 - index * 2}`);
  });
  const blockedCsv = ['date,format,channel,impressions,reads,spend,leads', ...csvRows].join('\n');

  await page.goto(`${fileUrl}#/configure`, { waitUntil: 'load' });
  await page.waitForTimeout(900);
  await page.locator('.cf-source-button').click();
  await page.waitForSelector('.di-panel');
  await page.locator('.di-panel input[type="file"]').setInputFiles({
    name: 'blocked-storage.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(blockedCsv, 'utf8'),
  });
  await page.waitForSelector('.di-ready');
  await page.getByRole('button', { name: '使用这张表', exact: true }).click();
  await page.waitForSelector('.di-panel', { state: 'detached' });
  await page.locator('.cf-step-tab').nth(3).click();
  await page.waitForTimeout(400);
  await page.getByRole('button', { name: '重新分析', exact: true }).click();
  await page.waitForFunction(() => Boolean(document.querySelector('.wb-main')));
  await page.waitForTimeout(500);
  const unsaved = await page.evaluate(() => ({
    notice: document.querySelector('.storage-notice')?.textContent?.replace(/\s+/g, ' ').trim() ?? null,
    role: document.querySelector('.storage-notice')?.getAttribute('role') ?? null,
    workbench: Boolean(document.querySelector('.wb-main')),
    title: document.querySelector('.wb-dataset-title')?.textContent ?? null,
  }));
  console.log('storage blocked', JSON.stringify(unsaved));
  if (!unsaved.workbench) failures.push('storage blocked: workbench did not render after a failed save');
  if (!unsaved.notice?.includes('无法保存')) {
    failures.push(`storage blocked: no unsaved notice was shown on the workbench (${unsaved.notice})`);
  }
  if (unsaved.role !== 'status') failures.push('storage blocked: notice is missing its status role');

  await page.evaluate(() => {
    window.location.hash = '#/report';
  });
  await page.waitForSelector('.report-stage');
  await page.waitForTimeout(400);
  const reportNotice = await page.evaluate(
    () => document.querySelector('.storage-notice')?.textContent?.replace(/\s+/g, ' ').trim() ?? null,
  );
  if (!reportNotice?.includes('无法保存')) {
    failures.push(`storage blocked: report page lost the unsaved notice (${reportNotice})`);
  }
  await context.close();
}

// 9b. An earlier upload that is no longer stored must not masquerade as the live table.
{
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1,
    locale: 'zh-CN',
    offline: true,
  });
  const page = await context.newPage();
  await page.addInitScript(() => {
    try {
      window.localStorage.setItem('corollary:local-upload-exists', '1');
    } catch {
      // Ignore.
    }
  });
  await page.goto(`${fileUrl}#/workbench`, { waitUntil: 'load' });
  await page.waitForSelector('.wb-main');
  await page.waitForTimeout(500);
  const lost = await page.evaluate(() => ({
    notice: document.querySelector('.storage-notice')?.textContent?.replace(/\s+/g, ' ').trim() ?? null,
    source: document.querySelector('.wb')?.getAttribute('data-dataset-source'),
  }));
  console.log('upload lost', JSON.stringify(lost));
  if (!lost.notice?.includes('已不在这个浏览器里')) {
    failures.push(`upload lost: workbench did not explain the missing upload (${lost.notice})`);
  }
  if (lost.source !== 'sample') failures.push(`upload lost: workbench should fall back to the sample (${lost.source})`);
  await context.close();
}

// 10. Keyboard + touch: route focus, 44px hit targets, loading layer isolation.
{
  const { context, page } = await newOfflinePage({ width: 1440, height: 900 });
  const minHeight = (selector) =>
    page.evaluate((sel) => {
      const nodes = Array.from(document.querySelectorAll(sel));
      if (!nodes.length) return -1;
      return Math.min(...nodes.map((node) => Math.round(node.getBoundingClientRect().height)));
    }, selector);
  const active = () =>
    page.evaluate(() => ({
      id: document.activeElement?.id ?? null,
      tag: document.activeElement?.tagName ?? null,
      cls: document.activeElement?.className ?? null,
    }));

  await page.goto(`${fileUrl}#/workbench`, { waitUntil: 'load' });
  await page.waitForSelector('.wb-main');
  await page.waitForTimeout(900);
  const deepLink = await active();
  if (deepLink.id === 'main-content') {
    failures.push('route focus: a deep link should not steal focus on first paint');
  }

  await page.locator('.wb-top-help').click();
  await page.waitForSelector('.guide-main');
  await page.waitForTimeout(350);
  const guided = await active();
  console.log('route focus', JSON.stringify({ deepLink, guided }));
  if (guided.id !== 'main-content' || guided.tag !== 'MAIN') {
    failures.push(`route focus: navigation did not move focus to main (${guided.tag}#${guided.id})`);
  }

  const hits = {};
  await page.evaluate(() => {
    window.location.hash = '#/configure';
  });
  await page.waitForSelector('.cf-main');
  await page.waitForTimeout(500);
  hits.cfTopLink = await minHeight('.cf-top-link');
  hits.cfSourceButton = await minHeight('.cf-source-button');
  hits.langToggle = await minHeight('.lang-toggle button');

  await page.locator('.cf-source-button').click();
  await page.waitForSelector('.di-panel');
  hits.diClose = await minHeight('.di-close');
  await page.locator('.di-close').click();
  await page.waitForSelector('.di-panel', { state: 'detached' });

  await page.locator('.cf-step-tab').nth(3).click();
  await page.waitForTimeout(300);
  await page.getByRole('button', { name: '重新分析', exact: true }).click();
  await page.waitForSelector('.cf-loading');
  await page.waitForTimeout(300);
  const loading = await page.evaluate(() => ({
    mainInert: document.querySelector('#main-content')?.hasAttribute('inert') ?? null,
    mainHidden: document.querySelector('#main-content')?.getAttribute('aria-hidden') ?? null,
    headerInert: document.querySelector('.cf-top')?.hasAttribute('inert') ?? null,
    focus: document.activeElement?.className ?? null,
  }));
  console.log('loading isolation', JSON.stringify(loading));
  if (loading.mainInert !== true || loading.headerInert !== true) {
    failures.push('loading isolation: the page behind the loading card is still focusable');
  }
  if (loading.mainHidden !== 'true') failures.push('loading isolation: main is still exposed to assistive tech');
  if (!String(loading.focus).includes('cf-loading')) {
    failures.push(`loading isolation: focus did not move into the loading card (${loading.focus})`);
  }

  await page.waitForSelector('.wb-main');
  await page.waitForTimeout(500);
  const afterLoading = await active();
  if (afterLoading.id !== 'main-content') {
    failures.push(`route focus: finishing the analysis did not hand focus to the workbench main (${afterLoading.id})`);
  }
  hits.wbTopHelp = await minHeight('.wb-top-help');
  hits.wbTopReport = await minHeight('[data-workspace-tab="report"]');
  hits.adoptButton = await minHeight('.adopt-button');
  hits.wbReanalyze = await minHeight('.wb-reanalyze');

  await page.evaluate(() => {
    window.location.hash = '#/report';
  });
  await page.waitForSelector('.report-stage');
  await page.waitForTimeout(500);
  hits.toolbarButton = await minHeight('.toolbar-button');

  await page.evaluate(() => {
    window.location.hash = '#/case-study';
  });
  await page.waitForSelector('.guide-main');
  await page.waitForTimeout(400);
  hits.guideTopNav = await minHeight('.guide-top-nav > a');

  console.log('hit targets', JSON.stringify(hits));
  for (const [name, height] of Object.entries(hits)) {
    if (height < 44) failures.push(`hit target: ${name} is only ${height}px tall`);
  }
  await context.close();

  // The two inline links (note header + cancel) only expand to 44px on touch
  // and narrow layouts, so desktop keeps the configurator on one screen.
  const narrow = await newOfflinePage({ width: 390, height: 844 });
  await narrow.page.goto(`${fileUrl}#/configure`, { waitUntil: 'load' });
  await narrow.page.waitForSelector('.cf-main');
  await narrow.page.waitForTimeout(700);
  const narrowHits = await narrow.page.evaluate(() => {
    const heightOf = (sel) => {
      const node = document.querySelector(sel);
      return node ? Math.round(node.getBoundingClientRect().height) : -1;
    };
    return {
      cfCancelLink: heightOf('.cf-cancel-link'),
      guideNoteLink: heightOf('.cf .guide-note-link'),
    };
  });
  console.log('narrow hit targets', JSON.stringify(narrowHits));
  for (const [name, height] of Object.entries(narrowHits)) {
    if (height < 44) failures.push(`narrow hit target: ${name} is only ${height}px tall`);
  }
  await narrow.context.close();
}

// 11. The exported .md names its own provenance: counts, format, preset and manual edits.
{
  const { context, page } = await newOfflinePage({ width: 1440, height: 900 });
  const readExport = async () => {
    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: '导出 .md' }).click();
    const download = await downloadPromise;
    const filePath = await download.path();
    return filePath ? fs.readFileSync(filePath, 'utf8') : '';
  };

  await page.goto(`${fileUrl}#/report`, { waitUntil: 'load' });
  await page.waitForTimeout(600);
  const pageCopy = await page.evaluate(() => ({
    closing: document.querySelector('.paper-closing')?.textContent?.replace(/\s+/g, ' ').trim() ?? null,
    method: document.querySelector('.paper-footer p')?.textContent?.replace(/\s+/g, ' ').trim() ?? null,
  }));
  const presetMd = await readExport();
  console.log('export preset', JSON.stringify(presetMd.split('\n').slice(0, 12).join(' | ')));
  if (!presetMd.includes('已选 5/5 条发现')) failures.push('exported markdown is missing the selected/total count');
  if (!presetMd.includes('四周复盘') || !presetMd.includes('完整报告')) {
    failures.push('exported markdown did not name its window and report format');
  }
  if (!presetMd.includes('示例预选')) failures.push('exported preset markdown did not flag the sample pre-selection');
  if (presetMd.includes('已由你改写')) failures.push('un-edited export claims a manual edit');
  if (!presetMd.includes('## 方法')) failures.push('exported full report is missing its method section');
  if (!pageCopy.closing || !presetMd.includes(pageCopy.closing)) {
    failures.push('exported full report is missing its closing paragraph');
  }
  if (!pageCopy.method || !presetMd.includes(pageCopy.method)) {
    failures.push('exported full report method text does not match the page');
  }

  await page.getByRole('button', { name: '编辑', exact: true }).click();
  const titleInput = page.locator('.paper-title-input');
  await titleInput.fill('我把标题改成了这一句');
  await titleInput.blur();
  const editedMd = await readExport();
  console.log('export edited', JSON.stringify(editedMd.split('\n').slice(0, 12).join(' | ')));
  if (!editedMd.includes('我把标题改成了这一句')) failures.push('exported markdown did not use the edited title');
  if (!editedMd.includes('已由你改写') || !editedMd.includes('标题')) {
    failures.push('exported markdown did not flag the hand-edited title');
  }
  if (!editedMd.includes('示例预选')) failures.push('edited export dropped its preset note');
  await context.close();
}

// 11b. The decision memo export keeps the same provenance line but drops method and closing.
{
  const { context, page } = await newOfflinePage({ width: 1440, height: 900 });
  await page.goto(`${fileUrl}#/configure`, { waitUntil: 'load' });
  await page.waitForTimeout(900);
  await page.locator('.cf-step-tab').nth(3).click();
  await page.waitForTimeout(350);
  await page.locator('.cf-option', { hasText: '决策备忘' }).click();
  await page.getByRole('button', { name: '重新分析', exact: true }).click();
  await page.waitForFunction(() => Boolean(document.querySelector('.wb-main')));
  await page.waitForTimeout(400);
  await page.evaluate(() => {
    window.location.hash = '#/report';
  });
  await page.waitForSelector('.report-stage');
  await page.waitForTimeout(500);
  const closings = await page.locator('.paper-closing').count();
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: '导出 .md' }).click();
  const memoMd = fs.readFileSync(await (await downloadPromise).path(), 'utf8');
  console.log('export memo', JSON.stringify(memoMd.split('\n').slice(0, 12).join(' | ')));
  if (!memoMd.includes('决策备忘')) failures.push('exported memo markdown did not name its format');
  if (memoMd.includes('## 方法')) failures.push('exported memo markdown should not carry the method section');
  if (memoMd.includes('已由你改写')) failures.push('memo export claimed a manual edit that never happened');
  if (closings !== 0) failures.push('decision memo page should not render a closing');
  if (memoMd.includes('\n> ')) failures.push('exported memo markdown should not carry a closing paragraph');
  await context.close();
}

// 12. Anomaly sensitivity: three bars, carried into workbench, audit, report and storage.
{
  const { context, page } = await newOfflinePage({ width: 1440, height: 900 });
  await page.goto(`${fileUrl}#/configure`, { waitUntil: 'load' });
  await page.waitForTimeout(900);
  await page.locator('.cf-step-tab').nth(1).click();
  await page.waitForTimeout(400);
  const picker = await page.evaluate(() => ({
    radios: Array.from(document.querySelectorAll('input[name="cf-anomaly-sensitivity"]')).map((n) => n.value),
    checked: document.querySelector('input[name="cf-anomaly-sensitivity"]:checked')?.value ?? null,
    kpi: document.querySelector('.cf-kpi-value')?.textContent?.trim(),
    skills: document.querySelectorAll('.cf-option--skill').length,
    note: document.querySelector('.cf-sensitivity-note')?.textContent ?? '',
  }));
  console.log('sensitivity picker', JSON.stringify(picker));
  if (picker.radios.join(',') !== 'standard,strict,major') {
    failures.push('anomaly sensitivity: the three bars are not offered under the question list');
  }
  if (picker.checked !== 'standard') failures.push('anomaly sensitivity: the default bar is not standard');
  if (picker.kpi !== '5 / 5' || picker.skills !== 5) {
    failures.push('anomaly sensitivity: the bar picker broke the question counter');
  }
  if (!picker.note.includes('5')) failures.push('anomaly sensitivity: the note does not state the standard 5-point bar');

  // The bar only exists while the anomaly question is ticked.
  await page.locator('.cf-option--skill', { hasText: '异常' }).click();
  await page.waitForTimeout(300);
  const unticked = await page.evaluate(() => ({
    radios: document.querySelectorAll('input[name="cf-anomaly-sensitivity"]').length,
    kpi: document.querySelector('.cf-kpi-value')?.textContent?.trim(),
  }));
  if (unticked.radios !== 0) failures.push('anomaly sensitivity: the bar picker stayed visible with the anomaly question off');
  if (unticked.kpi !== '4 / 5') failures.push(`anomaly sensitivity: unticking anomaly should read 4 / 5, got ${unticked.kpi}`);
  await page.locator('.cf-option--skill', { hasText: '异常' }).click();
  await page.waitForTimeout(300);
  const reticked = await page.evaluate(() => ({
    radios: document.querySelectorAll('input[name="cf-anomaly-sensitivity"]').length,
    checked: document.querySelector('input[name="cf-anomaly-sensitivity"]:checked')?.value ?? null,
    kpi: document.querySelector('.cf-kpi-value')?.textContent?.trim(),
  }));
  if (reticked.radios !== 3 || reticked.checked !== 'standard' || reticked.kpi !== '5 / 5') {
    failures.push(`anomaly sensitivity: re-ticking anomaly did not restore the picker (${JSON.stringify(reticked)})`);
  }

  const readWorkbench = () =>
    page.evaluate(() => {
      const cards = Array.from(document.querySelectorAll('.insight'));
      const anomaly = cards.find((card) =>
        (card.querySelector('.insight-title')?.textContent ?? '').includes('规律'),
      );
      return {
        wb: document.querySelector('.wb')?.getAttribute('data-anomaly-sensitivity') ?? null,
        lede: document.querySelector('.wb-lede')?.textContent ?? null,
        anomalyTitle: anomaly?.querySelector('.insight-title')?.textContent?.trim() ?? null,
        anomalyAria: anomaly?.querySelector('.chart')?.getAttribute('aria-label') ?? null,
        railNote: document.querySelector('.wb-rail-note')?.textContent ?? '',
        audit: anomaly?.querySelector('.insight-audit')?.textContent?.replace(/\s+/g, ' ').trim() ?? '',
      };
    });
  const readReport = () =>
    page.evaluate(() => ({
      report: document.querySelector('.report-page')?.getAttribute('data-anomaly-sensitivity') ?? null,
      strengths: Array.from(document.querySelectorAll('.paper-finding-strength')).map((n) => n.textContent?.trim()),
      method: document.querySelector('.paper-footer p')?.textContent ?? '',
    }));
  const runAnalysis = async (value) => {
    if (value) {
      await page.locator(`input[name="cf-anomaly-sensitivity"][value="${value}"]`).check({ force: true });
      await page.waitForTimeout(250);
    }
    const note = await page.evaluate(
      () => document.querySelector('.cf-sensitivity-note')?.textContent ?? '',
    );
    await page.locator('.cf-step-tab').nth(3).click();
    await page.waitForTimeout(350);
    await page.getByRole('button', { name: '重新分析', exact: true }).click();
    await page.waitForFunction(() => Boolean(document.querySelector('.wb-main')), null, { timeout: 12000 });
    await page.waitForTimeout(500);
    return note;
  };
  const checkedBar = () =>
    page.evaluate(
      () => document.querySelector('input[name="cf-anomaly-sensitivity"]:checked')?.value ?? null,
    );
  const openConfigFromReport = async () => {
    await page.locator('[data-workspace-tab="workbench"]').click();
    await page.waitForSelector('.wb-main');
    await page.waitForTimeout(400);
    await page.locator('.wb-top-config').click();
    await page.waitForSelector('.cf-main');
    await page.waitForTimeout(400);
    await page.locator('.cf-step-tab').nth(1).click();
    await page.waitForTimeout(350);
  };
  const openConfigFromWorkbench = async () => {
    await page.locator('.wb-top-config').click();
    await page.waitForSelector('.cf-main');
    await page.waitForTimeout(400);
    await page.locator('.cf-step-tab').nth(1).click();
    await page.waitForTimeout(350);
  };

  // Strict = 10 points: the sample's 17.3-point gap still clears the bar.
  const strictNote = await runAnalysis('strict');
  if (!strictNote.includes('10')) failures.push('anomaly sensitivity: the note did not update to the strict 10-point bar');
  const strict = await readWorkbench();
  console.log('sensitivity strict', JSON.stringify({ wb: strict.wb, anomalyTitle: strict.anomalyTitle, railNote: strict.railNote }));
  if (strict.wb !== 'strict') failures.push('anomaly sensitivity: strict did not reach the workbench');
  if (!strict.anomalyTitle?.includes('有一周打破了规律')) {
    failures.push(`anomaly sensitivity: a 17.3-point gap should still clear the 10-point strict bar (${strict.anomalyTitle})`);
  }
  if (strict.lede?.includes('没有发现异常周')) {
    failures.push('anomaly sensitivity: the strict lede wrongly reports no anomaly week');
  }
  if (!strict.railNote.includes('10 个百分点') || !strict.railNote.includes('严格')) {
    failures.push('anomaly sensitivity: the workbench rail note does not state the 10-point strict bar');
  }
  if (strict.anomalyAria?.includes('门槛')) {
    failures.push(`anomaly sensitivity: the strict chart aria should still describe an outlier (${strict.anomalyAria})`);
  }
  if (
    !strict.audit.includes('10 个百分点') ||
    !strict.audit.includes('严格') ||
    !strict.audit.includes('达到门槛') ||
    strict.audit.includes('未达到门槛')
  ) {
    failures.push('anomaly sensitivity: the audit panel does not show the strict bar and a met verdict');
  }

  await page.evaluate(() => {
    window.location.hash = '#/report';
  });
  await page.waitForSelector('.report-stage');
  await page.waitForTimeout(500);
  const strictReport = await readReport();
  console.log('sensitivity strict report', JSON.stringify(strictReport));
  if (strictReport.report !== 'strict') failures.push('anomaly sensitivity: strict did not reach the report');
  if (!strictReport.strengths.some((item) => item?.includes('单周异常，待核查'))) {
    failures.push('anomaly sensitivity: the strict report should still badge the week as an anomaly');
  }
  if (!strictReport.method.includes('当前灵敏度「严格」') || !strictReport.method.includes('10 个百分点')) {
    failures.push('anomaly sensitivity: the report method does not name the strict 10-point bar');
  }

  // Major only = 20 points: nothing in the sample clears it.
  await openConfigFromReport();
  const reopenStrict = await checkedBar();
  if (reopenStrict !== 'strict') failures.push(`anomaly sensitivity: configurator reopened on ${reopenStrict} instead of strict`);
  const majorNote = await runAnalysis('major');
  if (!majorNote.includes('20')) failures.push('anomaly sensitivity: the note did not update to the major 20-point bar');
  const major = await readWorkbench();
  console.log('sensitivity major', JSON.stringify({ wb: major.wb, anomalyTitle: major.anomalyTitle, railNote: major.railNote }));
  if (major.wb !== 'major') failures.push('anomaly sensitivity: major did not reach the workbench');
  if (!major.anomalyTitle?.includes('没有一周打破规律') || !major.anomalyTitle.includes('只看重大')) {
    failures.push(`anomaly sensitivity: major (20 points) should report no broken week (${major.anomalyTitle})`);
  }
  if (!major.lede?.includes('只看重大') || !major.lede?.includes('没有发现异常周')) {
    failures.push('anomaly sensitivity: the major lede should report no anomaly week');
  }
  if (!major.anomalyAria?.includes('门槛')) {
    failures.push(`anomaly sensitivity: the major chart still labels a week as an outlier (${major.anomalyAria})`);
  }
  if (!major.railNote.includes('20 个百分点') || !major.railNote.includes('只看重大')) {
    failures.push('anomaly sensitivity: the workbench rail note does not state the 20-point major bar');
  }
  if (
    !major.audit.includes('20 个百分点') ||
    !major.audit.includes('只看重大') ||
    !major.audit.includes('未达到门槛')
  ) {
    failures.push('anomaly sensitivity: the audit panel does not show the major bar and its unmet verdict');
  }

  await page.evaluate(() => {
    window.location.hash = '#/report';
  });
  await page.waitForSelector('.report-stage');
  await page.waitForTimeout(500);
  const majorReport = await readReport();
  console.log('sensitivity major report', JSON.stringify(majorReport));
  if (majorReport.report !== 'major') failures.push('anomaly sensitivity: major did not reach the report');
  if (!majorReport.strengths.some((item) => item?.includes('未达到「只看重大」门槛'))) {
    failures.push('anomaly sensitivity: the major report still badges the week as an anomaly');
  }
  if (!majorReport.method.includes('当前灵敏度「只看重大」') || !majorReport.method.includes('20 个百分点')) {
    failures.push('anomaly sensitivity: the report method does not name the major 20-point bar');
  }

  // Linkage back: standard keeps the authored sample framing.
  await openConfigFromReport();
  const reopenMajor = await checkedBar();
  if (reopenMajor !== 'major') failures.push(`anomaly sensitivity: configurator reopened on ${reopenMajor} instead of major`);
  await runAnalysis('standard');
  const standard = await readWorkbench();
  console.log('sensitivity standard', JSON.stringify({ wb: standard.wb, anomalyTitle: standard.anomalyTitle }));
  if (standard.wb !== 'standard') failures.push('anomaly sensitivity: switching back to standard did not apply');
  if (!standard.lede?.includes('阅读率四周下降 3.4 个百分点')) {
    failures.push('anomaly sensitivity: standard did not restore the authored sample lede');
  }
  if (!standard.anomalyTitle?.includes('有一周打破了规律')) {
    failures.push('anomaly sensitivity: standard did not restore the anomaly finding');
  }
  await context.close();
}

// 12b. A major-only bar chosen on an uploaded table survives a reload and reopens in the configurator.
{
  const { context, page } = await newOfflinePage({ width: 1440, height: 900 });
  const persistedCsv = fs.readFileSync(path.join(root, 'data', 'content-growth-weekly.csv'));
  await page.goto(`${fileUrl}#/configure`, { waitUntil: 'load' });
  await page.waitForTimeout(900);
  await page.locator('.cf-source-button').click();
  await page.waitForSelector('.di-panel');
  await page.locator('.di-panel input[type="file"]').setInputFiles({
    name: 'major-sensitivity.csv',
    mimeType: 'text/csv',
    buffer: persistedCsv,
  });
  await page.waitForSelector('.di-ready', { timeout: 10000 });
  await page.getByRole('button', { name: '使用这张表', exact: true }).click();
  await page.waitForSelector('.di-panel', { state: 'detached' });
  await page.waitForFunction(() => document.querySelector('.cf')?.getAttribute('data-source') === 'upload');
  await page.locator('.cf-step-tab').nth(1).click();
  await page.waitForTimeout(400);
  await page.locator('input[name="cf-anomaly-sensitivity"][value="major"]').check({ force: true });
  await page.waitForTimeout(250);
  await page.locator('.cf-step-tab').nth(3).click();
  await page.waitForTimeout(350);
  await page.getByRole('button', { name: '重新分析', exact: true }).click();
  await page.waitForFunction(() => Boolean(document.querySelector('.wb-main')), null, { timeout: 12000 });
  await page.waitForTimeout(500);
  const beforeReload = await page.evaluate(() => ({
    attr: document.querySelector('.wb')?.getAttribute('data-anomaly-sensitivity') ?? null,
    lede: document.querySelector('.wb-lede')?.textContent ?? '',
    source: document.querySelector('.wb')?.getAttribute('data-dataset-source'),
  }));
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => Boolean(document.querySelector('.wb-main')), null, { timeout: 8000 });
  await page.waitForTimeout(500);
  const afterReload = await page.evaluate(() => ({
    attr: document.querySelector('.wb')?.getAttribute('data-anomaly-sensitivity') ?? null,
    lede: document.querySelector('.wb-lede')?.textContent ?? '',
    source: document.querySelector('.wb')?.getAttribute('data-dataset-source'),
  }));
  console.log('sensitivity persistence', JSON.stringify({ beforeReload, afterReload }));
  if (afterReload.source !== 'upload') failures.push('anomaly sensitivity: reload lost the uploaded table');
  if (afterReload.attr !== 'major') failures.push('anomaly sensitivity: reload did not restore the major bar');
  if (afterReload.lede !== beforeReload.lede || !afterReload.lede.includes('只看重大')) {
    failures.push('anomaly sensitivity: reload changed the major synthesis');
  }
  await page.locator('.wb-top-config').click();
  await page.waitForFunction(() => Boolean(document.querySelector('.cf')));
  await page.locator('.cf-step-tab').nth(1).click();
  await page.waitForTimeout(400);
  const restored = await page.evaluate(
    () => document.querySelector('input[name="cf-anomaly-sensitivity"]:checked')?.value ?? null,
  );
  if (restored !== 'major') failures.push(`anomaly sensitivity: configurator reopened on ${restored} instead of major`);

  // A session saved before 0.2.0 has no sensitivity field: it must fall back to
  // standard instead of discarding the whole upload.
  await page.evaluate(() => {
    window.location.hash = '#/workbench';
  });
  await page.waitForSelector('.wb-main');
  await page.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const request = indexedDB.open('corollary-design-draft', 1);
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const db = request.result;
          const transaction = db.transaction('session', 'readwrite');
          const store = transaction.objectStore('session');
          const read = store.get('current');
          read.onsuccess = () => {
            const value = read.result;
            if (value?.request) delete value.request.anomalySensitivity;
            store.put(value, 'current');
          };
          transaction.oncomplete = () => {
            db.close();
            resolve(null);
          };
          transaction.onerror = () => reject(transaction.error);
        };
      }),
  );
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => Boolean(document.querySelector('.wb-main')), null, { timeout: 8000 });
  await page.waitForTimeout(500);
  const legacy = await page.evaluate(() => ({
    attr: document.querySelector('.wb')?.getAttribute('data-anomaly-sensitivity') ?? null,
    source: document.querySelector('.wb')?.getAttribute('data-dataset-source'),
    lede: document.querySelector('.wb-lede')?.textContent ?? '',
  }));
  console.log('sensitivity legacy session', JSON.stringify(legacy));
  if (legacy.source !== 'upload') failures.push('anomaly sensitivity: a legacy session was discarded instead of migrated');
  if (legacy.attr !== 'standard') failures.push(`anomaly sensitivity: a legacy session fell back to ${legacy.attr} instead of standard`);
  if (legacy.lede.includes('只看重大') || legacy.lede.includes('没有发现异常周')) {
    failures.push('anomaly sensitivity: a legacy session kept the major-only wording');
  }
  await context.close();
}

// 13. In-page assistant: drawer semantics, rule-mode answers with receipts, settings round-trip.
{
  const { context, page } = await newOfflinePage({ width: 1440, height: 900 });
  await page.goto(`${fileUrl}#/workbench`, { waitUntil: 'load' });
  await page.waitForSelector('.wb-main');
  await page.waitForTimeout(700);
  const trigger = page.locator('[data-agent-open]');
  if ((await trigger.count()) !== 1) failures.push('assistant: workbench has no single [data-agent-open] trigger');
  const triggerBox = await trigger.boundingBox();
  if (!triggerBox || triggerBox.height < 44) failures.push('assistant: trigger is smaller than 44px high');
  await trigger.click();
  await page.waitForSelector('.agent-drawer');
  await page.waitForTimeout(300);
  const opened = await page.evaluate(() => {
    const drawer = document.querySelector('.agent-drawer');
    return {
      role: drawer?.getAttribute('role') ?? null,
      modal: drawer?.getAttribute('aria-modal') ?? null,
      labelled: drawer?.getAttribute('aria-labelledby') ?? null,
      focusInside: Boolean(document.activeElement?.closest('.agent-drawer')),
      shellInert: document.querySelector('.app-shell')?.hasAttribute('inert') ?? false,
      mode: document.querySelector('[data-agent-mode]')?.getAttribute('data-agent-mode') ?? null,
      chips: Array.from(document.querySelectorAll('.agent-chip')).map((node) => node.textContent),
    };
  });
  console.log('assistant open', JSON.stringify(opened));
  if (opened.role !== 'dialog' || opened.modal !== 'true') failures.push('assistant: drawer is not a modal dialog');
  if (!opened.labelled) failures.push('assistant: drawer has no aria-labelledby');
  if (!opened.focusInside) failures.push('assistant: focus did not move into the drawer');
  if (!opened.shellInert) failures.push('assistant: the page behind the drawer is still focusable');
  if (opened.mode !== 'rule') failures.push(`assistant: default mode is ${opened.mode} instead of rule`);
  if (opened.chips.length < 3) failures.push('assistant: empty state is missing suggested questions');

  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  const closed = await page.evaluate(() => ({
    drawer: Boolean(document.querySelector('.agent-drawer')),
    focusOnTrigger: document.activeElement?.hasAttribute('data-agent-open') ?? false,
    shellInert: document.querySelector('.app-shell')?.hasAttribute('inert') ?? false,
  }));
  console.log('assistant closed', JSON.stringify(closed));
  if (closed.drawer) failures.push('assistant: Escape did not close the drawer');
  if (!closed.focusOnTrigger) failures.push('assistant: closing did not return focus to the trigger');
  if (closed.shellInert) failures.push('assistant: the page stayed inert after closing');

  await trigger.click();
  await page.waitForSelector('.agent-drawer');
  await page.locator('[data-agent-input]').fill('哪一周最异常？');
  await page.locator('[data-agent-send]').click();
  await page.waitForSelector('[data-agent-message][data-agent-role="assistant"]');
  await page.waitForTimeout(300);
  const anomalyAnswer = await page.evaluate(() => {
    const nodes = document.querySelectorAll('[data-agent-message][data-agent-role="assistant"]');
    const last = nodes[nodes.length - 1];
    return {
      text: last?.querySelector('.agent-answer-text')?.textContent ?? '',
      fallback: last?.querySelector('[data-agent-fallback]')?.getAttribute('data-agent-fallback') ?? null,
      receipts: last?.querySelector('[data-agent-receipts]')?.textContent ?? '',
      inputValue: document.querySelector('[data-agent-input]')?.value ?? null,
    };
  });
  console.log(
    'assistant anomaly',
    JSON.stringify({
      text: anomalyAnswer.text,
      fallback: anomalyAnswer.fallback,
      receipts: anomalyAnswer.receipts.slice(0, 140),
    }),
  );
  if (!anomalyAnswer.text.includes('门槛') || !anomalyAnswer.text.includes('5')) {
    failures.push(`assistant: anomaly answer does not state the 5-point bar (${anomalyAnswer.text})`);
  }
  if (!anomalyAnswer.receipts.includes('find_anomaly')) {
    failures.push('assistant: anomaly answer has no find_anomaly receipt');
  }
  if (anomalyAnswer.fallback !== 'no-key') {
    failures.push(`assistant: rule-mode answer should note no-key, got ${anomalyAnswer.fallback}`);
  }
  if (anomalyAnswer.inputValue !== '') failures.push('assistant: the composer was not cleared after sending');
  await page.locator('[data-agent-receipts] summary').last().click();
  await page.waitForTimeout(150);
  const expanded = await page.evaluate(
    () => document.querySelector('[data-agent-receipts]')?.hasAttribute('open') ?? false,
  );
  if (!expanded) failures.push('assistant: the receipt list did not expand');

  await page.locator('[data-agent-input]').fill('渠道结构有什么变化？');
  await page.keyboard.press('Enter');
  await page.waitForFunction(
    () => document.querySelectorAll('[data-agent-message][data-agent-role="assistant"]').length >= 2,
    null,
    { timeout: 5000 },
  );
  await page.waitForTimeout(200);
  const channelAnswer = await page.evaluate(() => {
    const nodes = document.querySelectorAll('[data-agent-message][data-agent-role="assistant"]');
    const last = nodes[nodes.length - 1];
    return {
      text: last?.querySelector('.agent-answer-text')?.textContent ?? '',
      receipts: last?.querySelector('[data-agent-receipts]')?.textContent ?? '',
    };
  });
  console.log(
    'assistant channel',
    JSON.stringify({ text: channelAnswer.text, receipts: channelAnswer.receipts.slice(0, 140) }),
  );
  if (!channelAnswer.receipts.includes('breakdown_by')) {
    failures.push('assistant: channel-mix answer has no breakdown_by receipt');
  }

  // Settings: save a fake key, check storage and badge; clear it and return to rule mode.
  await page.locator('[data-agent-settings-toggle]').click();
  await page.waitForSelector('[data-agent-settings]');
  await page.locator('[data-agent-api-key]').fill('sk-qa-fake-key');
  await page.locator('[data-agent-save]').click();
  await page.waitForTimeout(200);
  const savedSettings = await page.evaluate(() => ({
    storage: window.localStorage.getItem('corollary:agent-settings'),
    mode: document.querySelector('[data-agent-mode]')?.getAttribute('data-agent-mode') ?? null,
    badge: document.querySelector('[data-agent-mode]')?.textContent ?? '',
  }));
  console.log('assistant settings saved', JSON.stringify(savedSettings));
  if (!savedSettings.storage?.includes('sk-qa-fake-key')) {
    failures.push('assistant: saved settings did not store the key in corollary:agent-settings');
  }
  if (savedSettings.mode !== 'model') {
    failures.push(`assistant: saving a key did not switch the badge to model (${savedSettings.mode})`);
  }

  await page.locator('[data-agent-clear]').click();
  await page.waitForTimeout(200);
  const clearedSettings = await page.evaluate(() => ({
    mode: document.querySelector('[data-agent-mode]')?.getAttribute('data-agent-mode') ?? null,
    badge: document.querySelector('[data-agent-mode]')?.textContent ?? '',
    storage: window.localStorage.getItem('corollary:agent-settings'),
  }));
  console.log('assistant settings cleared', JSON.stringify(clearedSettings));
  if (clearedSettings.mode !== 'rule') {
    failures.push('assistant: clearing the key did not return the badge to rule mode');
  }
  if (clearedSettings.storage?.includes('sk-qa-fake-key')) {
    failures.push('assistant: clearing the key left it in localStorage');
  }

  // The drawer also opens from the report page and keeps the conversation.
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  await page.evaluate(() => {
    window.location.hash = '#/report';
  });
  await page.waitForSelector('.report-stage');
  await page.waitForTimeout(500);
  await page.locator('[data-agent-open]').click();
  await page.waitForSelector('.agent-drawer');
  await page.waitForTimeout(250);
  const reportOpen = await page.evaluate(() => ({
    drawer: Boolean(document.querySelector('.agent-drawer')),
    focusInside: Boolean(document.activeElement?.closest('.agent-drawer')),
    keptMessages: document.querySelectorAll('[data-agent-message]').length,
  }));
  console.log('assistant on report', JSON.stringify(reportOpen));
  if (!reportOpen.drawer || !reportOpen.focusInside) {
    failures.push('assistant: report page trigger did not open the drawer');
  }
  if (reportOpen.keptMessages < 4) failures.push('assistant: closing and reopening lost the conversation');

  await page.locator('[data-agent-scrim]').click({ position: { x: 20, y: 20 } });
  await page.waitForTimeout(250);
  const scrimClosed = await page.evaluate(() => ({
    drawer: Boolean(document.querySelector('.agent-drawer')),
    focusOnTrigger: document.activeElement?.hasAttribute('data-agent-open') ?? false,
  }));
  if (scrimClosed.drawer) failures.push('assistant: clicking the scrim did not close the drawer');
  if (!scrimClosed.focusOnTrigger) {
    failures.push('assistant: closing via the scrim did not return focus to the trigger');
  }
  await context.close();
}

// 13b. Assistant task modes: one drawer, five jobs. Rules produce grounded
// suggestion cards (2–4 with proof), a review verdict, and an ordered plan.
{
  const { context, page } = await newOfflinePage({ width: 1440, height: 900 });
  await page.goto(`${fileUrl}#/workbench`, { waitUntil: 'load' });
  await page.waitForSelector('.wb-main');
  await page.waitForTimeout(700);
  await page.locator('[data-agent-open]').click();
  await page.waitForSelector('.agent-drawer');
  const modes = await page.evaluate(() => ({
    tabs: Array.from(document.querySelectorAll('[data-agent-tab]')).map((node) => node.textContent?.trim()),
    tablist: document.querySelector('[data-agent-tabs], .agent-mode-tabs')?.getAttribute('role') ?? null,
    selected: document.querySelector('[data-agent-tab][aria-selected="true"]')?.getAttribute('data-agent-tab') ?? null,
    role: document.querySelector('[data-agent-tab]')?.getAttribute('role') ?? null,
  }));
  console.log('assistant task modes', JSON.stringify(modes));
  if (modes.tabs.length !== 5) failures.push(`assistant modes: expected 5 tabs, got ${modes.tabs.length}`);
  if (modes.role !== 'tab' || modes.tablist !== 'tablist') failures.push('assistant modes: tabs are missing tab semantics');
  if (modes.selected !== 'ask') failures.push('assistant modes: the drawer should open in the ask mode');

  await page.locator('[data-agent-tab="suggest"]').click();
  await page.waitForSelector('[data-agent-task="suggest"]', { timeout: 5000 });
  await page.waitForTimeout(150);
  const suggest = await page.evaluate(() => {
    const task = document.querySelector('[data-agent-task="suggest"]');
    return {
      channel: task?.getAttribute('data-agent-channel') ?? null,
      fallback: task?.querySelector('[data-agent-fallback]')?.getAttribute('data-agent-fallback') ?? null,
      intro: task?.querySelector('.agent-task-intro')?.textContent ?? '',
      cards: Array.from(task?.querySelectorAll('[data-agent-card]') ?? []).map((card) => ({
        title: card.querySelector('.agent-card-title')?.textContent?.trim() ?? '',
        tone: card.getAttribute('data-agent-tone'),
        proof: card.querySelectorAll('[data-agent-proof] > div').length,
        receipts: card.querySelectorAll('[data-agent-receipts]').length,
      })),
      tasks: document.querySelectorAll('[data-agent-task]').length,
      scroll: document.querySelector('[data-agent-messages]')?.scrollTop ?? -1,
      width: document.querySelector('.agent-mode-tabs')?.scrollWidth ?? 0,
      view: document.querySelector('.agent-mode-tabs')?.clientWidth ?? 0,
    };
  });
  console.log('assistant suggestions', JSON.stringify(suggest));
  if (suggest.cards.length < 2 || suggest.cards.length > 4) {
    failures.push(`assistant suggestions: expected 2–4 cards, got ${suggest.cards.length}`);
  }
  if (suggest.channel !== 'rule' || suggest.fallback !== 'no-key') {
    failures.push('assistant suggestions: missing the local rule/no-key channel');
  }
  if (!suggest.cards.every((card) => card.title && card.proof > 0 && card.receipts > 0)) {
    failures.push('assistant suggestions: a card is missing its title, proof or tool receipt');
  }
  if (suggest.scroll > 1) failures.push('assistant suggestions: the first suggestion was scrolled out of view');
  if (suggest.tasks !== 1) failures.push('assistant suggestions: switching modes did not start from a clean task sheet');
  if (suggest.width > suggest.view + 1) failures.push('assistant suggestions: mode tabs overflow their container');
  const toolLabels = await page.locator('.agent-task-tool').allTextContents();
  if (toolLabels.join('|') !== '重新生成|复制结果') failures.push(`assistant suggestions: unexpected result tools ${JSON.stringify(toolLabels)}`);
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: async (text) => {
          window.__copiedAgentText = String(text);
        },
      },
    });
  });
  await page.locator('[data-agent-copy]').click();
  await page.waitForTimeout(120);
  const copiedResult = await page.evaluate(() => ({
    state: document.querySelector('[data-agent-copy]')?.getAttribute('data-copy-state') ?? null,
    label: document.querySelector('[data-agent-copy]')?.textContent ?? '',
    text: window.__copiedAgentText ?? '',
  }));
  console.log('assistant copy', JSON.stringify({ state: copiedResult.state, label: copiedResult.label, head: copiedResult.text.slice(0, 80) }));
  if (copiedResult.state !== 'copied' || copiedResult.label !== '已复制') {
    failures.push('assistant suggestions: copying the result did not show its copied state');
  }
  if (
    !copiedResult.text.startsWith('给建议') ||
    !copiedResult.text.includes('核对那一周推荐渠道') ||
    !copiedResult.text.includes('依据：') ||
    copiedResult.text.includes('复制结果')
  ) {
    failures.push('assistant suggestions: copied text is not a clean, readable suggestion sheet');
  }
  const followUps = await page.locator('[data-agent-followup]').count();
  if (followUps !== suggest.cards.length) failures.push('assistant suggestions: a card is missing its follow-up action');
  await page.locator('[data-agent-followup]').first().click();
  await page.waitForSelector('[data-agent-message][data-agent-role="assistant"] .agent-answer-text', { timeout: 5000 });
  await page.waitForTimeout(220);
  const followedUp = await page.evaluate(() => ({
    tab: document.querySelector('[data-agent-tab][aria-selected="true"]')?.getAttribute('data-agent-tab') ?? null,
    question: document.querySelector('[data-agent-role="user"]')?.textContent?.trim() ?? '',
    text: document.querySelector('.agent-answer-text')?.textContent ?? '',
    receipts: Array.from(document.querySelectorAll('[data-agent-receipts]')).map((node) => node.textContent ?? '').join(' '),
  }));
  console.log('assistant follow-up', JSON.stringify({ tab: followedUp.tab, question: followedUp.question, text: followedUp.text.slice(0, 90) }));
  if (followedUp.tab !== 'ask') failures.push('assistant suggestions: a card follow-up did not switch to ask mode');
  if (!followedUp.question.includes('哪一周') || !followedUp.receipts.includes('find_anomaly')) {
    failures.push('assistant suggestions: the first card follow-up did not ask and answer with the anomaly tool');
  }

  await page.locator('[data-agent-tab="suggest"]').click();
  await page.waitForSelector('[data-agent-task="suggest"]', { timeout: 5000 });
  await page.waitForTimeout(120);
  await page.locator('[data-agent-input]').fill('只看成本');
  await page.locator('[data-agent-send]').click();
  await page.waitForFunction(
    () => document.querySelector('[data-agent-task="suggest"] .agent-card-title')?.textContent?.includes('成本'),
    null,
    { timeout: 5000 },
  );
  await page.waitForTimeout(120);
  const focusedSuggest = await page.evaluate(() => {
    const task = document.querySelector('[data-agent-task="suggest"]');
    return {
      cards: task?.querySelectorAll('[data-agent-card]').length ?? 0,
      intro: task?.querySelector('.agent-task-intro')?.textContent ?? '',
      titles: Array.from(task?.querySelectorAll('.agent-card-title') ?? []).map((node) => node.textContent ?? ''),
    };
  });
  if (focusedSuggest.cards !== 1 || !focusedSuggest.titles[0]?.includes('成本') || !focusedSuggest.intro.includes('按你的要求')) {
    failures.push('assistant suggestions: the “只看成本” follow-up did not narrow the cards');
  }
  await page.locator('[data-agent-refresh]').click();
  await page.waitForTimeout(250);
  const refreshedSuggest = await page.evaluate(() => ({
    cards: document.querySelectorAll('[data-agent-task="suggest"] [data-agent-card]').length,
    user: document.querySelector('[data-agent-role="user"]')?.textContent?.trim() ?? '',
    label: document.querySelector('[data-agent-copy]')?.textContent ?? '',
  }));
  if (refreshedSuggest.cards !== 1 || refreshedSuggest.user !== '只看成本' || refreshedSuggest.label !== '复制结果') {
    failures.push('assistant suggestions: refresh did not re-run with the last instruction or reset the result state');
  }
  await page.locator('[data-agent-tab="review"]').click();
  await page.waitForSelector('[data-agent-task="review"]', { timeout: 5000 });
  await page.locator('[data-agent-tab="suggest"]').click();
  await page.waitForSelector('[data-agent-task="suggest"]', { timeout: 5000 });
  await page.waitForTimeout(100);
  const restoredSuggest = await page.evaluate(() => ({
    cards: document.querySelectorAll('[data-agent-task="suggest"] [data-agent-card]').length,
    user: document.querySelector('[data-agent-role="user"]')?.textContent?.trim() ?? '',
    active: document.querySelector('[data-agent-tab][aria-selected="true"]')?.getAttribute('data-agent-tab') ?? null,
  }));
  if (restoredSuggest.cards !== 1 || restoredSuggest.user !== '只看成本' || restoredSuggest.active !== 'suggest') {
    failures.push('assistant modes: switching away and back did not restore the filtered suggestion thread');
  }

  await page.locator('[data-agent-tab="review"]').click();
  await page.waitForSelector('[data-agent-task="review"]', { timeout: 5000 });
  await page.waitForTimeout(120);
  const review = await page.evaluate(() => {
    const task = document.querySelector('[data-agent-task="review"]');
    return {
      verdict: task?.querySelector('[data-agent-verdict]')?.getAttribute('data-agent-verdict') ?? null,
      cards: task?.querySelectorAll('[data-agent-card]').length ?? 0,
      ok: task?.querySelectorAll('[data-agent-card][data-agent-tone="ok"]').length ?? 0,
      tasks: document.querySelectorAll('[data-agent-task]').length,
    };
  });
  console.log('assistant evidence review', JSON.stringify(review));
  if (review.verdict !== 'clear') failures.push('assistant review: a clean report should get a clear verdict');
  if (review.cards < 1 || review.ok < 1) failures.push('assistant review: no passing check card was rendered');
  if (review.tasks !== 1) failures.push('assistant review: the previous mode card was not replaced');

  await page.locator('[data-agent-tab="plan"]').click();
  await page.waitForSelector('[data-agent-task="plan"]', { timeout: 5000 });
  await page.waitForTimeout(120);
  const plan = await page.evaluate(() => {
    const task = document.querySelector('[data-agent-task="plan"]');
    return {
      cards: task?.querySelectorAll('[data-agent-card]').length ?? 0,
      eyebrows: Array.from(task?.querySelectorAll('.agent-card-eyebrow') ?? []).map((node) => node.textContent?.trim()),
      receipts: task?.querySelectorAll('[data-agent-receipts]').length ?? 0,
    };
  });
  console.log('assistant investigation plan', JSON.stringify(plan));
  if (plan.cards < 3) failures.push('assistant plan: expected an ordered plan with at least 3 steps');
  if (!plan.eyebrows[0]?.includes('步骤 01') || !plan.eyebrows[1]?.includes('步骤 02')) {
    failures.push('assistant plan: steps are not numbered in execution order');
  }
  if (plan.receipts !== plan.cards) failures.push('assistant plan: a step is missing its evidence receipt');
  await page.screenshot({ path: path.join(outDir, 'agent-plan.png') });

  await page.locator('[data-agent-input]').fill('只看成本');
  await page.locator('[data-agent-send]').click();
  await page.waitForFunction(
    () => document.querySelector('[data-agent-task="plan"] .agent-card-eyebrow')?.textContent?.includes('效率'),
    null,
    { timeout: 5000 },
  );
  await page.waitForTimeout(120);
  const focusedPlan = await page.evaluate(() => {
    const task = document.querySelector('[data-agent-task="plan"]');
    return {
      cards: task?.querySelectorAll('[data-agent-card]').length ?? 0,
      eyebrow: task?.querySelector('.agent-card-eyebrow')?.textContent ?? '',
      intro: task?.querySelector('.agent-task-intro')?.textContent ?? '',
    };
  });
  if (focusedPlan.cards !== 1 || !focusedPlan.eyebrow.includes('效率') || !focusedPlan.intro.includes('按你的要求')) {
    failures.push('assistant plan: the “只看成本” follow-up did not narrow the plan');
  }

  await page.locator('[data-agent-tab="report"]').click();
  await page.waitForTimeout(120);
  const reportGuidance = await page.evaluate(() => ({
    tasks: document.querySelectorAll('[data-agent-task]').length,
    href: document.querySelector('.agent-empty--task a.agent-chip')?.getAttribute('href') ?? null,
    text: document.querySelector('.agent-empty--task')?.textContent ?? '',
  }));
  if (
    reportGuidance.tasks !== 0 ||
    reportGuidance.href !== '#/report' ||
    !reportGuidance.text.includes('报告页')
  ) {
    failures.push('assistant report: the workbench mode should point to the live report instead of proposing blind edits');
  }
  await context.close();
}

// 13c. Report co-writer: proposes before/after changes, never edits until Apply,
// and Undo restores the exact previous draft.
{
  const { context, page } = await newOfflinePage({ width: 1440, height: 900 });
  await page.goto(`${fileUrl}#/report`, { waitUntil: 'load' });
  await page.waitForSelector('.paper-title');
  await page.waitForTimeout(800);
  const originalTitle = (await page.locator('.paper-title').textContent())?.replace(/\s+/g, ' ').trim() ?? '';
  await page.locator('[data-agent-open]').click();
  await page.waitForSelector('.agent-drawer');
  await page.locator('[data-agent-tab="report"]').click();
  await page.waitForSelector('[data-agent-task="report"]', { timeout: 5000 });
  await page.waitForTimeout(180);
  const reportProposals = await page.evaluate(() => ({
    count: document.querySelectorAll('[data-agent-proposal]').length,
    labels: Array.from(document.querySelectorAll('.agent-proposal-label')).map((node) => node.textContent?.trim()),
    states: Array.from(document.querySelectorAll('[data-agent-proposal]')).map((node) => node.getAttribute('data-agent-proposal-state')),
    title: document.querySelector('.paper-title')?.textContent?.replace(/\s+/g, ' ').trim() ?? '',
  }));
  console.log('assistant report proposals', JSON.stringify(reportProposals));
  if (reportProposals.count < 1) failures.push('assistant report: no edit proposal was rendered');
  if (reportProposals.title !== originalTitle) failures.push('assistant report: a proposal changed the title before Apply');
  if (!reportProposals.states.every((state) => state === 'idle')) failures.push('assistant report: proposals should start un-applied');
  const titleProposal = page.locator('[data-agent-proposal]').filter({ hasText: '主文标题' });
  if ((await titleProposal.count()) !== 1) {
    failures.push('assistant report: no proposal using the lead finding title was found');
  } else {
    await titleProposal.locator('[data-agent-apply]').click();
    await page.waitForTimeout(220);
    const applied = await page.evaluate(() => ({
      title: document.querySelector('.paper-title')?.textContent?.replace(/\s+/g, ' ').trim() ?? '',
      state: document.querySelector('[data-agent-proposal]')?.getAttribute('data-agent-proposal-state'),
      undo: Boolean(document.querySelector('[data-agent-undo]')),
      note: document.querySelector('.agent-apply-note')?.textContent ?? '',
    }));
    console.log('assistant report applied', JSON.stringify(applied));
    if (applied.title === originalTitle) failures.push('assistant report: Apply did not change the report title');
    if (applied.state !== 'applied' || !applied.undo) failures.push('assistant report: Apply did not expose an Undo control');
    if (!applied.note.includes('撤销')) failures.push('assistant report: Apply gave no undo status message');
    await page.locator('[data-agent-undo]').click();
    await page.waitForTimeout(220);
    const undoneTitle = (await page.locator('.paper-title').textContent())?.replace(/\s+/g, ' ').trim() ?? '';
    if (undoneTitle !== originalTitle) failures.push('assistant report: Undo did not restore the previous title');
  }

  // A live, edited draft is what evidence review reads. Causal wording and a
  // number absent from the selected evidence should both be caught.
  await page.keyboard.press('Escape');
  await page.waitForTimeout(220);
  await page.getByRole('button', { name: '编辑', exact: true }).click();
  await page.waitForSelector('.paper-title-input');
  await page.locator('.paper-title-input').fill('因为视频下降，阅读率只剩 99.9%。');
  await page.locator('.paper-title-input').blur();
  await page.getByRole('button', { name: '完成', exact: true }).click();
  await page.waitForTimeout(200);
  await page.locator('[data-agent-open]').click();
  await page.waitForSelector('.agent-drawer');
  await page.locator('[data-agent-tab="review"]').click();
  await page.waitForSelector('[data-agent-task="review"]', { timeout: 5000 });
  await page.waitForTimeout(160);
  const flaggedReview = await page.evaluate(() => {
    const task = document.querySelector('[data-agent-task="review"]');
    return {
      verdict: task?.querySelector('[data-agent-verdict]')?.getAttribute('data-agent-verdict') ?? null,
      cards: task?.querySelectorAll('[data-agent-card]').length ?? 0,
      text: task?.textContent ?? '',
    };
  });
  console.log('assistant review flagged', JSON.stringify({ verdict: flaggedReview.verdict, cards: flaggedReview.cards }));
  if (flaggedReview.verdict !== 'check' || flaggedReview.cards < 2) {
    failures.push('assistant review: edited causal wording and an unsupported number were not flagged');
  }
  if (!flaggedReview.text.includes('因为') || !flaggedReview.text.includes('99.9')) {
    failures.push('assistant review: the flagged cards did not name the offending wording/number');
  }
  await page.locator('[data-agent-input]').fill('只看数字');
  await page.locator('[data-agent-send]').click();
  await page.waitForFunction(
    () => {
      const task = document.querySelector('[data-agent-task="review"]');
      return task?.querySelectorAll('[data-agent-card]').length === 1 && task?.textContent?.includes('99.9');
    },
    null,
    { timeout: 5000 },
  );
  await page.waitForTimeout(120);
  const focusedReview = await page.evaluate(() => {
    const task = document.querySelector('[data-agent-task="review"]');
    return {
      cards: task?.querySelectorAll('[data-agent-card]').length ?? 0,
      text: task?.textContent ?? '',
      intro: task?.querySelector('.agent-task-intro')?.textContent ?? '',
    };
  });
  if (focusedReview.cards !== 1 || !focusedReview.text.includes('99.9') || focusedReview.text.includes('因果措辞')) {
    failures.push('assistant review: the “只看数字” follow-up did not narrow the review to numbers');
  }
  if (!focusedReview.intro.includes('数字')) failures.push('assistant review: the focused review did not mention its scope');
  await context.close();
}

// 13d. Report co-writer can also put an un-adopted finding back, and undo that.
{
  const { context, page } = await newOfflinePage({ width: 1440, height: 900 });
  await page.goto(`${fileUrl}#/workbench`, { waitUntil: 'load' });
  await page.waitForSelector('.wb-main');
  await page.waitForTimeout(600);
  await page.locator('.adopt-button').last().click();
  await page.waitForTimeout(200);
  await page.goto(`${fileUrl}#/report`, { waitUntil: 'load' });
  await page.waitForSelector('.paper-title');
  await page.waitForTimeout(700);
  const before = await page.locator('.paper-finding').count();
  await page.locator('[data-agent-open]').click();
  await page.waitForSelector('.agent-drawer');
  await page.locator('[data-agent-tab="report"]').click();
  await page.waitForSelector('[data-agent-task="report"]', { timeout: 5000 });
  await page.waitForTimeout(180);
  const addProposal = page.locator('[data-agent-proposal]').filter({ has: page.locator('.agent-change--add') });
  console.log('assistant report add proposals', await addProposal.count(), 'before findings', before);
  if ((await addProposal.count()) !== 1) {
    failures.push('assistant report: an un-adopted finding produced no Add proposal');
  } else {
    await addProposal.locator('[data-agent-apply]').click();
    await page.waitForTimeout(260);
    const after = await page.locator('.paper-finding').count();
    if (after !== before + 1) failures.push(`assistant report: Add proposal changed findings ${before} -> ${after}`);
    await page.locator('[data-agent-undo]').click();
    await page.waitForTimeout(260);
    const undone = await page.locator('.paper-finding').count();
    if (undone !== before) failures.push(`assistant report: Undo did not restore findings ${before} -> ${undone}`);
  }
  await context.close();
}

// 13e. Model channel: with a configured key and a mocked OpenAI-compatible
// reply, the suggestion cards are rewritten by the model while their proof and
// tool receipts stay bound to the deterministic candidates.
{
  const { context, page } = await newOfflinePage({ width: 1440, height: 900 });
  await page.addInitScript(() =>
    localStorage.setItem(
      'corollary:agent-settings',
      JSON.stringify({
        provider: 'zhipu',
        baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
        model: 'glm-4-flash',
        apiKey: 'sk-qa-mock',
      }),
    ),
  );
  await page.goto(`${fileUrl}#/workbench`, { waitUntil: 'load' });
  await page.waitForSelector('.wb-main');
  await page.waitForTimeout(500);
  await page.evaluate(() => {
    window.fetch = async (_input, init) => {
      const body = JSON.parse(String(init?.body || '{}'));
      const prompt = (body.messages || [])
        .filter((message) => message.role === 'user')
        .map((message) => String(message.content || ''))
        .join('\n');
      const ids = [
        ...new Set(
          Array.from(prompt.matchAll(/"id":"(suggest-[^"]+)"/g), (match) => match[1]),
        ),
      ].slice(0, 4);
      const content = JSON.stringify({
        intro: 'MOCK MODEL INTRO.',
        cards: ids.map((id) => ({
          id,
          title: 'MOCK REFINED TITLE',
          body: 'MOCK GROUNDED WHY',
        })),
      });
      return new Response(
        JSON.stringify({ choices: [{ message: { role: 'assistant', content } }] }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    };
  });
  await page.locator('[data-agent-open]').click();
  await page.waitForSelector('.agent-drawer');
  await page.locator('[data-agent-tab="suggest"]').click();
  await page.waitForSelector('[data-agent-task="suggest"]', { timeout: 5000 });
  await page.waitForTimeout(160);
  const modelTask = await page.evaluate(() => {
    const task = document.querySelector('[data-agent-task="suggest"]');
    return {
      badge: document.querySelector('[data-agent-mode]')?.getAttribute('data-agent-mode') ?? null,
      channel: task?.getAttribute('data-agent-channel') ?? null,
      fallback: task?.querySelector('[data-agent-fallback]')?.getAttribute('data-agent-fallback') ?? null,
      intro: task?.querySelector('.agent-task-intro')?.textContent ?? '',
      cards: Array.from(task?.querySelectorAll('[data-agent-card]') ?? []).map((card) => ({
        title: card.querySelector('.agent-card-title')?.textContent?.trim() ?? '',
        proof: card.querySelectorAll('[data-agent-proof] > div').length,
        receipts: card.querySelectorAll('[data-agent-receipts]').length,
      })),
    };
  });
  console.log('assistant model channel', JSON.stringify(modelTask));
  if (modelTask.badge !== 'model' || modelTask.channel !== 'model') {
    failures.push('assistant model: a configured key did not use the model channel');
  }
  if (modelTask.fallback) failures.push('assistant model: the mocked model reply unexpectedly fell back');
  if (modelTask.intro !== 'MOCK MODEL INTRO.') failures.push('assistant model: the model intro was not shown');
  if (modelTask.cards.length < 2 || modelTask.cards.length > 4) {
    failures.push('assistant model: the model channel lost the 2–4 card limit');
  }
  if (!modelTask.cards.every((card) => card.title === 'MOCK REFINED TITLE' && card.proof > 0 && card.receipts > 0)) {
    failures.push('assistant model: model wording lost its local proof or tool receipts');
  }
  await page.locator('[data-agent-input]').fill('只看成本');
  await page.locator('[data-agent-send]').click();
  await page.waitForFunction(
    () => {
      const task = document.querySelector('[data-agent-task="suggest"]');
      return task?.querySelectorAll('[data-agent-card]').length === 1 && task?.getAttribute('data-agent-channel') === 'model';
    },
    null,
    { timeout: 5000 },
  );
  const filteredModel = await page.evaluate(() => {
    const task = document.querySelector('[data-agent-task="suggest"]');
    return {
      channel: task?.getAttribute('data-agent-channel') ?? null,
      fallback: task?.querySelector('[data-agent-fallback]')?.getAttribute('data-agent-fallback') ?? null,
      cards: task?.querySelectorAll('[data-agent-card]').length ?? 0,
      title: task?.querySelector('.agent-card-title')?.textContent?.trim() ?? '',
      hasFollowUp: Boolean(task?.querySelector('[data-agent-followup]')),
    };
  });
  if (filteredModel.channel !== 'model' || filteredModel.fallback || filteredModel.cards !== 1 || filteredModel.title !== 'MOCK REFINED TITLE' || !filteredModel.hasFollowUp) {
    failures.push('assistant model: a one-card focused follow-up lost its model channel, local proof or action');
  }
  await context.close();
}

// 14. React Bits components (BlurText, ScrollReveal, CountUp, SpotlightCard, Magnet,
//     GlassSurface, AnimatedList, SplitText, RotatingText): text stays whole, the
//     entries keep their button semantics, and every surface settles to a static
//     final state under reduced motion.
{
  const { context, page } = await newOfflinePage({ width: 1440, height: 900 });
  await page.goto(`${fileUrl}#/`, { waitUntil: 'load' });
  try {
    await page.waitForFunction(
      () =>
        document.querySelector('.home-claim')?.getAttribute('data-bit-state') === 'done' &&
        document.querySelectorAll('[data-countup-done="true"]').length >= 1,
      null,
      { timeout: 8000 },
    );
  } catch {
    failures.push('bits: home claim / reading count-up did not settle in time');
  }
  const bitsHome = await page.evaluate(() => {
    const claim = document.querySelector('.home-claim');
    const support = document.querySelector('.home-claim-support');
    const reading = document.querySelector('.reading');
    const glass = document.querySelector('[data-bit-glass]');
    const magnet = document.querySelector('.entry-magnet');
    return {
      claim: claim?.textContent?.trim() ?? '',
      claimTag: claim?.tagName ?? null,
      claimPieces: document.querySelectorAll('.home-claim .bit-blur__piece').length,
      claimState: claim?.getAttribute('data-bit-state') ?? null,
      support: support?.textContent?.trim() ?? '',
      supportState: support?.getAttribute('data-bit-scroll-reveal') ? support.getAttribute('data-bit-state') : null,
      readingTag: reading?.tagName ?? null,
      readingText: document.querySelector('.reading-value')?.textContent?.trim() ?? '',
      readingDone: document.querySelectorAll('.reading-value [data-countup-done="true"]').length,
      glassMounted: Boolean(glass),
      glassBackdrop: glass ? getComputedStyle(glass).backdropFilter : null,
      spotlights: document.querySelectorAll('.home-entries .spotlight-card').length,
      spotlightLightPointer: getComputedStyle(
        document.querySelector('.home-entries .spotlight-card__light') ?? document.body,
      ).pointerEvents,
      entries: document.querySelectorAll('.home-entries .entry').length,
      primaryTag: document.querySelector('.entry--primary')?.tagName ?? null,
      primaryText: document.querySelector('.entry--primary')?.textContent?.replace(/\s+/g, ' ').trim() ?? '',
      magnet: Boolean(magnet),
      magnetHoldsPrimary: Boolean(magnet?.querySelector('.entry--primary')),
      magnetTabIndex: magnet?.getAttribute('tabindex') ?? null,
    };
  });
  console.log('bits home', JSON.stringify(bitsHome));
  if (bitsHome.claim !== '从证据到 AI 功能，一条工作流做完') {
    failures.push(`bits: home claim text changed (${bitsHome.claim})`);
  }
  if (bitsHome.claimTag !== 'H1' || bitsHome.claimPieces < 2) {
    failures.push('bits: home claim is not the split BlurText heading');
  }
  if (bitsHome.claimState !== 'done') failures.push('bits: BlurText never settled to its final state');
  if (bitsHome.support !== '读懂变化，用决策简报判断优先级，把依据写进 AI 功能 PRD，再用评测、反馈和红队验证质量。') {
    failures.push(`bits: home support text changed (${bitsHome.support})`);
  }
  if (bitsHome.readingTag !== 'ARTICLE') failures.push('bits: reading block is no longer an article');
  if (bitsHome.readingText !== '32.7% 阅读率' || bitsHome.readingDone !== 1) {
    failures.push(`bits: reading count-up did not land on 32.7% (${bitsHome.readingText})`);
  }
  if (!bitsHome.glassMounted || !bitsHome.glassBackdrop?.includes('url(')) {
    failures.push(`bits: reading card is not mounted on GlassSurface (${bitsHome.glassBackdrop})`);
  }
  if (bitsHome.spotlights !== 3) failures.push(`bits: expected three spotlight entries, found ${bitsHome.spotlights}`);
  if (bitsHome.spotlightLightPointer !== 'none') {
    failures.push('bits: spotlight layer intercepts pointer events');
  }
  if (bitsHome.entries !== 3 || bitsHome.primaryTag !== 'BUTTON' || !bitsHome.primaryText.includes('用样例数据开始')) {
    failures.push('bits: entries lost their button semantics or labels');
  }
  if (!bitsHome.magnet || !bitsHome.magnetHoldsPrimary || bitsHome.magnetTabIndex !== null) {
    failures.push('bits: magnet wrapper changed focus order or lost the primary entry');
  }

  await page.locator('.entry--primary').hover();
  await page.waitForTimeout(520);
  const bitsHover = await page.evaluate(() => {
    const card = document.querySelector('.entry-shell');
    return {
      spotlight: card?.getAttribute('data-spotlight') ?? null,
      lightOpacity: Number(card?.querySelector('.spotlight-card__light')?.style.opacity ?? '0'),
      spotX: card?.style.getPropertyValue('--bit-spot-x') ?? '',
    };
  });
  console.log('bits hover', JSON.stringify(bitsHover));
  if (bitsHover.spotlight !== 'on' || !(bitsHover.lightOpacity > 0.05) || !bitsHover.spotX) {
    failures.push('bits: spotlight did not follow the pointer on the entry card');
  }

  await page.goto(`${fileUrl}#/workbench`, { waitUntil: 'load' });
  try {
    await page.waitForFunction(
      () => document.querySelectorAll('.kpi-value [data-countup-done="true"]').length === 4,
      null,
      { timeout: 7000 },
    );
  } catch {
    failures.push('bits: workbench KPI count-ups did not finish');
  }
  await page.locator('.insight').first().scrollIntoViewIfNeeded();
  await page.waitForTimeout(900);
  const bitsWorkbench = await page.evaluate(() => {
    const items = Array.from(document.querySelectorAll('.insight-list .bit-list__item'));
    const first = document.querySelector('.insight');
    return {
      kpis: Array.from(document.querySelectorAll('.kpi-value')).map((node) => node.textContent?.trim() ?? ''),
      items: items.length,
      states: items.map((node) => node.getAttribute('data-state')),
      insights: document.querySelectorAll('.insight').length,
      firstOpacity: first ? getComputedStyle(first.parentElement ?? first).opacity : null,
    };
  });
  console.log('bits workbench', JSON.stringify(bitsWorkbench));
  if (!bitsWorkbench.kpis.includes('680.1万') || !bitsWorkbench.kpis.includes('¥2.59')) {
    failures.push(`bits: workbench KPI figures changed (${bitsWorkbench.kpis.join(', ')})`);
  }
  if (bitsWorkbench.items !== 5 || bitsWorkbench.insights !== 5) {
    failures.push('bits: animated findings list lost an insight');
  }
  if (bitsWorkbench.states[0] !== 'in' || bitsWorkbench.firstOpacity !== '1') {
    failures.push('bits: first finding did not reveal after scrolling into view');
  }
  const countBefore = await page.locator('.wb-report-count').innerText();
  await page.locator('.audit-button').first().click();
  await page.waitForTimeout(260);
  const auditState = await page.evaluate(() => {
    const panel = document.querySelector('.insight-audit');
    return {
      open: panel?.classList.contains('is-open') ?? false,
      expanded: document.querySelector('.audit-button')?.getAttribute('aria-expanded') ?? null,
      rows: panel?.querySelectorAll('.audit-grid > div').length ?? 0,
    };
  });
  if (!auditState.open || auditState.expanded !== 'true' || auditState.rows < 1) {
    failures.push(`bits: audit panel no longer opens inside the animated list (${JSON.stringify(auditState)})`);
  }
  await page.locator('.adopt-button').first().click();
  await page.waitForTimeout(200);
  const countAfter = await page.locator('.wb-report-count').innerText();
  if (Number(countAfter) !== Number(countBefore) - 1) {
    failures.push(`bits: adopt toggle inside the animated list did not update the count (${countBefore} -> ${countAfter})`);
  }
  // The report title is derived from the adopted set, so compare the report
  // cover against the workbench peek instead of a hard-coded sentence.
  const expectedTitle = (await page.locator('.report-peek-title').innerText()).replace(/\s+/g, ' ').trim();

  await page.goto(`${fileUrl}#/report`, { waitUntil: 'load' });
  await page.waitForSelector('.paper-title', { timeout: 8000 });
  await page.waitForTimeout(1600);
  const bitsReport = await page.evaluate(() => {
    const title = document.querySelector('.paper-title');
    const chars = Array.from(document.querySelectorAll('.paper-title .split-char'));
    const last = chars[chars.length - 1];
    return {
      tag: title?.tagName ?? null,
      text: title?.textContent?.replace(/\s+/g, ' ').trim() ?? '',
      chars: chars.length,
      lastOpacity: last ? getComputedStyle(last).opacity : null,
      lastTransform: last ? getComputedStyle(last).transform : null,
      height: title ? Math.round(title.getBoundingClientRect().height) : 0,
    };
  });
  console.log('bits report', JSON.stringify(bitsReport));
  if (bitsReport.tag !== 'H1' || !expectedTitle || bitsReport.text !== expectedTitle) {
    failures.push(`bits: report title text changed (${bitsReport.text} vs ${expectedTitle})`);
  }
  if (bitsReport.chars < 6) failures.push('bits: report title was not split by SplitText');
  if (bitsReport.lastOpacity !== '1' || bitsReport.lastTransform !== 'none') {
    failures.push('bits: report title characters did not settle');
  }
  if (bitsReport.height < 20) failures.push('bits: report title has no layout height');

  await page.getByRole('button', { name: '编辑', exact: true }).click();
  await page.waitForTimeout(200);
  const editing = await page.evaluate(() => ({
    input: Boolean(document.querySelector('.paper-title-input')),
    title: Boolean(document.querySelector('.paper-title')),
  }));
  await page.getByRole('button', { name: '完成', exact: true }).click();
  await page.waitForTimeout(600);
  const afterEdit = await page.evaluate(() => ({
    title: document.querySelector('.paper-title')?.textContent?.replace(/\s+/g, ' ').trim() ?? '',
    chars: document.querySelectorAll('.paper-title .split-char').length,
  }));
  if (!editing.input || editing.title) failures.push('bits: editing the title did not swap SplitText for the textarea');
  if (afterEdit.title !== expectedTitle || afterEdit.chars < 6) {
    failures.push(`bits: SplitText did not rebuild after editing (${afterEdit.title})`);
  }

  await page.goto(`${fileUrl}#/workbench`, { waitUntil: 'load' });
  await page.waitForSelector('.wb-main', { timeout: 6000 });
  await page.waitForTimeout(500);
  await page.locator('[data-agent-open]').click();
  await page.waitForSelector('.agent-empty', { timeout: 4000 });
  const rotateFirst = await page.evaluate(() => ({
    text: document.querySelector('.agent-empty [data-bit-rotate]')?.textContent?.trim() ?? '',
    state: document.querySelector('.agent-empty [data-bit-rotate]')?.getAttribute('data-bit-rotate-state') ?? null,
    chips: document.querySelectorAll('.agent-empty .agent-chip').length,
  }));
  try {
    await page.waitForFunction(
      (previous) => (document.querySelector('.agent-empty [data-bit-rotate]')?.textContent?.trim() ?? '') !== previous,
      rotateFirst.text,
      { timeout: 5000 },
    );
  } catch {
    failures.push('bits: rotating prompt did not advance');
  }
  const rotateNext = await page.evaluate(
    () => document.querySelector('.agent-empty [data-bit-rotate]')?.textContent?.trim() ?? '',
  );
  console.log('bits drawer', JSON.stringify({ rotateFirst, rotateNext }));
  if (rotateFirst.text !== '哪一周最异常？') {
    failures.push(`bits: rotating prompt did not start on the first suggestion (${rotateFirst.text})`);
  }
  if (rotateFirst.chips !== 4) failures.push(`bits: assistant chips changed (${rotateFirst.chips})`);
  if (rotateNext === rotateFirst.text) failures.push('bits: rotating prompt stayed on the first question');
  await context.close();
}

// 14b. Reduced motion: every bits surface renders its static final state.
{
  const { context, page } = await newOfflinePage({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(`${fileUrl}#/`, { waitUntil: 'load' });
  await page.waitForTimeout(900);
  const reducedHome = await page.evaluate(() => {
    const claim = document.querySelector('.home-claim');
    const support = document.querySelector('.home-claim-support');
    const claimPiece = claim?.querySelector('.bit-blur__piece') ?? claim;
    const supportPiece = support?.querySelector('[data-bit-reveal-piece]') ?? support;
    return {
      claim: claim?.textContent?.trim() ?? '',
      claimOpacity: claimPiece ? getComputedStyle(claimPiece).opacity : null,
      support: support?.textContent?.trim() ?? '',
      supportTransform: supportPiece ? getComputedStyle(supportPiece).transform : null,
      glass: Boolean(document.querySelector('[data-bit-glass]')),
      readingClass: document.querySelector('.reading')?.getAttribute('class') ?? '',
      readingText: document.querySelector('.reading-value')?.textContent?.trim() ?? '',
      readingDone: document.querySelectorAll('.reading-value [data-countup-done="true"]').length,
    };
  });
  console.log('bits reduced home', JSON.stringify(reducedHome));
  if (
    reducedHome.claim !== '从证据到 AI 功能，一条工作流做完' ||
    reducedHome.support !== '读懂变化，用决策简报判断优先级，把依据写进 AI 功能 PRD，再用评测、反馈和红队验证质量。'
  ) {
    failures.push('bits: reduced-motion home copy is incomplete');
  }
  if (reducedHome.claimOpacity !== '1' || reducedHome.supportTransform !== 'none') {
    failures.push('bits: reduced-motion home still animates');
  }
  if (reducedHome.glass) failures.push('bits: GlassSurface mounted under reduced motion instead of the plain glass card');
  if (reducedHome.readingText !== '32.7% 阅读率' || reducedHome.readingDone !== 1) {
    failures.push('bits: reduced-motion reading block is not on its final value');
  }

  await page.goto(`${fileUrl}#/workbench`, { waitUntil: 'load' });
  await page.waitForTimeout(900);
  const reducedWorkbench = await page.evaluate(() => {
    const items = Array.from(document.querySelectorAll('.insight-list .bit-list__item'));
    return {
      states: items.map((node) => node.getAttribute('data-state')),
      opacity: items.map((node) => getComputedStyle(node).opacity),
      transform: items.map((node) => getComputedStyle(node).transform),
      done: document.querySelectorAll('.kpi-value [data-countup-done="true"]').length,
      kpis: Array.from(document.querySelectorAll('.kpi-value')).map((node) => node.textContent?.trim() ?? ''),
    };
  });
  console.log('bits reduced workbench', JSON.stringify(reducedWorkbench));
  if (
    reducedWorkbench.states.some((state) => state !== 'in') ||
    reducedWorkbench.opacity.some((value) => value !== '1') ||
    reducedWorkbench.transform.some((value) => value !== 'none')
  ) {
    failures.push('bits: reduced-motion findings list is not static');
  }
  if (reducedWorkbench.done !== 4 || reducedWorkbench.kpis.includes('0')) {
    failures.push('bits: reduced-motion KPI values are not final');
  }

  await page.locator('[data-agent-open]').click();
  await page.waitForSelector('.agent-empty', { timeout: 4000 });
  const reducedRotate = await page.evaluate(() => ({
    text: document.querySelector('.agent-empty [data-bit-rotate]')?.textContent?.trim() ?? '',
    state: document.querySelector('.agent-empty [data-bit-rotate]')?.getAttribute('data-bit-rotate-state') ?? null,
  }));
  await page.waitForTimeout(3100);
  const reducedRotateLater = await page.evaluate(
    () => document.querySelector('.agent-empty [data-bit-rotate]')?.textContent?.trim() ?? '',
  );
  console.log('bits reduced rotate', JSON.stringify({ reducedRotate, reducedRotateLater }));
  if (reducedRotate.state !== 'static' || reducedRotateLater !== reducedRotate.text) {
    failures.push('bits: rotating prompt still moves under reduced motion');
  }
  await context.close();
}

// 15. Homepage editorial cover: the reading is inside the first screen, the
//     old below-fold reading block is gone, and the new motion ingredients
//     settle into a static, readable state under reduced motion.
{
  const { context, page } = await newOfflinePage({ width: 1440, height: 900 });
  await page.goto(`${fileUrl}#/`, { waitUntil: 'load' });
  await page.waitForTimeout(1900);
  const cover = await page.evaluate(() => {
    const box = (selector) => {
      const el = document.querySelector(selector);
      if (!el) return null;
      const rect = el.getBoundingClientRect();
      return { top: Math.round(rect.top), bottom: Math.round(rect.bottom), width: Math.round(rect.width) };
    };
    const pieces = Array.from(document.querySelectorAll('.home-claim .bit-blur__piece'));
    const paperLayers = Array.from(document.querySelectorAll('.reading-paper'));
    const lens = document.querySelector('.reading-value-wrap');
    return {
      readingInHero: Boolean(document.querySelector('.home-hero .reading')),
      oldReadingGone: !document.querySelector('.home-reading'),
      readingBox: box('.home-hero .reading'),
      primaryBox: box('.entry--primary'),
      entryHints: document.querySelectorAll('.entry-hint').length,
      papers: paperLayers.length,
      seal: document.querySelector('.reading-seal')?.textContent?.trim() ?? '',
      lens: Boolean(document.querySelector('.reading-lens')),
      thread: Boolean(document.querySelector('.reading-thread__ink')),
      titleFont: getComputedStyle(document.querySelector('.home-claim')).fontFamily,
      numberFont: getComputedStyle(document.querySelector('.reading-value')).fontFamily,
      readingDone: document.querySelectorAll('.reading-value [data-countup-done="true"]').length,
      readingText: document.querySelector('.reading-value')?.textContent?.trim() ?? '',
      claimRows: Array.from(new Set(pieces.map((p) => Math.round(p.getBoundingClientRect().top)))).length,
      zhouBaoTogether: pieces.length >= 8
        ? Math.abs(pieces[6].getBoundingClientRect().top - pieces[7].getBoundingClientRect().top) < 2
        : false,
      lensOpacityBeforeHover: lens ? getComputedStyle(lens.querySelector('.reading-lens')).opacity : null,
    };
  });
  console.log('home editorial cover', JSON.stringify(cover));
  if (!cover.readingInHero || !cover.oldReadingGone) failures.push('home upgrade: reading card was not moved into the hero');
  if (!cover.readingBox || cover.readingBox.top < 0 || cover.readingBox.bottom > 900) {
    failures.push('home upgrade: reading cover is not inside the desktop first screen');
  }
  if (!cover.primaryBox || cover.primaryBox.bottom > 900) failures.push('home upgrade: primary entry is not inside the first screen');
  if (cover.entryHints !== 0) failures.push('home upgrade: redundant entry hint sentences are still present');
  if (cover.papers !== 2 || !cover.lens || !cover.thread || cover.seal !== '可复算') {
    failures.push('home upgrade: paper layers, lens, reading thread or seal is missing');
  }
  if (!cover.titleFont.includes('Noto Serif SC') || !cover.numberFont.includes('Anton')) {
    failures.push(`home upgrade: display fonts were not applied (${cover.titleFont} / ${cover.numberFont})`);
  }
  if (cover.readingText !== '32.7% 阅读率' || cover.readingDone !== 1) {
    failures.push(`home upgrade: reading did not settle on 32.7% (${cover.readingText})`);
  }
  if (cover.claimRows !== 2 || !cover.zhouBaoTogether) {
    failures.push('home upgrade: Chinese claim should break cleanly into two lines without splitting 周报');
  }
  if (cover.lensOpacityBeforeHover !== '0') failures.push('home upgrade: reading lens should be hidden until hover');

  const glass = await page.evaluate(() => {
    const alphaOf = (value) => {
      const slash = value.match(/\/\s*([\d.]+)\)/);
      if (slash) return Number(slash[1]);
      const rgba = value.match(/,\s*([\d.]+)\)$/);
      return rgba ? Number(rgba[1]) : 1;
    };
    const entries = Array.from(document.querySelectorAll('.home-entries .entry')).map((entry) => {
      const style = getComputedStyle(entry);
      return {
        alpha: alphaOf(style.backgroundColor),
        blur: style.backdropFilter,
        radius: style.borderRadius,
      };
    });
    const water = Array.from(document.querySelectorAll('.home-water')).map((layer) => {
      const style = getComputedStyle(layer);
      return {
        animation: style.animationName,
        duration: style.animationDuration,
        delay: style.animationDelay,
      };
    });
    const ambient = document
      .getAnimations()
      .filter((animation) => ['home-water-drift', 'reading-rail-flow', 'home-glass-sweep'].includes(animation.animationName));
    const counts = {};
    for (const animation of ambient) counts[animation.animationName] = (counts[animation.animationName] ?? 0) + 1;
    return {
      entries,
      water,
      counts,
      playStates: Array.from(new Set(ambient.map((animation) => animation.playState))),
      railRunner: Boolean(document.querySelector('.reading-rail-runner')),
      sweepPseudo: getComputedStyle(document.querySelector('.reading'), '::after').animationName,
    };
  });
  console.log('home water glass', JSON.stringify(glass));
  if (glass.entries.length !== 3) failures.push('home glass: expected three entry surfaces');
  for (const [index, entry] of glass.entries.entries()) {
    if (!(entry.alpha > 0.3 && entry.alpha < 1) || !entry.blur.includes('blur(') || entry.radius !== '16px') {
      failures.push(`home glass: entry ${index + 1} is not a translucent blurred 16px surface (${JSON.stringify(entry)})`);
    }
  }
  if (
    glass.water.length !== 3 ||
    glass.water.some((layer) => layer.animation !== 'home-water-drift') ||
    new Set(glass.water.map((layer) => layer.delay)).size !== 3 ||
    !glass.railRunner ||
    glass.counts['home-water-drift'] !== 3 ||
    glass.counts['home-glass-sweep'] !== 4 ||
    glass.counts['reading-rail-flow'] !== 1 ||
    glass.sweepPseudo !== 'home-glass-sweep' ||
    glass.playStates.some((state) => state !== 'running')
  ) {
    failures.push('home ambient: water-light drift, evidence-rail flow or edge sweeps are not running');
  }

  await page.locator('.reading-value-wrap').hover();
  await page.waitForTimeout(260);
  const lens = await page.evaluate(() => ({
    opacity: getComputedStyle(document.querySelector('.reading-lens')).opacity,
    tip: getComputedStyle(document.querySelector('.reading-tip')).opacity,
    tipText: document.querySelector('.reading-tip')?.textContent?.trim() ?? '',
  }));
  console.log('home reading lens', JSON.stringify(lens));
  if (Number(lens.opacity) < 0.9 || Number(lens.tip) < 0.9 || !lens.tipText.includes('阅读量 ÷ 曝光量')) {
    failures.push('home upgrade: reading lens / formula tooltip did not appear on hover');
  }

  await page.locator('.home-secondary .entry').first().hover();
  await page.waitForTimeout(300);
  const entryHover = await page.evaluate(() => {
    const button = document.querySelector('.home-secondary .entry');
    const meta = button?.querySelector('.entry-meta');
    const cue = button?.querySelector('.entry-cue');
    return {
      meta: meta ? getComputedStyle(meta).opacity : null,
      cue: cue ? getComputedStyle(cue).opacity : null,
      cueText: cue?.textContent?.replace(/\s+/g, ' ').trim() ?? '',
    };
  });
  console.log('home entry hover', JSON.stringify(entryHover));
  if (entryHover.meta !== '0' || entryHover.cue !== '1' || !entryHover.cueText.includes('直接看成品报告')) {
    failures.push('home upgrade: entry hover did not swap meta for its action label');
  }

  await page.locator('.entry--primary').click();
  await page.waitForTimeout(80);
  const gateOpen = await page.locator('.home-transition').count();
  await page.waitForFunction(() => window.location.hash === '#/workbench', null, { timeout: 3000 });
  console.log('home primary transition', JSON.stringify({ gateOpen, hash: '#/workbench' }));
  if (gateOpen !== 1) failures.push('home upgrade: primary click did not show the authored transition');
  await context.close();

  const reducedContext = await newOfflinePage({ width: 1440, height: 900 });
  await reducedContext.page.emulateMedia({ reducedMotion: 'reduce' });
  await reducedContext.page.goto(`${fileUrl}#/`, { waitUntil: 'load' });
  await reducedContext.page.waitForTimeout(800);
  const reducedCover = await reducedContext.page.evaluate(() => {
    const reading = document.querySelector('.reading-cover');
    const seal = document.querySelector('.reading-seal');
    const lastPiece = document.querySelector('.home-claim .bit-blur__piece:nth-last-child(1)');
    const underline = lastPiece ? getComputedStyle(lastPiece, '::after') : null;
    return {
      readingOpacity: reading ? getComputedStyle(reading).opacity : null,
      readingAnimation: reading ? getComputedStyle(reading).animationName : null,
      sealOpacity: seal ? getComputedStyle(seal).opacity : null,
      sealAnimation: seal ? getComputedStyle(seal).animationName : null,
      underlineTransform: underline?.transform ?? null,
      waterAnimation: getComputedStyle(document.querySelector('.home-water')).animationName,
      sweepAnimation: getComputedStyle(document.querySelector('.entry-shell'), '::after').animationName,
      railAnimation: getComputedStyle(document.querySelector('.reading-rail-runner')).animationName,
    };
  });
  console.log('home reduced cover', JSON.stringify(reducedCover));
  if (reducedCover.readingOpacity !== '1' || reducedCover.readingAnimation !== 'none' ||
      reducedCover.sealOpacity !== '1' || reducedCover.sealAnimation !== 'none') {
    failures.push('home upgrade: reduced-motion reading cover is not immediately static');
  }
  if (reducedCover.underlineTransform !== 'matrix(1, 0, 0, 1, 0, 0)' && reducedCover.underlineTransform !== 'none') {
    failures.push(`home upgrade: reduced-motion keyword underline is still animating (${reducedCover.underlineTransform})`);
  }
  if (
    reducedCover.waterAnimation !== 'none' ||
    reducedCover.sweepAnimation !== 'none' ||
    reducedCover.railAnimation !== 'none'
  ) {
    failures.push('home ambient: reduced-motion water light, rail flow or edge sweep is still animating');
  }
  await reducedContext.context.close();

  // Ambient loops pause in place when the main stage scrolls out of view, then
  // resume when it returns. Interaction motion is not part of this selector.
  const ambientContext = await newOfflinePage({ width: 1440, height: 600 });
  await ambientContext.page.goto(`${fileUrl}#/`, { waitUntil: 'load' });
  await ambientContext.page.waitForTimeout(1700);
  const ambientBefore = await ambientContext.page.evaluate(
    () => document.querySelector('.home')?.getAttribute('data-ambient-paused') ?? null,
  );
  await ambientContext.page.evaluate(() => {
    const spacer = document.createElement('div');
    spacer.style.height = '2000px';
    document.body.append(spacer);
    window.scrollTo(0, document.documentElement.scrollHeight);
  });
  await ambientContext.page.waitForFunction(
    () => document.querySelector('.home')?.getAttribute('data-ambient-paused') === 'true',
    null,
    { timeout: 2500 },
  );
  const ambientPaused = await ambientContext.page.evaluate(() =>
    document
      .getAnimations()
      .filter((animation) =>
        ['home-water-drift', 'reading-rail-flow', 'home-glass-sweep'].includes(animation.animationName),
      )
      .map((animation) => animation.playState),
  );
  await ambientContext.page.evaluate(() => window.scrollTo(0, 0));
  await ambientContext.page.waitForFunction(
    () => document.querySelector('.home')?.getAttribute('data-ambient-paused') === 'false',
    null,
    { timeout: 2500 },
  );
  const ambientResumed = await ambientContext.page.evaluate(() =>
    document
      .getAnimations()
      .filter((animation) =>
        ['home-water-drift', 'reading-rail-flow', 'home-glass-sweep'].includes(animation.animationName),
      )
      .map((animation) => animation.playState),
  );
  console.log('home ambient pause', JSON.stringify({ ambientBefore, ambientPaused, ambientResumed }));
  if (
    ambientBefore !== 'false' ||
    ambientPaused.some((state) => state !== 'paused') ||
    ambientResumed.some((state) => state !== 'running')
  ) {
    failures.push('home ambient: loops did not pause offscreen and resume when visible');
  }
  await ambientContext.context.close();
}

// 16. The homepage evidence deck: five real finding cards, manual navigation,
//     keyboard arrows, touch swipe, focus retention and a static reduced state.
{
  const { context, page } = await newOfflinePage({ width: 1440, height: 900 });
  await page.goto(`${fileUrl}#/`, { waitUntil: 'load' });
  await page.waitForTimeout(1900);
  const deckState = () =>
    page.evaluate(() => ({
      value: document.querySelector('.reading-value')?.textContent?.replace(/\s+/g, ' ').trim() ?? '',
      valueDone: Boolean(document.querySelector('.reading-value [data-countup-done="true"]')),
      chart: document.querySelector('.reading-figure svg')?.getAttribute('class') ?? '',
      activePage: document.querySelector('.reading-page.is-active')?.textContent?.trim() ?? '',
      currentPages: document.querySelectorAll('.reading-page[aria-current="true"]').length,
      arrowLabels: Array.from(document.querySelectorAll('.reading-arrow')).map(
        (node) => node.getAttribute('aria-label') ?? '',
      ),
      live: document.querySelector('.reading-cover .sr-only[aria-live]')?.textContent?.trim() ?? '',
      valueAria: document.querySelector('.reading-value-wrap')?.getAttribute('aria-label') ?? '',
      peeks: Array.from(document.querySelectorAll('.reading-paper')).map((node) => ({
        index: node.querySelector('.reading-peek__index')?.textContent?.trim() ?? '',
        label: node.querySelector('.reading-peek__label')?.textContent?.trim() ?? '',
        aria: node.getAttribute('aria-label') ?? '',
        display: getComputedStyle(node).display,
      })),
      arrowTips: Array.from(document.querySelectorAll('.reading-arrow-tip')).map(
        (node) => node.textContent?.trim() ?? '',
      ),
    }));
  const waitDeckValue = (value) =>
    page.waitForFunction(
      (expected) =>
        document.querySelector('.reading-value')?.textContent?.includes(expected) &&
        Boolean(document.querySelector('.reading-value [data-countup-done="true"]')),
      value,
      { timeout: 3500 },
    );

  const pages = await page.locator('.reading-page').count();
  console.log('home deck navigation', JSON.stringify({ pages }));
  if (pages !== 5) failures.push(`home deck: expected five pages, found ${pages}`);

  const expectedSlides = [
    { value: '32.7%', chart: 'reading-chart--trend', page: '01', peek: '趋势' },
    { value: '67%', chart: 'reading-chart--driver', page: '02', peek: '拆解变化' },
    { value: '14.6%', chart: 'reading-chart--anomaly', page: '03', peek: '异常' },
    { value: '31.2%', chart: 'reading-chart--structure', page: '04', peek: '结构' },
    { value: '¥2.59', chart: 'reading-chart--efficiency', page: '05', peek: '效率' },
  ];
  for (let index = 0; index < expectedSlides.length; index += 1) {
    const expected = expectedSlides[index];
    await waitDeckValue(expected.value);
    const state = await deckState();
    console.log('home deck slide', JSON.stringify({ index: index + 1, ...state }));
    if (!state.value.includes(expected.value) || !state.chart.includes(expected.chart)) {
      failures.push(`home deck: slide ${index + 1} did not show ${expected.value} / ${expected.chart}`);
    }
    if (state.activePage !== expected.page || state.currentPages !== 1) {
      failures.push(`home deck: slide ${index + 1} has the wrong active page indicator`);
    }
    if (state.arrowLabels.some((label) => !label.trim())) failures.push('home deck: arrow has no accessible label');
    if (!state.live.includes(expected.page === '01' ? '第 1 张' : `第 ${index + 1} 张`) || !state.valueAria.includes(expected.chart.split('--')[1] === 'efficiency' ? '¥2.59' : expected.value)) {
      failures.push(`home deck: slide ${index + 1} did not update its spoken slide state`);
    }
    const nextPeek = expectedSlides[(index + 1) % expectedSlides.length];
    const laterPeek = expectedSlides[(index + 2) % expectedSlides.length];
    const previousPeek = expectedSlides[(index - 1 + expectedSlides.length) % expectedSlides.length];
    if (
      state.peeks.length !== 2 ||
      state.peeks.some((peek) => peek.display === 'none') ||
      state.peeks[0].index !== nextPeek.page ||
      state.peeks[0].label !== nextPeek.peek ||
      state.peeks[1].index !== laterPeek.page ||
      state.peeks[1].label !== laterPeek.peek ||
      !state.peeks[0].aria.includes(`打开第 ${Number(nextPeek.page)} 页`) ||
      !state.arrowTips[0]?.includes(previousPeek.peek) ||
      !state.arrowTips[1]?.includes(nextPeek.peek)
    ) {
      failures.push(`home deck: slide ${index + 1} did not expose the two next-page tabs`);
    }
    if (index < expectedSlides.length - 1) {
      await page.locator('.reading-arrow').last().click();
    }
  }

  // Next from the last page wraps to the first; keyboard arrows work while an
  // arrow button has focus; direct page numbers jump to a chosen slide.
  await page.locator('.reading-arrow').last().click();
  await waitDeckValue('32.7%');
  await page.keyboard.press('ArrowRight');
  await waitDeckValue('67%');
  if ((await deckState()).activePage !== '02') failures.push('home deck: keyboard ArrowRight did not advance');
  await page.keyboard.press('ArrowLeft');
  await waitDeckValue('32.7%');
  if ((await deckState()).activePage !== '01') failures.push('home deck: keyboard ArrowLeft did not return');
  await page.locator('.reading-page').nth(4).click();
  await waitDeckValue('¥2.59');
  if ((await deckState()).activePage !== '05') failures.push('home deck: page number did not jump to slide 05');

  // A touch swipe left advances to the next finding.
  await page.locator('.reading-cover').dispatchEvent('pointerdown', {
    pointerId: 7,
    pointerType: 'touch',
    clientX: 300,
    clientY: 420,
    bubbles: true,
  });
  await page.locator('.reading-cover').dispatchEvent('pointerup', {
    pointerId: 7,
    pointerType: 'touch',
    clientX: 236,
    clientY: 423,
    bubbles: true,
  });
  await waitDeckValue('32.7%');
  if ((await deckState()).activePage !== '01') failures.push('home deck: touch swipe did not advance to slide 01');

  // Arrow keys while the reading itself is focused replace the keyed slide
  // without dropping focus to <body>.
  await page.locator('.reading-value-wrap').focus();
  await page.keyboard.press('ArrowRight');
  await waitDeckValue('67%');
  const focusAfterSlide = await page.evaluate(
    () => document.activeElement?.classList.contains('reading-value-wrap') ?? false,
  );
  console.log('home deck focus after slide', JSON.stringify({ focusAfterSlide }));
  if (!focusAfterSlide) failures.push('home deck: keyboard navigation dropped focus from the reading');

  // Clicking the visible strip of the next sheet opens that page.
  const nextPeekBox = await page.locator('.reading-paper--next').boundingBox();
  if (nextPeekBox) {
    await page.mouse.click(
      nextPeekBox.x + nextPeekBox.width - 20,
      nextPeekBox.y + 64,
    );
  }
  await waitDeckValue('14.6%');
  if ((await deckState()).activePage !== '03') {
    failures.push('home deck: clicking the exposed next-page tab did not open page 03');
  }
  await context.close();

  // All five slides must also fit the narrow layout without sideways scroll.
  const mobileDeck = await newOfflinePage({ width: 390, height: 844 });
  await mobileDeck.page.goto(`${fileUrl}#/`, { waitUntil: 'load' });
  await mobileDeck.page.waitForTimeout(1900);
  for (let index = 0; index < expectedSlides.length; index += 1) {
    const expected = expectedSlides[index];
    await mobileDeck.page.waitForFunction(
      (value) => document.querySelector('.reading-value')?.textContent?.includes(value),
      expected.value,
      { timeout: 3500 },
    );
    const narrow = await mobileDeck.page.evaluate(() => ({
      overflow: document.documentElement.scrollWidth - window.innerWidth,
      activePage: document.querySelector('.reading-page.is-active')?.textContent?.trim() ?? '',
      arrowsVisible: Array.from(document.querySelectorAll('.reading-arrow')).filter(
        (node) => node.getClientRects().length > 0,
      ).length,
      chartVisible: Boolean(document.querySelector('.reading-figure svg')),
      nextButton: document.querySelector('.reading-mobile-next')?.textContent?.replace(/\s+/g, ' ').trim() ?? '',
      nextButtonVisible: document.querySelector('.reading-mobile-next')
        ? getComputedStyle(document.querySelector('.reading-mobile-next')).display !== 'none'
        : false,
      peeksVisible: Array.from(document.querySelectorAll('.reading-paper')).filter(
        (node) => node.getClientRects().length > 0,
      ).length,
    }));
    if (
      narrow.overflow > 1 ||
      narrow.activePage !== expected.page ||
      narrow.arrowsVisible !== 0 ||
      !narrow.nextButtonVisible ||
      !narrow.nextButton.includes('下一张') ||
      narrow.peeksVisible !== 0 ||
      !narrow.chartVisible
    ) {
      failures.push(`home deck mobile: slide ${index + 1} is not contained (${JSON.stringify(narrow)})`);
    }
    if (index < expectedSlides.length - 1) {
      await mobileDeck.page.locator('.reading-mobile-next').click();
      await mobileDeck.page.waitForTimeout(950);
    }
  }
  console.log('home deck mobile', JSON.stringify({ slides: expectedSlides.length }));
  await mobileDeck.context.close();

  const reducedDeck = await newOfflinePage({ width: 1440, height: 900 });
  await reducedDeck.page.emulateMedia({ reducedMotion: 'reduce' });
  await reducedDeck.page.goto(`${fileUrl}#/`, { waitUntil: 'load' });
  await reducedDeck.page.waitForTimeout(700);
  await reducedDeck.page.locator('.reading-arrow').last().click();
  await reducedDeck.page.waitForTimeout(120);
  const reducedDeckState = await reducedDeck.page.evaluate(() => ({
    value: document.querySelector('.reading-value')?.textContent?.replace(/\s+/g, ' ').trim() ?? '',
    slideAnimation: getComputedStyle(document.querySelector('.reading-slide')).animationName,
    chartBarAnimation: getComputedStyle(document.querySelector('.reading-chart__bar')).animationName,
  }));
  console.log('home deck reduced', JSON.stringify(reducedDeckState));
  if (
    !reducedDeckState.value.includes('67%') ||
    reducedDeckState.slideAnimation !== 'none' ||
    reducedDeckState.chartBarAnimation !== 'none'
  ) {
    failures.push('home deck: reduced-motion slide change is not immediately static');
  }
  await reducedDeck.context.close();
}

// 17. The workbench as a decision surface: compact help, a lead finding with
//     four lighter rows, re-readable KPI sparklines and a data-reading reticle.
{
  const { context, page } = await newOfflinePage({ width: 1440, height: 900 });
  await page.goto(`${fileUrl}#/workbench`, { waitUntil: 'load' });
  await page.waitForSelector('.wb-main');
  await page.waitForTimeout(1700);

  const initial = await page.evaluate(() => {
    const toggle = document.querySelector('.guide-note-toggle');
    const guideBody = document.querySelector('.guide-note-body');
    const first = document.querySelector('.insight');
    const second = document.querySelector('.insight-list .bit-list__item:nth-child(2) .insight');
    const rect = toggle?.getBoundingClientRect();
    return {
      guideExpanded: toggle?.getAttribute('aria-expanded') ?? null,
      guideHidden: guideBody?.hasAttribute('hidden') ?? null,
      guideToggleHeight: rect ? Math.round(rect.height) : 0,
      guideLinkVisible: Boolean(document.querySelector('.guide-note-link')?.getClientRects().length),
      lead: Boolean(first?.classList.contains('insight--lead')),
      leadTitleSize: first ? parseFloat(getComputedStyle(first.querySelector('.insight-title')).fontSize) : 0,
      secondTitleSize: second ? parseFloat(getComputedStyle(second.querySelector('.insight-title')).fontSize) : 0,
      leadFont: first ? getComputedStyle(first.querySelector('.insight-title')).fontFamily : '',
      leadBackground: first ? getComputedStyle(first).backgroundColor : '',
      secondBackground: second ? getComputedStyle(second).backgroundColor : '',
      insights: document.querySelectorAll('.insight').length,
      kpiNumbersContained: Array.from(document.querySelectorAll('.kpi-value')).every((node) => {
        return getComputedStyle(node).whiteSpace === 'nowrap' && node.scrollWidth <= node.clientWidth + 1;
      }),
      sparkPaths: document.querySelectorAll('.kpi .sparkline__line[pathLength="1"]').length,
      sparkAnimations: Array.from(document.querySelectorAll('.kpi .sparkline__line')).map(
        (node) => getComputedStyle(node).animationName,
      ),
    };
  });
  console.log('workbench stage initial', JSON.stringify(initial));
  if (initial.guideExpanded !== 'false' || initial.guideHidden !== true || initial.guideToggleHeight < 44 || !initial.guideLinkVisible) {
    failures.push('workbench stage: the guide note is not a compact, accessible collapsed help control');
  }
  if (
    !initial.lead ||
    initial.insights !== 5 ||
    initial.leadTitleSize < initial.secondTitleSize * 1.4 ||
    !initial.leadFont.includes('Noto Serif SC') ||
    initial.leadBackground === initial.secondBackground
  ) {
    failures.push('workbench stage: the first finding is not established as the single lead card');
  }
  if (!initial.kpiNumbersContained || initial.sparkPaths !== 4 || initial.sparkAnimations.some((name) => name !== 'kpi-spark-draw')) {
    failures.push('workbench stage: KPI figures wrap or the redrawable sparklines are missing');
  }

  await page.locator('.guide-note-toggle').click();
  await page.waitForTimeout(320);
  const guideOpen = await page.evaluate(() => {
    const toggle = document.querySelector('.guide-note-toggle');
    const body = document.querySelector('.guide-note-body');
    return {
      expanded: toggle?.getAttribute('aria-expanded'),
      hidden: body?.hasAttribute('hidden'),
      items: body?.querySelectorAll('.guide-note-list > li').length ?? 0,
      height: body ? Math.round(body.getBoundingClientRect().height) : 0,
    };
  });
  console.log('workbench guide open', JSON.stringify(guideOpen));
  if (guideOpen.expanded !== 'true' || guideOpen.hidden !== false || guideOpen.items < 1 || guideOpen.height < 80) {
    failures.push('workbench stage: the how-to help did not expand on demand');
  }
  await page.screenshot({ path: path.join(outDir, 'workbench-guide-open.png') });
  await page.locator('.guide-note-toggle').click();
  await page.waitForTimeout(80);
  if ((await page.locator('.guide-note-body').getAttribute('hidden')) === null) {
    failures.push('workbench stage: the how-to help did not collapse again');
  }

  await page.locator('.insight--driver .insight-figure').scrollIntoViewIfNeeded();
  await page.waitForTimeout(400);
  await page.locator('.insight--driver .insight-figure').hover();
  await page.waitForTimeout(140);
  const reticleLight = await page.evaluate(() => {
    const reticle = document.querySelector('.wb-reticle');
    return {
      visible: reticle?.getAttribute('data-visible'),
      tone: reticle?.getAttribute('data-tone'),
      label: reticle?.querySelector('.wb-reticle__label')?.textContent?.trim() ?? '',
    };
  });
  console.log('workbench reticle light', JSON.stringify(reticleLight));
  if (reticleLight.visible !== 'true' || reticleLight.tone !== 'light' || !reticleLight.label) {
    failures.push('workbench stage: the reading reticle did not follow the evidence figure');
  }
  await page.locator('.kpi').first().scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  await page.locator('.kpi').first().hover();
  await page.waitForTimeout(140);
  const reticleDark = await page.evaluate(() => {
    const reticle = document.querySelector('.wb-reticle');
    return {
      visible: reticle?.getAttribute('data-visible'),
      tone: reticle?.getAttribute('data-tone'),
      label: reticle?.querySelector('.wb-reticle__label')?.textContent?.trim() ?? '',
    };
  });
  console.log('workbench reticle dark', JSON.stringify(reticleDark));
  if (reticleDark.visible !== 'true' || reticleDark.tone !== 'dark' || !reticleDark.label.includes('曝光量')) {
    failures.push('workbench stage: the reading reticle did not switch to the KPI reading');
  }
  await page.mouse.move(20, 300);
  await page.waitForTimeout(100);
  if ((await page.locator('.wb-reticle').getAttribute('data-visible')) !== 'false') {
    failures.push('workbench stage: the reading reticle did not clear when leaving data');
  }
  await context.close();

  const reducedContext = await newOfflinePage({ width: 1440, height: 900 });
  await reducedContext.page.emulateMedia({ reducedMotion: 'reduce' });
  await reducedContext.page.goto(`${fileUrl}#/workbench`, { waitUntil: 'load' });
  await reducedContext.page.waitForSelector('.wb-main');
  await reducedContext.page.waitForTimeout(700);
  const reduced = await reducedContext.page.evaluate(() => ({
    guideExpanded: document.querySelector('.guide-note-toggle')?.getAttribute('aria-expanded'),
    sparkLineAnimation: getComputedStyle(document.querySelector('.kpi .sparkline__line')).animationName,
    sparkDotAnimation: getComputedStyle(document.querySelector('.kpi .sparkline__dot')).animationName,
    sparkOffset: getComputedStyle(document.querySelector('.kpi .sparkline__line')).strokeDashoffset,
    auditInnerTransition: getComputedStyle(document.querySelector('.insight-audit-inner')).transitionProperty,
    reticleDisplay: getComputedStyle(document.querySelector('.wb-reticle')).display,
  }));
  console.log('workbench stage reduced', JSON.stringify(reduced));
  if (
    reduced.guideExpanded !== 'false' ||
    reduced.sparkLineAnimation !== 'none' ||
    reduced.sparkDotAnimation !== 'none' ||
    reduced.sparkOffset !== '0px' ||
    reduced.auditInnerTransition !== 'none' ||
    reduced.reticleDisplay !== 'none'
  ) {
    failures.push('workbench stage: reduced motion still runs sparkline, audit or reticle effects');
  }
  await reducedContext.context.close();
}

// 18. The questions index is actionable: click a row to add/remove its finding
//     from the report, and add a hand-written question answered from the CSV.
{
  const { context, page } = await newOfflinePage({ width: 1440, height: 900 });
  await page.goto(`${fileUrl}#/workbench`, { waitUntil: 'load' });
  await page.waitForSelector('#wb-manual-question');
  await page.waitForTimeout(1800);

  const sideBefore = await page.evaluate(() => ({
    toggles: document.querySelectorAll('.skill-list .skill-toggle').length,
    pressed: Array.from(document.querySelectorAll('.skill-list .skill-toggle')).map(
      (node) => node.getAttribute('aria-pressed'),
    ),
    minHeight: Math.min(
      ...Array.from(document.querySelectorAll('.skill-toggle, .skill-manual-input, .skill-manual-add')).map(
        (node) => Math.round(node.getBoundingClientRect().height),
      ),
    ),
  }));
  console.log('manual question side before', JSON.stringify(sideBefore));
  if (
    sideBefore.toggles !== 5 ||
    sideBefore.pressed.some((value) => value !== 'true') ||
    sideBefore.minHeight < 44
  ) {
    failures.push('manual question: the question index is not a five-row, 44px touch-target list');
  }

  // Clicking the question text itself toggles that finding in the report.
  await page.locator('.skill-list .skill-toggle').first().click();
  await page.waitForTimeout(180);
  const trendOff = await page.evaluate(() => ({
    pressed: document.querySelector('.skill-list .skill-toggle')?.getAttribute('aria-pressed'),
    count: document.querySelector('.wb-report-count')?.textContent?.trim(),
  }));
  await page.locator('.skill-list .skill-toggle').first().click();
  await page.waitForTimeout(180);
  const trendOn = await page.evaluate(() => ({
    pressed: document.querySelector('.skill-list .skill-toggle')?.getAttribute('aria-pressed'),
    count: document.querySelector('.wb-report-count')?.textContent?.trim(),
  }));
  if (trendOff.pressed !== 'false' || trendOff.count !== '4' || trendOn.pressed !== 'true' || trendOn.count !== '5') {
    failures.push(`manual question: clicking the question text did not toggle the report (${JSON.stringify({ trendOff, trendOn })})`);
  }

  await page.locator('#wb-manual-question').fill('今天天气怎么样？');
  await page.locator('.skill-manual-add').click();
  await page.waitForTimeout(150);
  const unsupported = await page.evaluate(() => ({
    error: document.querySelector('.skill-manual-error')?.textContent?.replace(/\s+/g, ' ').trim() ?? '',
    manuals: document.querySelectorAll('.insight--manual').length,
  }));
  if (!unsupported.error.includes('可以这样问') || unsupported.manuals !== 0) {
    failures.push('manual question: an unsupported question was not rejected with examples');
  }

  await page.locator('#wb-manual-question').fill('哪个渠道的引流咨询最多？');
  await page.locator('.skill-manual-add').click();
  await page.waitForSelector('.insight--manual');
  await page.waitForTimeout(500);
  const manualAfter = await page.evaluate(() => {
    const manual = document.querySelector('.insight--manual');
    const customToggle = document.querySelector('.skill-item--manual .skill-toggle');
    return {
      manualCount: document.querySelectorAll('.insight--manual').length,
      sideRows: document.querySelectorAll('.skill-list .skill-toggle').length,
      sideText: document.querySelector('.skill-item--manual .skill-label')?.textContent?.trim() ?? '',
      pressed: customToggle?.getAttribute('aria-pressed') ?? null,
      reportCount: document.querySelector('.wb-report-count')?.textContent?.trim() ?? '',
      title: manual?.querySelector('.insight-title')?.textContent?.trim() ?? '',
      summary: manual?.querySelector('.insight-summary')?.textContent?.replace(/\s+/g, ' ').trim() ?? '',
      question: manual?.querySelector('.insight-question')?.textContent?.replace(/\s+/g, ' ').trim() ?? '',
      chart: manual?.querySelector('.chart') ? true : false,
      audit: manual?.querySelector('.audit-button') ? true : false,
      inputValue: document.querySelector('#wb-manual-question')?.value ?? null,
      heading: document.querySelector('.wb-lead h1')?.textContent?.trim() ?? '',
    };
  });
  console.log('manual question added', JSON.stringify(manualAfter));
  if (
    manualAfter.manualCount !== 1 ||
    manualAfter.sideRows !== 6 ||
    manualAfter.sideText !== '哪个渠道的引流咨询最多？' ||
    manualAfter.pressed !== 'true' ||
    manualAfter.reportCount !== '6' ||
    !manualAfter.title.includes('引流咨询最多') ||
    !manualAfter.title.includes('9,284') ||
    !manualAfter.summary.includes('9,284') ||
    !manualAfter.question.includes('手动添加的问题') ||
    manualAfter.chart ||
    manualAfter.audit ||
    manualAfter.inputValue !== '' ||
    !manualAfter.heading.includes('6 件事')
  ) {
    failures.push('manual question: the hand-written question did not generate and adopt a local finding');
  }
  await page.screenshot({ path: path.join(outDir, 'workbench-manual-question-qa.png') });

  // The hand-written row is clickable too: remove and re-add it via its text.
  await page.locator('.skill-item--manual .skill-toggle').click();
  await page.waitForTimeout(180);
  const manualOff = await page.evaluate(() => ({
    pressed: document.querySelector('.skill-item--manual .skill-toggle')?.getAttribute('aria-pressed'),
    count: document.querySelector('.wb-report-count')?.textContent?.trim(),
    stillThere: document.querySelectorAll('.insight--manual').length,
  }));
  await page.locator('.skill-item--manual .skill-toggle').click();
  await page.waitForTimeout(180);
  const manualOn = await page.evaluate(() => ({
    pressed: document.querySelector('.skill-item--manual .skill-toggle')?.getAttribute('aria-pressed'),
    count: document.querySelector('.wb-report-count')?.textContent?.trim(),
  }));
  if (manualOff.pressed !== 'false' || manualOff.count !== '5' || manualOff.stillThere !== 1 || manualOn.pressed !== 'true' || manualOn.count !== '6') {
    failures.push('manual question: its sidebar row did not toggle the report membership');
  }

  await page.evaluate(() => {
    window.location.hash = '#/report';
  });
  await page.waitForSelector('.paper-finding');
  await page.waitForTimeout(400);
  const reportWithManual = await page.evaluate(() => {
    const findings = Array.from(document.querySelectorAll('.paper-finding'));
    const manual = findings.find((node) => node.querySelector('.paper-finding-question'));
    return {
      findings: findings.length,
      hasQuestion: Boolean(manual),
      question: manual?.querySelector('.paper-finding-question')?.textContent?.replace(/\s+/g, ' ').trim() ?? '',
      title: manual?.querySelector('h2')?.textContent?.trim() ?? '',
      manualChart: manual ? Boolean(manual.querySelector('.paper-figure')) : true,
      status: document.querySelector('.report-toolbar-status')?.textContent?.replace(/\s+/g, ' ').trim() ?? '',
    };
  });
  console.log('manual question report', JSON.stringify(reportWithManual));
  if (
    reportWithManual.findings !== 6 ||
    !reportWithManual.hasQuestion ||
    !reportWithManual.question.includes('哪个渠道的引流咨询最多？') ||
    !reportWithManual.title?.includes('引流咨询最多') ||
    reportWithManual.manualChart ||
    !reportWithManual.status.includes('6/6')
  ) {
    failures.push('manual question: the adopted manual finding did not reach the report');
  }

  await page.evaluate(() => {
    window.location.hash = '#/workbench';
  });
  await page.waitForSelector('.insight--manual');
  await page.locator('.skill-item--manual .skill-remove').click();
  await page.waitForTimeout(250);
  const removed = await page.evaluate(() => ({
    manualCount: document.querySelectorAll('.insight--manual').length,
    sideRows: document.querySelectorAll('.skill-list .skill-toggle').length,
    count: document.querySelector('.wb-report-count')?.textContent?.trim(),
  }));
  if (removed.manualCount !== 0 || removed.sideRows !== 5 || removed.count !== '5') {
    failures.push('manual question: deleting the question did not remove its finding and report entry');
  }
  await context.close();
}

// 19. The report page as a readable deliverable: compact help, one clear lead
//     finding, lighter briefs and a flush data band on the paper.
{
  const { context, page } = await newOfflinePage({ width: 1440, height: 900 });
  await page.goto(`${fileUrl}#/report`, { waitUntil: 'load' });
  await page.waitForSelector('.paper-title');
  await page.waitForTimeout(1700);

  const initial = await page.evaluate(() => {
    const toggle = document.querySelector('.report-guide-note .guide-note-toggle');
    const guide = document.querySelector('.report-guide-note');
    const toolbar = document.querySelector('.report-toolbar');
    const paper = document.querySelector('.report-paper');
    const lead = document.querySelector('.paper-finding');
    const brief = document.querySelector('.paper-finding:not(.paper-finding--lead)');
    const band = document.querySelector('.paper-facts');
    const rect = toggle?.getBoundingClientRect();
    const guideBox = guide?.getBoundingClientRect();
    const toolbarBox = toolbar?.getBoundingClientRect();
    return {
      guideExpanded: toggle?.getAttribute('aria-expanded') ?? null,
      guideHidden: document.querySelector('.report-guide-note .guide-note-body')?.hasAttribute('hidden') ?? null,
      guideToggleHeight: rect ? Math.round(rect.height) : 0,
      guideCentered: Boolean(guideBox && toolbarBox && Math.abs(guideBox.left - toolbarBox.left) < 2 && Math.abs(guideBox.width - toolbarBox.width) < 2),
      paperWidth: paper ? Math.round(paper.getBoundingClientRect().width) : 0,
      lead: Boolean(lead?.classList.contains('paper-finding--lead')),
      leadData: lead?.getAttribute('data-lead') ?? null,
      leadTitleSize: lead ? parseFloat(getComputedStyle(lead.querySelector('h2')).fontSize) : 0,
      briefTitleSize: brief ? parseFloat(getComputedStyle(brief.querySelector('h2')).fontSize) : 0,
      leadFont: lead ? getComputedStyle(lead.querySelector('h2')).fontFamily : '',
      reportTitleFont: getComputedStyle(document.querySelector('.paper-title')).fontFamily,
      bandRadius: band ? getComputedStyle(band).borderRadius : '',
      bandClass: band?.className ?? '',
      bandBackground: band ? getComputedStyle(band).backgroundColor : '',
      briefsHead: document.querySelector('.paper-briefs-head h2')?.textContent?.trim() ?? '',
      inlineCaveats: document.querySelectorAll('.paper-finding .paper-caveat').length,
      limitsCaveats: document.querySelectorAll('.paper-limits .paper-caveat').length,
      leadEvidence: document.querySelectorAll('.paper-finding--lead .paper-evidence > div').length,
      briefEvidenceInline: document.querySelectorAll('.paper-finding:not(.paper-finding--lead) .paper-evidence').length,
      appendixItems: document.querySelectorAll('.paper-evidence-appendix .paper-appendix-item').length,
      appendixEvidence: document.querySelectorAll('.paper-evidence-appendix .paper-evidence > div').length,
      nextItems: document.querySelectorAll('.paper-next li').length,
      nextTypeSize: parseFloat(getComputedStyle(document.querySelector('.next-type')).fontSize),
      nextActionSize: parseFloat(getComputedStyle(document.querySelector('.next-action')).fontSize),
      nextHeading: document.querySelector('#paper-next-title')?.textContent?.trim() ?? '',
      limitsHeading: document.querySelector('#paper-limits-title')?.textContent?.trim() ?? '',
      nextBeforeLimits: Boolean(
        document.querySelector('.paper-next') &&
        document.querySelector('.paper-limits') &&
        (document.querySelector('.paper-next').compareDocumentPosition(document.querySelector('.paper-limits')) &
          Node.DOCUMENT_POSITION_FOLLOWING),
      ),
    };
  });
  console.log('report stage initial', JSON.stringify(initial));
  if (initial.guideExpanded !== 'false' || initial.guideHidden !== true || initial.guideToggleHeight < 44) {
    failures.push('report stage: the report help is not collapsed to a compact accessible control');
  }
  if (!initial.guideCentered || initial.paperWidth !== 800) {
    failures.push('report stage: controls and paper do not share the centered reading column');
  }
  if (
    !initial.lead ||
    initial.leadData !== 'true' ||
    !initial.leadFont.includes('Noto Serif SC') ||
    !initial.reportTitleFont.includes('Noto Serif SC') ||
    initial.leadTitleSize < initial.briefTitleSize * 1.7 ||
    initial.bandRadius !== '0px'
  ) {
    failures.push('report stage: the lead finding and flush data band are not established');
  }
  if (
    !initial.briefsHead.includes('其他信号') ||
    initial.inlineCaveats !== 0 ||
    initial.limitsCaveats !== 5 ||
    initial.nextItems !== 5 ||
    initial.nextTypeSize !== initial.nextActionSize ||
    !initial.nextHeading.includes('先核对') ||
    !initial.limitsHeading.includes('不能证明') ||
    !initial.nextBeforeLimits
  ) {
    failures.push(`report stage: the report still reads as repeated templates rather than lead, signals, actions and limits (${JSON.stringify({ briefsHead: initial.briefsHead, inlineCaveats: initial.inlineCaveats, typeSize: initial.nextTypeSize, actionSize: initial.nextActionSize })})`);
  }
  if (
    initial.bandClass.includes('anchor-dark') ||
    initial.bandBackground !== 'rgba(0, 0, 0, 0)' ||
    initial.leadEvidence < 1 ||
    initial.briefEvidenceInline !== 0 ||
    initial.appendixItems !== 4 ||
    initial.appendixEvidence < 1
  ) {
    failures.push(`report stage: the paper readout strip or the evidence appendix is not in its intended form (${JSON.stringify({ bandClass: initial.bandClass, bandBackground: initial.bandBackground, leadEvidence: initial.leadEvidence, briefEvidenceInline: initial.briefEvidenceInline, appendixItems: initial.appendixItems, appendixEvidence: initial.appendixEvidence })})`);
  }

  await page.locator('.report-guide-note .guide-note-toggle').click();
  await page.waitForTimeout(320);
  const guideOpen = await page.evaluate(() => {
    const body = document.querySelector('.report-guide-note .guide-note-body');
    return {
      expanded: document.querySelector('.report-guide-note .guide-note-toggle')?.getAttribute('aria-expanded'),
      hidden: body?.hasAttribute('hidden'),
      items: body?.querySelectorAll('.guide-note-list > li').length ?? 0,
      height: body ? Math.round(body.getBoundingClientRect().height) : 0,
    };
  });
  console.log('report guide open', JSON.stringify(guideOpen));
  if (guideOpen.expanded !== 'true' || guideOpen.hidden !== false || guideOpen.items < 1 || guideOpen.height < 80) {
    failures.push('report stage: the report help did not expand on demand');
  }
  await page.screenshot({ path: path.join(outDir, 'report-guide-open-qa.png') });
  await page.locator('.report-guide-note .guide-note-toggle').click();
  await page.waitForTimeout(80);

  // Editing stays exactly where it was — the hero treatment is typography only.
  await page.getByRole('button', { name: '编辑', exact: true }).click();
  await page.waitForTimeout(120);
  const editing = await page.evaluate(() => ({
    input: Boolean(document.querySelector('.paper-title-input')),
    title: Boolean(document.querySelector('.paper-title')),
  }));
  await page.getByRole('button', { name: '完成', exact: true }).click();
  await page.waitForTimeout(120);
  const editDone = await page.evaluate(() => ({
    input: Boolean(document.querySelector('.paper-title-input')),
    title: Boolean(document.querySelector('.paper-title')),
  }));
  if (!editing.input || editing.title || editDone.input || !editDone.title) {
    failures.push(`report stage: edit mode no longer swaps the title and summary cleanly (${JSON.stringify({ editing, editDone })})`);
  }
  await context.close();

  const mobileReport = await newOfflinePage({ width: 390, height: 844 });
  await mobileReport.page.goto(`${fileUrl}#/report`, { waitUntil: 'load' });
  await mobileReport.page.waitForSelector('.paper-title');
  await mobileReport.page.waitForTimeout(900);
  const narrow = await mobileReport.page.evaluate(() => {
    const title = document.querySelector('.paper-title');
    const toggle = document.querySelector('.report-guide-note .guide-note-toggle');
    return {
      titleWidth: title ? Math.round(title.getBoundingClientRect().width) : 0,
      titleScroll: title?.scrollWidth ?? 0,
      titleHeight: title ? Math.round(title.getBoundingClientRect().height) : 0,
      overflow: document.documentElement.scrollWidth - window.innerWidth,
      guideExpanded: toggle?.getAttribute('aria-expanded'),
      docGuide: document.querySelector('.report-guide-note')?.getBoundingClientRect().width ?? 0,
    };
  });
  console.log('report mobile', JSON.stringify(narrow));
  if (
    narrow.titleScroll > narrow.titleWidth + 1 ||
    narrow.titleHeight < 60 ||
    narrow.overflow > 1 ||
    narrow.guideExpanded !== 'false'
  ) {
    failures.push(`report stage: the mobile report title or help control is clipped (${JSON.stringify(narrow)})`);
  }
  await mobileReport.page.screenshot({ path: path.join(outDir, 'report-mobile-qa.png') });
  await mobileReport.context.close();
}

// 20. Workbench completion: empty states, the renamed assistant entry, the
// narrow context panel and the bottom report sheet keep every prior desktop
// capability reachable on tablet and mobile.
{
  const { context, page } = await newOfflinePage({ width: 1440, height: 900 });
  await page.goto(`${fileUrl}#/workbench`, { waitUntil: 'load' });
  await page.waitForSelector('.wb-main');
  await page.waitForTimeout(700);
  const desktop = await page.evaluate(() => ({
    assistantLabel: document.querySelector('[data-agent-open] .agent-open-label')?.textContent ?? '',
    contextVisible: getComputedStyle(document.querySelector('[data-wb-context-toggle]')).display !== 'none',
    dockVisible: getComputedStyle(document.querySelector('[data-wb-mobile-report]')).display !== 'none',
    side: getComputedStyle(document.querySelector('.wb-side')).display,
    rail: getComputedStyle(document.querySelector('.wb-rail')).display,
  }));
  console.log('workbench completion desktop', JSON.stringify(desktop));
  if (desktop.assistantLabel !== '问助手') failures.push('workbench completion: assistant entry still says 问一句');
  if (desktop.contextVisible || desktop.dockVisible) failures.push('workbench completion: mobile-only controls are visible on desktop');
  if (desktop.side === 'none' || desktop.rail === 'none') failures.push('workbench completion: desktop side or rail is hidden');

  await page.locator('.guide-note-toggle').click();
  await page.waitForTimeout(150);
  const guide = await page.evaluate(() => ({
    items: document.querySelectorAll('.guide-note-body .guide-note-list > li').length,
    text: document.querySelector('.guide-note-body')?.textContent ?? '',
  }));
  if (guide.items !== 5) failures.push(`workbench completion: expected 5 workbench guide steps, got ${guide.items}`);
  if (!guide.text.includes('问助手') || !guide.text.includes('数据与计划')) {
    failures.push('workbench completion: the guide does not explain the assistant or the mobile data panel');
  }

  const adoptCount = await page.locator('.adopt-button').count();
  for (let i = 0; i < adoptCount; i += 1) await page.locator('.adopt-button').nth(i).click();
  await page.waitForTimeout(220);
  const noAdopted = await page.evaluate(() => ({
    pressed: document.querySelectorAll('.adopt-button[aria-pressed="true"]').length,
    count: document.querySelector('.wb-report-count')?.textContent?.trim() ?? '',
    previewEmpty: Boolean(document.querySelector('[data-wb-report-empty]')),
    previewHref: document.querySelector('.report-peek')?.getAttribute('href') ?? null,
    hint: document.querySelector('[data-wb-selection-empty]')?.textContent?.trim() ?? '',
    hintVisible: Boolean(document.querySelector('[data-wb-selection-empty]')?.getClientRects().length),
  }));
  console.log('workbench completion no-adopted', JSON.stringify(noAdopted));
  if (noAdopted.pressed !== 0 || noAdopted.count !== '0') failures.push('workbench completion: removing every finding did not reach zero adopted');
  if (!noAdopted.previewEmpty || noAdopted.previewHref !== null) failures.push('workbench completion: the zero-adoption rail still links to a fake draft');
  if (!noAdopted.hintVisible || !noAdopted.hint.includes('还没有写入发现')) failures.push('workbench completion: no inline guidance for an empty report');
  await page.screenshot({ path: path.join(outDir, 'workbench-no-adopted.png') });
  await page.locator('.adopt-button').first().click();
  await page.waitForTimeout(200);
  const readopted = await page.evaluate(() => ({
    count: document.querySelector('.wb-report-count')?.textContent?.trim() ?? '',
    empty: Boolean(document.querySelector('[data-wb-report-empty]')),
    href: document.querySelector('.report-peek')?.getAttribute('href') ?? null,
  }));
  if (readopted.count !== '1' || readopted.empty || readopted.href !== '#/report') {
    failures.push('workbench completion: the report preview did not recover after re-adding a finding');
  }
  await context.close();
}

{
  const { context, page } = await newOfflinePage({ width: 1024, height: 900 });
  await page.goto(`${fileUrl}#/workbench`, { waitUntil: 'load' });
  await page.waitForSelector('.wb-main');
  await page.waitForTimeout(650);
  const tablet = await page.evaluate(() => ({
    side: getComputedStyle(document.querySelector('.wb-side')).display,
    rail: getComputedStyle(document.querySelector('.wb-rail')).display,
    dock: getComputedStyle(document.querySelector('[data-wb-mobile-report]')).display,
    context: getComputedStyle(document.querySelector('[data-wb-context-toggle]')).display,
  }));
  console.log('workbench completion tablet', JSON.stringify(tablet));
  if (tablet.side === 'none') failures.push('workbench completion: the data side is hidden on tablet');
  if (tablet.rail !== 'none') failures.push('workbench completion: the desktop rail requires too little width');
  if (tablet.dock === 'none' || tablet.context !== 'none') {
    failures.push('workbench completion: tablet mobile report dock or context toggle visibility is wrong');
  }
  await page.locator('[data-wb-report-toggle]').click();
  await page.waitForTimeout(220);
  const tabletSheet = await page.evaluate(() => {
    const rail = document.querySelector('#wb-report-rail');
    const rect = rail?.getBoundingClientRect();
    return {
      display: rail ? getComputedStyle(rail).display : null,
      position: rail ? getComputedStyle(rail).position : null,
      role: rail?.getAttribute('role') ?? null,
      expanded: document.querySelector('[data-wb-report-toggle]')?.getAttribute('aria-expanded') ?? null,
      focusClose: document.activeElement?.hasAttribute('data-wb-report-close') ?? false,
      insideViewport: Boolean(rect && rect.left >= -1 && rect.right <= window.innerWidth + 1 && rect.bottom <= window.innerHeight + 1),
      methodVisible: Boolean(rail?.querySelector('.formula-list')?.getClientRects().length),
      overflowX: document.documentElement.scrollWidth - window.innerWidth,
      bodyOverflow: getComputedStyle(document.body).overflow,
    };
  });
  console.log('workbench completion tablet sheet', JSON.stringify(tabletSheet));
  if (
    tabletSheet.display !== 'flex' ||
    tabletSheet.position !== 'fixed' ||
    tabletSheet.role !== 'dialog' ||
    tabletSheet.expanded !== 'true' ||
    !tabletSheet.focusClose ||
    !tabletSheet.insideViewport ||
    !tabletSheet.methodVisible ||
    tabletSheet.overflowX > 1 ||
    tabletSheet.bodyOverflow !== 'hidden'
  ) {
    failures.push('workbench completion: tablet report preview/method sheet is not fully usable');
  }
  await page.screenshot({ path: path.join(outDir, 'workbench-tablet-report-sheet.png') });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  const tabletClosed = await page.evaluate(() => ({
    hidden: getComputedStyle(document.querySelector('.wb-rail')).display === 'none',
    expanded: document.querySelector('[data-wb-report-toggle]')?.getAttribute('aria-expanded') ?? null,
    focusToggle: document.activeElement?.hasAttribute('data-wb-report-toggle') ?? false,
    bodyOverflow: getComputedStyle(document.body).overflow,
  }));
  if (!tabletClosed.hidden || tabletClosed.expanded !== 'false' || !tabletClosed.focusToggle || tabletClosed.bodyOverflow === 'hidden') {
    failures.push('workbench completion: Escape did not close the tablet sheet and restore focus/scroll');
  }
  await context.close();
}

{
  const { context, page } = await newOfflinePage({ width: 390, height: 844 });
  await page.goto(`${fileUrl}#/workbench`, { waitUntil: 'load' });
  await page.waitForSelector('.wb-main');
  await page.waitForTimeout(700);
  const mobile = await page.evaluate(() => ({
    toggleVisible: getComputedStyle(document.querySelector('[data-wb-context-toggle]')).display === 'grid',
    sideHidden: getComputedStyle(document.querySelector('.wb-side')).display === 'none',
    dockVisible: getComputedStyle(document.querySelector('[data-wb-mobile-report]')).display !== 'none',
    overflowX: document.documentElement.scrollWidth - window.innerWidth,
  }));
  console.log('workbench completion mobile', JSON.stringify(mobile));
  if (!mobile.toggleVisible || !mobile.sideHidden || !mobile.dockVisible || mobile.overflowX > 1) {
    failures.push('workbench completion: mobile context toggle or report dock is not in place');
  }
  await page.locator('[data-wb-context-toggle]').click();
  await page.waitForTimeout(180);
  const contextOpen = await page.evaluate(() => {
    const side = document.querySelector('.wb-side');
    const input = document.querySelector('#wb-manual-question');
    const r = input?.getBoundingClientRect();
    return {
      expanded: document.querySelector('[data-wb-context-toggle]')?.getAttribute('aria-expanded') ?? null,
      side: side ? getComputedStyle(side).display : null,
      inputVisible: Boolean(r && r.width > 0 && r.height >= 44),
      inputWidth: r?.width ?? 0,
      overflowX: document.documentElement.scrollWidth - window.innerWidth,
    };
  });
  console.log('workbench completion mobile context', JSON.stringify(contextOpen));
  if (contextOpen.expanded !== 'true' || contextOpen.side !== 'flex' || !contextOpen.inputVisible || contextOpen.overflowX > 1) {
    failures.push('workbench completion: the mobile Data & plan panel does not expose the manual question input');
  }
  await page.locator('#wb-manual-question').fill('哪个渠道的引流咨询最多？');
  await page.locator('.skill-manual-add').click();
  await page.waitForTimeout(220);
  const manual = await page.evaluate(() => ({
    manual: document.querySelectorAll('.skill-item--manual').length,
    count: document.querySelector('.wb-report-count')?.textContent?.trim() ?? '',
    total: document.querySelectorAll('.insight').length,
  }));
  console.log('workbench completion mobile manual', JSON.stringify(manual));
  if (manual.manual !== 1 || manual.count !== '6' || manual.total !== 6) {
    failures.push('workbench completion: the mobile manual question path did not add and adopt a finding');
  }
  await page.waitForFunction(() => !document.querySelector('.wb-undo'), null, { timeout: 9000 });
  await page.screenshot({ path: path.join(outDir, 'workbench-mobile-context.png') });
  await page.locator('[data-wb-context-toggle]').click();
  await page.waitForTimeout(150);
  if (await page.locator('.wb-side').isVisible()) failures.push('workbench completion: the mobile context panel did not collapse');
  await page.locator('[data-wb-report-toggle]').click();
  await page.waitForTimeout(220);
  const mobileSheet = await page.evaluate(() => {
    const rail = document.querySelector('#wb-report-rail');
    const rect = rail?.getBoundingClientRect();
    const undo = document.querySelector('.wb-undo');
    return {
      display: rail ? getComputedStyle(rail).display : null,
      position: rail ? getComputedStyle(rail).position : null,
      role: rail?.getAttribute('role') ?? null,
      focusClose: document.activeElement?.hasAttribute('data-wb-report-close') ?? false,
      insideViewport: Boolean(rect && rect.left >= -1 && rect.right <= window.innerWidth + 1 && rect.bottom <= window.innerHeight + 1),
      reportPreviewVisible: Boolean(rail?.querySelector('.report-peek')?.getClientRects().length),
      undoHidden: !undo || getComputedStyle(undo).display === 'none',
      overflowX: document.documentElement.scrollWidth - window.innerWidth,
      bodyOverflow: getComputedStyle(document.body).overflow,
    };
  });
  console.log('workbench completion mobile sheet', JSON.stringify(mobileSheet));
  if (
    mobileSheet.display !== 'flex' ||
    mobileSheet.position !== 'fixed' ||
    mobileSheet.role !== 'dialog' ||
    !mobileSheet.focusClose ||
    !mobileSheet.insideViewport ||
    !mobileSheet.reportPreviewVisible ||
    !mobileSheet.undoHidden ||
    mobileSheet.overflowX > 1 ||
    mobileSheet.bodyOverflow !== 'hidden'
  ) {
    failures.push('workbench completion: the mobile report sheet overlaps or is not fully usable');
  }
  await page.screenshot({ path: path.join(outDir, 'workbench-mobile-report-sheet.png') });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  const mobileClosed = await page.evaluate(() => ({
    hidden: getComputedStyle(document.querySelector('.wb-rail')).display === 'none',
    expanded: document.querySelector('[data-wb-report-toggle]')?.getAttribute('aria-expanded') ?? null,
    focusToggle: document.activeElement?.hasAttribute('data-wb-report-toggle') ?? false,
    bodyOverflow: getComputedStyle(document.body).overflow,
  }));
  if (!mobileClosed.hidden || mobileClosed.expanded !== 'false' || !mobileClosed.focusToggle || mobileClosed.bodyOverflow === 'hidden') {
    failures.push('workbench completion: Escape did not close the mobile sheet and restore focus/scroll');
  }
  await context.close();
}

// 21. AI quality lab: golden rule baseline, red-team checks, local feedback,
// and an AI feature PRD that survives edits, export and optional model review.
{
  const { context, page } = await newOfflinePage({ width: 1440, height: 1000 });
  await page.goto(`${fileUrl}#/eval`, { waitUntil: 'load' });
  await page.waitForSelector('[data-eval-page]');
  await page.waitForTimeout(300);
  const initialLab = await page.evaluate(() => ({
    title: document.querySelector('.lab-hero h1')?.textContent ?? '',
    empty: Boolean(document.querySelector('[data-eval-empty]')),
    modelDisabled: document.querySelector('[data-eval-run="model"]')?.disabled ?? false,
    ruleDisabled: document.querySelector('[data-eval-run="rule"]')?.disabled ?? true,
    links: Array.from(document.querySelectorAll('[data-workspace-tab]')).map((node) => node.getAttribute('href')),
    workspaceActive: document.querySelector('[data-workspace-bar]')?.getAttribute('data-workspace-active') ?? null,
    overflow: document.documentElement.scrollWidth - window.innerWidth,
  }));
  console.log('ai lab initial', JSON.stringify(initialLab));
  if (!initialLab.title.includes('不靠感觉') || !initialLab.empty ||
      !initialLab.modelDisabled || initialLab.ruleDisabled || initialLab.overflow > 1 ||
      !initialLab.links.includes('#/workbench') || !initialLab.links.includes('#/prd') ||
      initialLab.links.length !== 4 || initialLab.workspaceActive !== 'eval') {
    failures.push('ai lab: initial state, keys or navigation is wrong');
  }
  await page.locator('[data-eval-run="rule"]').click();
  await page.waitForSelector('[data-eval-results]', { timeout: 30000 });
  await page.waitForTimeout(200);
  const ruleRun = await page.evaluate(() => ({
    cases: Array.from(document.querySelectorAll('[data-eval-case-id]')).map((node) => ({
      id: node.getAttribute('data-eval-case-id'),
      status: node.getAttribute('data-eval-status'),
    })),
    stats: Array.from(document.querySelectorAll('.lab-stat-value')).map((node) => node.textContent),
    history: document.querySelectorAll('[data-eval-run-id]').length,
    overflow: document.documentElement.scrollWidth - window.innerWidth,
  }));
  console.log('ai lab rule baseline', JSON.stringify(ruleRun));
  if (ruleRun.cases.length !== 8 || ruleRun.cases.some((item) => item.status !== 'pass')) {
    failures.push('ai lab: the golden rule baseline should pass all 8 cases');
  }
  if (ruleRun.stats[0] !== '8/8' || ruleRun.history !== 1 || ruleRun.overflow > 1) {
    failures.push('ai lab: baseline summary, history or layout is not correct');
  }
  await page.locator('[data-redteam-run]').click();
  await page.waitForSelector('[data-redteam-id]', { timeout: 10000 });
  await page.waitForTimeout(150);
  const redteam = await page.evaluate(() =>
    Array.from(document.querySelectorAll('[data-redteam-id]')).map((node) => node.getAttribute('data-redteam-status')),
  );
  console.log('ai lab red-team', JSON.stringify(redteam));
  if (redteam.length !== 3 || redteam.some((status) => status !== 'pass')) {
    failures.push('ai lab: one of the red-team guardrails did not pass');
  }
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(100);
  await page.screenshot({ path: path.join(outDir, 'ai-eval-rule-baseline.png') });

  // Capture local user feedback from real assistant actions and show it on the lab page.
  await page.goto(`${fileUrl}#/workbench`, { waitUntil: 'load' });
  await page.waitForSelector('.wb-main');
  await page.waitForTimeout(600);
  await page.locator('[data-agent-open]').click();
  await page.waitForSelector('.agent-drawer');
  await page.locator('[data-agent-tab="suggest"]').click();
  await page.waitForSelector('[data-agent-task="suggest"]', { timeout: 5000 });
  await page.waitForTimeout(150);
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async (text) => { window.__labCopiedText = String(text); } },
    });
  });
  await page.locator('[data-agent-rate="useful"]').click();
  await page.locator('[data-agent-copy]').click();
  await page.waitForTimeout(100);
  await page.locator('[data-agent-followup]').first().click();
  await page.waitForSelector('.agent-answer-text', { timeout: 5000 });
  await page.waitForTimeout(150);
  const feedbackStored = await page.evaluate(() => JSON.parse(localStorage.getItem('corollary:agent-feedback') ?? '[]').map((event) => event.kind));
  console.log('ai lab feedback actions', JSON.stringify(feedbackStored));
  if (!['followup', 'copy', 'rating'].every((kind) => feedbackStored.includes(kind))) {
    failures.push('ai lab: real assistant actions did not record local feedback');
  }
  await page.keyboard.press('Escape');
  await page.goto(`${fileUrl}#/eval`, { waitUntil: 'load' });
  await page.waitForSelector('[data-eval-page]');
  await page.waitForTimeout(200);
  const feedbackLab = await page.evaluate(() => ({
    summary: document.querySelector('.lab-feedback-summary')?.textContent?.replace(/\s+/g, ' ') ?? '',
    rows: document.querySelectorAll('.lab-feedback-list li').length,
  }));
  console.log('ai lab feedback summary', JSON.stringify(feedbackLab));
  if (!feedbackLab.summary.includes('有用 1') || !feedbackLab.summary.includes('复制 1') || feedbackLab.rows < 3) {
    failures.push('ai lab: feedback summary does not reflect the assistant actions');
  }
  await context.close();
}

{
  const { context, page } = await newOfflinePage({ width: 1440, height: 1000 });
  await page.goto(`${fileUrl}#/prd`, { waitUntil: 'load' });
  await page.waitForSelector('[data-prd-page]');
  await page.waitForTimeout(350);
  const prdInitial = await page.evaluate(() => ({
    checked: document.querySelectorAll('.prd-evidence-option input:checked').length,
    draft: Boolean(document.querySelector('[data-prd-draft]')),
    overflow: document.documentElement.scrollWidth - window.innerWidth,
    links: Array.from(document.querySelectorAll('[data-workspace-tab]')).map((node) => node.getAttribute('href')),
    workspaceActive: document.querySelector('[data-workspace-bar]')?.getAttribute('data-workspace-active') ?? null,
  }));
  console.log('ai prd initial', JSON.stringify(prdInitial));
  if (prdInitial.checked !== 5 || prdInitial.draft || prdInitial.overflow > 1 ||
      !prdInitial.links.includes('#/workbench') || !prdInitial.links.includes('#/eval') ||
      prdInitial.links.length !== 4 || prdInitial.workspaceActive !== 'prd') {
    failures.push('ai prd: initial evidence, empty draft or navigation is wrong');
  }
  await page.locator('[data-prd-input="productName"]').fill('内容周报助手');
  await page.locator('[data-prd-input="targetUser"]').fill('每周要写内容复盘的增长运营');
  await page.locator('[data-prd-input="problem"]').fill('看完报表后仍需手工拼接证据和结论，耗时且容易遗漏边界。');
  await page.locator('[data-prd-input="outcome"]').fill('十分钟内得到一份有依据的周报草稿，并能追溯每条判断。');
  await page.locator('[data-prd-generate]').click();
  await page.waitForSelector('[data-prd-draft]');
  await page.waitForTimeout(150);
  const generated = await page.evaluate(() => ({
    sections: document.querySelectorAll('[data-prd-section]').length,
    titles: Array.from(document.querySelectorAll('[data-prd-section] h2')).map((node) => node.textContent),
    evidence: document.querySelector('[data-prd-section="evidence"] textarea')?.value ?? '',
    boundary: document.querySelector('[data-prd-section="ai-boundary"] textarea')?.value ?? '',
    acceptance: document.querySelector('[data-prd-section="acceptance"] textarea')?.value ?? '',
    pending: (document.querySelector('[data-prd-draft]')?.textContent?.match(/待确认/g) ?? []).length,
  }));
  console.log('ai prd generated', JSON.stringify({ sections: generated.sections, titles: generated.titles, pending: generated.pending }));
  if (generated.sections !== 10 || generated.titles[0] !== '背景与问题' ||
      !generated.titles.includes('AI 能力边界') || !generated.titles.includes('评测与验收标准') ||
      !generated.evidence.includes('[趋势]') || !generated.boundary.includes('AI 负责') ||
      !generated.acceptance.includes('评测中心') || generated.pending < 1) {
    failures.push('ai prd: generated draft is missing sections, evidence or to-confirm markers');
  }
  await page.locator('[data-prd-section="background"] textarea').fill('人工修改后的背景：从发现到可审阅的 AI 功能需求。');
  await page.waitForTimeout(80);
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async (text) => { window.__labPrdCopied = String(text); } },
    });
  });
  await page.locator('[data-prd-copy]').click();
  await page.waitForTimeout(120);
  const copiedPrd = await page.evaluate(() => ({ text: window.__labPrdCopied ?? '', label: document.querySelector('[data-prd-copy]')?.textContent ?? '' }));
  if (copiedPrd.label !== '已复制' || !copiedPrd.text.includes('# 内容周报助手') ||
      !copiedPrd.text.includes('## AI 能力边界') || !copiedPrd.text.includes('人工修改后的背景')) {
    failures.push('ai prd: copied Markdown is missing the title, AI section or manual edit');
  }
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('[data-prd-export]').click(),
  ]);
  const downloadPath = await download.path();
  const exported = fs.readFileSync(downloadPath, 'utf8');
  if (!download.suggestedFilename().endsWith('.md') || !exported.includes('## 评测与验收标准')) {
    failures.push('ai prd: Markdown export is missing or incomplete');
  }
  await page.reload({ waitUntil: 'load' });
  await page.waitForSelector('[data-prd-draft]');
  await page.waitForTimeout(250);
  const persisted = await page.evaluate(() => ({
    name: document.querySelector('[data-prd-input="productName"]')?.value ?? '',
    background: document.querySelector('[data-prd-section="background"] textarea')?.value ?? '',
    checked: document.querySelectorAll('.prd-evidence-option input:checked').length,
  }));
  if (persisted.name !== '内容周报助手' || !persisted.background.includes('人工修改后的背景') || persisted.checked !== 5) {
    failures.push('ai prd: form or draft did not survive reload');
  }
  await page.screenshot({ path: path.join(outDir, 'ai-prd-generated.png') });
  await context.close();
}

{
  const { context, page } = await newOfflinePage({ width: 1440, height: 1000 });
  await page.addInitScript(() =>
    localStorage.setItem(
      'corollary:agent-settings',
      JSON.stringify({
        provider: 'zhipu',
        baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
        model: 'glm-4-flash',
        apiKey: 'sk-qa-mock',
      }),
    ),
  );
  await page.goto(`${fileUrl}#/prd`, { waitUntil: 'load' });
  await page.waitForSelector('[data-prd-page]');
  await page.waitForTimeout(350);
  await page.locator('[data-prd-input="productName"]').fill('内容周报助手');
  await page.locator('[data-prd-generate]').click();
  await page.waitForSelector('[data-prd-draft]');
  await page.waitForTimeout(120);
  const originalAcceptance = await page.locator('[data-prd-section="acceptance"] textarea').inputValue();
  await page.evaluate(() => {
    window.fetch = async () =>
      new Response(JSON.stringify({
        choices: [{ message: { role: 'assistant', content: JSON.stringify({
          suggestions: [{
            sectionId: 'acceptance',
            title: '补充线上回滚演练',
            body: '上线前演练一次模型通道关闭后的回退流程，确认规则模式仍能返回带证据的结果。',
            reason: '让回退路径成为可操作的验收项。',
          }],
        }) } }],
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  });
  await page.locator('[data-prd-ai-review]').click();
  await page.waitForSelector('[data-prd-suggestion]', { timeout: 5000 });
  await page.waitForTimeout(120);
  const beforeApply = await page.evaluate(() => ({
    status: document.querySelector('[data-prd-suggestion]')?.getAttribute('data-prd-suggestion-state'),
    body: document.querySelector('[data-prd-section="acceptance"] textarea')?.value ?? '',
    title: document.querySelector('.prd-suggestion h3')?.textContent ?? '',
    buttons: Boolean(document.querySelector('[data-prd-suggestion-apply]')),
  }));
  if (beforeApply.status !== 'pending' || !beforeApply.buttons || beforeApply.title !== '补充线上回滚演练' ||
      beforeApply.body !== originalAcceptance) {
    failures.push('ai prd: model review changed the draft before approval or lost its proposal');
  }
  await page.locator('[data-prd-suggestion-apply]').click();
  await page.waitForTimeout(160);
  const applied = await page.locator('[data-prd-section="acceptance"] textarea').inputValue();
  if (!applied.includes('模型通道关闭后的回退流程') || (await page.locator('[data-prd-suggestion-state="applied"]').count()) !== 1) {
    failures.push('ai prd: applying a model proposal did not update the section');
  }
  await page.locator('[data-prd-suggestion-undo]').click();
  await page.waitForTimeout(160);
  if ((await page.locator('[data-prd-section="acceptance"] textarea').inputValue()) !== originalAcceptance) {
    failures.push('ai prd: undoing a model proposal did not restore the section');
  }
  await page.screenshot({ path: path.join(outDir, 'ai-prd-model-review.png') });
  await context.close();
}

{
  const { context, page } = await newOfflinePage({ width: 390, height: 844 });
  for (const [route, selector] of [['eval', '[data-eval-page]'], ['prd', '[data-prd-page]']]) {
    await page.goto(`${fileUrl}#/${route}`, { waitUntil: 'load' });
    await page.waitForSelector(selector);
    await page.waitForTimeout(350);
    const metrics = await page.evaluate(() => ({
      overflow: document.documentElement.scrollWidth - window.innerWidth,
      header: Math.round(document.querySelector('.lab-topbar')?.getBoundingClientRect().height ?? 0),
      title: document.querySelector('.lab-hero h1')?.textContent ?? '',
    }));
    console.log(`ai lab mobile ${route}`, JSON.stringify(metrics));
    if (metrics.overflow > 1 || metrics.header > 64 || !metrics.title) {
      failures.push(`ai lab: ${route} is not readable at mobile width`);
    }
  }
  await page.goto(`${fileUrl}#/eval`, { waitUntil: 'load' });
  await page.waitForSelector('[data-eval-page]');
  await page.locator('[data-eval-run="rule"]').click();
  await page.waitForSelector('[data-eval-results]', { timeout: 30000 });
  await page.waitForTimeout(160);
  const mobileRun = await page.evaluate(() => ({
    overflow: document.documentElement.scrollWidth - window.innerWidth,
    cases: document.querySelectorAll('[data-eval-case-id]').length,
  }));
  if (mobileRun.overflow > 1 || mobileRun.cases !== 8) failures.push('ai lab: mobile evaluation results overflow or are incomplete');
  await page.goto(`${fileUrl}#/prd`, { waitUntil: 'load' });
  await page.waitForSelector('[data-prd-page]');
  await page.locator('[data-prd-generate]').click();
  await page.waitForSelector('[data-prd-draft]');
  await page.waitForTimeout(160);
  const mobilePrd = await page.evaluate(() => ({
    overflow: document.documentElement.scrollWidth - window.innerWidth,
    sections: document.querySelectorAll('[data-prd-section]').length,
    width: Math.round(document.querySelector('[data-prd-draft]')?.getBoundingClientRect().width ?? 0),
  }));
  console.log('ai lab mobile prd', JSON.stringify(mobilePrd));
  if (mobilePrd.overflow > 1 || mobilePrd.sections !== 10 || mobilePrd.width > 390) {
    failures.push('ai lab: mobile PRD paper overflows or is incomplete');
  }
  await page.screenshot({ path: path.join(outDir, 'ai-prd-mobile.png') });
  await context.close();
}

// 22. One project, one workflow. Findings, weekly brief, PRD and AI quality
// share the same context bar, evidence bag and next-step handoff.
{
  const { context, page } = await newOfflinePage({ width: 1440, height: 960 });
  const stages = [
    ['workbench', '#/report'],
    ['report', '#/prd'],
    ['prd', '#/eval'],
    ['eval', '#/workbench'],
  ];
  for (const [stage, nextHref] of stages) {
    await page.goto(`${fileUrl}#/${stage}`, { waitUntil: 'load' });
    await page.waitForSelector('[data-workspace-bar]');
    await page.waitForTimeout(stage === 'workbench' || stage === 'report' ? 500 : 200);
    const state = await page.evaluate(() => {
      const bar = document.querySelector('[data-workspace-bar]');
      return {
        active: bar?.getAttribute('data-workspace-active') ?? null,
        tabs: Array.from(bar?.querySelectorAll('[data-workspace-tab]') ?? []).map((node) => node.getAttribute('href')),
        current: bar?.querySelector('[data-workspace-tab][aria-current="page"]')?.getAttribute('data-workspace-tab') ?? null,
        next: bar?.querySelector('[data-workspace-next]')?.getAttribute('href') ?? null,
        bagCount: bar?.querySelector('[data-evidence-bag] > summary strong')?.textContent ?? '',
        reportTab: bar?.querySelector('[data-workspace-tab="report"]')?.textContent?.replace(/\s+/g, ' ').trim() ?? '',
        duplicateNav: document.querySelectorAll('.wb-top-report, .report-back, .lab-top-right a').length,
        overflow: document.documentElement.scrollWidth - window.innerWidth,
      };
    });
    console.log('workspace flow', stage, JSON.stringify(state));
    if (
      state.active !== stage ||
      state.current !== stage ||
      state.next !== nextHref ||
      state.tabs.join(',') !== '#/workbench,#/report,#/prd,#/eval' ||
      state.bagCount !== '5' ||
      !state.reportTab.includes('决策简报') ||
      state.duplicateNav !== 0 ||
      state.overflow > 1
    ) {
      failures.push(`workspace flow: ${stage} does not share the same four stages, evidence bag or next step`);
    }
  }
  await page.goto(`${fileUrl}#/workbench`, { waitUntil: 'load' });
  await page.waitForSelector('[data-workspace-bar]');
  await page.waitForTimeout(500);
  await page.locator('[data-evidence-bag] > summary').click();
  await page.waitForTimeout(100);
  const bag = await page.evaluate(() => ({
    items: document.querySelectorAll('.workspace-bag-list li').length,
    link: document.querySelector('.workspace-bag-link')?.getAttribute('href') ?? '',
    text: document.querySelector('.workspace-bag-panel')?.textContent ?? '',
  }));
  console.log('workspace flow evidence bag', JSON.stringify({ items: bag.items, link: bag.link }));
  if (bag.items !== 5 || bag.link !== '#/workbench' || !bag.text.includes('阅读率却在下滑')) {
    failures.push('workspace flow: the evidence bag does not list the same selected findings');
  }
  await page.locator('[data-workspace-next]').click();
  await page.waitForSelector('[data-workspace-active="report"]', { timeout: 5000 });
  if (!page.url().endsWith('#/report')) failures.push('workspace flow: the next-step link did not hand off to the weekly brief');
  await page.screenshot({ path: path.join(outDir, 'workspace-flow-bag.png') });
  await context.close();
}

// 23. AI quality is visible inside the assistant, and a negative result can
// flow straight into a local review queue.
{
  const { context, page } = await newOfflinePage({ width: 1440, height: 1000 });
  await page.goto(`${fileUrl}#/eval`, { waitUntil: 'load' });
  await page.waitForSelector('[data-eval-page]');
  await page.locator('[data-eval-run="rule"]').click();
  await page.waitForSelector('[data-eval-results]', { timeout: 30000 });
  await page.waitForTimeout(150);
  await page.goto(`${fileUrl}#/workbench`, { waitUntil: 'load' });
  await page.waitForSelector('.wb-main');
  await page.waitForTimeout(500);
  await page.locator('[data-agent-open]').click();
  await page.waitForSelector('.agent-drawer');
  const stripAtOpen = await page.evaluate(() => ({
    text: document.querySelector('[data-agent-quality]')?.textContent?.replace(/\s+/g, ' ').trim() ?? '',
    href: document.querySelector('[data-agent-quality]')?.getAttribute('href') ?? '',
    negatives: document.querySelector('[data-agent-negative-count]')?.getAttribute('data-agent-negative-count') ?? '',
  }));
  console.log('agent quality strip', JSON.stringify(stripAtOpen));
  if (!stripAtOpen.text.includes('规则 8/8') || stripAtOpen.href !== '#/eval' || stripAtOpen.negatives !== '0') {
    failures.push('agent quality: the assistant does not show the latest rule baseline or quality link');
  }
  await page.locator('[data-agent-tab="suggest"]').click();
  await page.waitForSelector('[data-agent-task="suggest"]', { timeout: 5000 });
  await page.waitForTimeout(140);
  await page.locator('[data-agent-rate="insufficient"]').click();
  await page.waitForTimeout(120);
  const afterNegative = await page.evaluate(() => ({
    text: document.querySelector('[data-agent-negative-count]')?.textContent?.replace(/\s+/g, ' ').trim() ?? '',
    link: document.querySelector('.agent-feedback-link')?.getAttribute('href') ?? '',
    stored: JSON.parse(localStorage.getItem('corollary:agent-feedback') ?? '[]').filter((event) => event.rating === 'insufficient').length,
  }));
  console.log('agent negative feedback', JSON.stringify(afterNegative));
  if (!afterNegative.text.includes('1') || afterNegative.link !== '#/eval' || afterNegative.stored !== 1) {
    failures.push('agent quality: a negative rating was not reflected in the assistant or the review link');
  }
  await page.locator('.agent-feedback-link').click();
  await page.waitForSelector('[data-eval-page]', { timeout: 5000 });
  await page.waitForTimeout(160);
  const reviewQueue = await page.evaluate(() => ({
    drawer: Boolean(document.querySelector('.agent-drawer')),
    pending: document.querySelector('[data-eval-negative-count]')?.getAttribute('data-eval-negative-count') ?? '',
    button: Boolean(document.querySelector('[data-feedback-review]')),
    detail: document.querySelector('.lab-feedback-detail')?.textContent ?? '',
  }));
  console.log('quality review queue', JSON.stringify({ pending: reviewQueue.pending, drawer: reviewQueue.drawer, button: reviewQueue.button }));
  if (reviewQueue.drawer || reviewQueue.pending !== '1' || !reviewQueue.button || !reviewQueue.detail.includes('证据不足')) {
    failures.push('agent quality: negative feedback did not arrive in the AI quality review queue');
  }
  await page.locator('[data-feedback-review]').first().click();
  await page.waitForTimeout(150);
  const reviewed = await page.evaluate(() => ({
    pending: document.querySelector('[data-eval-negative-count]')?.getAttribute('data-eval-negative-count') ?? '',
    state: document.querySelector('[data-feedback-review]')?.getAttribute('data-reviewed') ?? '',
    label: document.querySelector('[data-feedback-review]')?.textContent?.trim() ?? '',
  }));
  console.log('quality reviewed', JSON.stringify(reviewed));
  if (reviewed.pending !== '0' || reviewed.state !== 'true' || reviewed.label !== '已复核') {
    failures.push('agent quality: marking a negative review as reviewed did not update the queue');
  }
  await context.close();
}

// 24. The public narrative now tells the same evidence → brief → PRD →
// quality → next-round workflow as the product itself.
{
  const { context, page } = await newOfflinePage({ width: 1440, height: 1000 });
  await page.goto(`${fileUrl}`, { waitUntil: 'load' });
  await page.waitForSelector('[data-home-workflow]');
  await page.waitForTimeout(500);
  const homeStory = await page.evaluate(() => ({
    title: document.querySelector('.home-workflow-head h2')?.textContent?.replace(/\s+/g, ' ').trim() ?? '',
    steps: Array.from(document.querySelectorAll('.home-workflow-step')).map((node) => ({
      href: node.getAttribute('href'),
      text: node.textContent?.replace(/\s+/g, ' ').trim() ?? '',
    })),
    flow: Array.from(document.querySelectorAll('.home-flow .flow-item')).map((node) => node.getAttribute('href')),
    overflow: document.documentElement.scrollWidth - window.innerWidth,
  }));
  console.log('workflow home story', JSON.stringify({ title: homeStory.title, steps: homeStory.steps.map((s) => s.href), flow: homeStory.flow }));
  if (homeStory.steps.length !== 4 ||
      homeStory.steps.map((step) => step.href).join(',') !== '#/workbench,#/report,#/prd,#/eval' ||
      !homeStory.steps[1].text.includes('决策简报') || !homeStory.steps[2].text.includes('AI 功能 PRD') ||
      !homeStory.steps[3].text.includes('AI 质量') || !homeStory.title.includes('完整工作流') ||
      !homeStory.flow.includes('#/prd') || !homeStory.flow.includes('#/eval') || homeStory.overflow > 1) {
    failures.push('workflow narrative: homepage does not explain the four connected stages');
  }
  await page.locator('[data-home-workflow]').scrollIntoViewIfNeeded();
  await page.waitForTimeout(120);
  await page.screenshot({ path: path.join(outDir, 'home-workflow.png') });

  await page.goto(`${fileUrl}#/guide`, { waitUntil: 'load' });
  await page.waitForSelector('.guide-step-list');
  await page.waitForTimeout(200);
  const guideStory = await page.evaluate(() => ({
    steps: Array.from(document.querySelectorAll('.guide-step')).map((node) => node.getAttribute('id')),
    hrefs: Array.from(document.querySelectorAll('.guide-top-nav a')).map((node) => node.getAttribute('href')),
    text: document.querySelector('.guide-intro')?.textContent ?? '',
  }));
  console.log('workflow guide story', JSON.stringify({ steps: guideStory.steps.length, last: guideStory.steps.slice(-2) }));
  if (guideStory.steps.length !== 9 || !guideStory.steps.includes('guide-ai-prd') || !guideStory.steps.includes('guide-ai-quality') ||
      !guideStory.hrefs.includes('#/prd') || !guideStory.hrefs.includes('#/eval') ||
      !guideStory.text.includes('AI 功能 PRD') || !guideStory.text.includes('AI 质量')) {
    failures.push('workflow narrative: the guide does not cover the AI PRD and AI quality stages');
  }

  await page.goto(`${fileUrl}#/case-study`, { waitUntil: 'load' });
  await page.waitForSelector('.case-section');
  await page.waitForTimeout(250);
  const caseStory = await page.evaluate(() => ({
    text: document.querySelector('.case-main')?.textContent?.replace(/\s+/g, ' ') ?? '',
    flowItems: document.querySelectorAll('.case-flow li').length,
    quickLinks: Array.from(document.querySelectorAll('.case-quick-links a')).map((node) => node.getAttribute('href')),
    sections: document.querySelectorAll('.case-section').length,
    faqs: document.querySelectorAll('.case-faq details').length,
  }));
  console.log('workflow case story', JSON.stringify({ flowItems: caseStory.flowItems, sections: caseStory.sections, faqs: caseStory.faqs }));
  if (caseStory.flowItems !== 6 || caseStory.sections < 11 || caseStory.faqs !== 7 ||
      !caseStory.text.includes('第一次真实 AI 评测') || !caseStory.text.includes('7/8') ||
      !caseStory.text.includes('8/8') || !caseStory.text.includes('CORS') ||
      !caseStory.quickLinks.includes('#/prd') || !caseStory.quickLinks.includes('#/eval')) {
    failures.push('workflow narrative: the product case does not tell the unified workflow with its real-model evidence');
  }
  await context.close();

  const mobile = await newOfflinePage({ width: 390, height: 844 });
  await mobile.page.goto(`${fileUrl}`, { waitUntil: 'load' });
  await mobile.page.waitForSelector('[data-home-workflow]');
  await mobile.page.waitForTimeout(350);
  const mobileStory = await mobile.page.evaluate(() => ({
    overflow: document.documentElement.scrollWidth - window.innerWidth,
    steps: [...document.querySelectorAll('.home-workflow-step')].map((node) => Math.round(node.getBoundingClientRect().width)),
  }));
  console.log('workflow home mobile', JSON.stringify(mobileStory));
  if (mobileStory.overflow > 1 || mobileStory.steps.length !== 4 || mobileStory.steps.some((width) => width <= 0)) {
    failures.push('workflow narrative: homepage workflow section overflows at mobile width');
  }
  await mobile.page.locator('[data-home-workflow]').scrollIntoViewIfNeeded();
  await mobile.page.waitForTimeout(100);
  await mobile.page.screenshot({ path: path.join(outDir, 'home-workflow-mobile.png') });
  await mobile.context.close();
}

// 25. A requested model run must never count rule fallbacks as model passes.
// Also verifies that the run JSON can be exported without credentials.
{
  const { context, page } = await newOfflinePage({ width: 1440, height: 1000 });
  await page.addInitScript(() =>
    localStorage.setItem(
      'corollary:agent-settings',
      JSON.stringify({
        provider: 'zhipu',
        baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
        model: 'glm-4-flash',
        apiKey: 'sk-qa-fallback-not-real',
      }),
    ),
  );
  await page.goto(`${fileUrl}#/eval`, { waitUntil: 'load' });
  await page.waitForSelector('[data-eval-page]');
  await page.waitForTimeout(200);
  await page.evaluate(() => {
    window.fetch = async () => { throw new TypeError('Failed to fetch'); };
  });
  await page.locator('[data-eval-run="model"]').click();
  await page.waitForSelector('[data-eval-results]', { timeout: 30000 });
  await page.waitForTimeout(180);
  const fallbackRun = await page.evaluate(() => {
    const saved = JSON.parse(localStorage.getItem('corollary:eval-runs') ?? '[]');
    const run = saved[0];
    return {
      channel: run?.channel,
      passed: run?.passed,
      total: run?.total,
      results: run?.results?.map((item) => ({
        passed: item.passed,
        channel: item.channel,
        fallback: item.fallbackReason,
        channelFail: item.checks.some((check) => check.id === 'channel' && !check.passed),
      })),
      hero: document.querySelector('.lab-stat--hero .lab-stat-value')?.textContent ?? '',
    };
  });
  console.log('model fallback channel guard', JSON.stringify({ ...fallbackRun, results: fallbackRun.results?.map((r) => ({ passed: r.passed, channel: r.channel, fallback: r.fallback, channelFail: r.channelFail })) }));
  if (fallbackRun.channel !== 'model' || fallbackRun.passed !== 0 || fallbackRun.total !== 8 ||
      fallbackRun.hero !== '0/8' ||
      !fallbackRun.results?.every((result) => result.passed === false && result.channel === 'rule' &&
        result.fallback === 'error' && result.channelFail)) {
    failures.push('model fallback: failed/rule fallback answers were still counted as model passes');
  }
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('[data-eval-run-export]').click(),
  ]);
  const exported = fs.readFileSync(await download.path(), 'utf8');
  const parsed = JSON.parse(exported);
  console.log('model fallback export', JSON.stringify({ name: download.suggestedFilename(), results: parsed.results?.length, hasKey: exported.includes('sk-qa-fallback-not-real') }));
  if (parsed.results?.length !== 8 || parsed.passed !== 0 || exported.includes('sk-qa-fallback-not-real')) {
    failures.push('eval export: the run export is incomplete or leaked the API key');
  }
  await context.close();
}

// 26. Negative feedback becomes a human-confirmed, executable regression case
// and every later run replays it until it is disabled or deleted.
{
  const { context, page } = await newOfflinePage({ width: 1440, height: 1000 });
  await page.goto(`${fileUrl}#/workbench`, { waitUntil: 'load' });
  await page.waitForSelector('.wb-main');
  await page.waitForTimeout(550);
  await page.locator('[data-agent-open]').click();
  await page.waitForSelector('.agent-drawer');
  await page.locator('[data-agent-tab="suggest"]').click();
  await page.waitForSelector('[data-agent-task="suggest"]', { timeout: 5000 });
  await page.waitForTimeout(150);
  await page.locator('[data-agent-rate="insufficient"]').click();
  await page.waitForTimeout(120);
  await page.goto(`${fileUrl}#/eval`, { waitUntil: 'load' });
  await page.waitForSelector('[data-eval-page]');
  await page.waitForTimeout(250);
  const beforeConvert = await page.evaluate(() => ({
    empty: Boolean(document.querySelector('[data-eval-regression-empty]')),
    convert: Boolean(document.querySelector('[data-feedback-regression]')),
    pending: document.querySelector('[data-eval-negative-count]')?.textContent ?? '',
    total: document.querySelector('[data-eval-total-cases]')?.textContent ?? '',
  }));
  console.log('regression before convert', JSON.stringify(beforeConvert));
  if (!beforeConvert.empty || !beforeConvert.convert || !beforeConvert.pending.includes('1')) {
    failures.push('regression: negative feedback has no path to a regression case');
  }
  await page.locator('[data-feedback-regression]').first().click();
  await page.waitForSelector('[data-eval-regression-editor]');
  const draftInfo = await page.evaluate(() => ({
    title: document.querySelector('[data-regression-field="title"]')?.value ?? '',
    tools: Array.from(document.querySelectorAll('[data-regression-tool]:checked')).map((node) => node.getAttribute('data-regression-tool')),
    mode: document.querySelector('.lab-regression-mode')?.textContent?.replace(/\s+/g, ' ').trim() ?? '',
    sourceNote: document.querySelector('.lab-regression-origin')?.textContent ?? '',
  }));
  console.log('regression draft', JSON.stringify({ title: draftInfo.title, tools: draftInfo.tools, mode: draftInfo.mode.slice(0, 60) }));
  if (!draftInfo.title.includes('给建议') || draftInfo.tools.join(',') !== 'list_findings' || !draftInfo.mode.includes('给建议') || !draftInfo.sourceNote.includes('证据不足')) {
    failures.push('regression: the editor does not prefill mode, tools, rating and source feedback');
  }

  // A negative rating alone is not an expectation: refuse an always-passing case.
  await page.locator('[data-regression-tool="list_findings"]').uncheck();
  await page.locator('[data-regression-save]').click();
  await page.waitForTimeout(120);
  const validation = await page.locator('[data-regression-error]').innerText();
  console.log('regression validation', validation);
  if (!validation.includes('至少设置一条明确预期')) failures.push('regression: the editor saved a case with no explicit expectation');
  await page.locator('[data-regression-tool="list_findings"]').check();
  await page.locator('[data-regression-field="title"]').fill('回归 · 给建议需要可核对依据');
  await page.locator('[data-regression-field="minCards"]').fill('2');
  await page.locator('[data-regression-save]').click();
  await page.waitForTimeout(220);
  const saved = await page.evaluate(() => {
    const cases = JSON.parse(localStorage.getItem('corollary:eval-custom-cases') ?? '[]');
    const feedback = JSON.parse(localStorage.getItem('corollary:agent-feedback') ?? '[]');
    return {
      cases: cases.map((item) => ({
        id: item.id,
        title: item.title,
        mode: item.mode,
        tools: item.expectTools,
        minCards: item.minCards,
        sourceFeedbackId: item.sourceFeedbackId,
        enabled: item.enabled,
      })),
      sourceIsNegative: feedback.some((event) => event.id === cases[0]?.sourceFeedbackId && event.rating === 'insufficient'),
      list: document.querySelectorAll('[data-eval-regression-case]').length,
      linked: document.querySelector('[data-feedback-regression]')?.textContent?.trim() ?? '',
      pending: document.querySelector('[data-eval-negative-count]')?.getAttribute('data-eval-negative-count') ?? '',
      total: document.querySelector('[data-eval-total-cases]')?.textContent ?? '',
      mix: document.querySelector('[data-eval-case-mix]')?.textContent ?? '',
    };
  });
  console.log('regression saved', JSON.stringify({ cases: saved.cases, linked: saved.linked, pending: saved.pending, total: saved.total }));
  if (saved.cases.length !== 1 || saved.cases[0].title !== '回归 · 给建议需要可核对依据' ||
      saved.cases[0].tools.join(',') !== 'list_findings' || saved.cases[0].minCards !== 2 ||
      saved.cases[0].mode !== 'suggest' || !saved.cases[0].enabled || !saved.sourceIsNegative ||
      saved.list !== 1 || saved.linked !== '已转回归' || saved.pending !== '0' ||
      !saved.total.includes('9') || !saved.mix.includes('1 条启用的差评回归')) {
    failures.push('regression: saving did not create a linked, enabled custom case with the confirmed expectations');
  }
  await page.reload({ waitUntil: 'load' });
  await page.waitForSelector('[data-eval-page]');
  await page.waitForTimeout(300);
  const persisted = await page.evaluate(() => ({
    list: document.querySelectorAll('[data-eval-regression-case]').length,
    text: document.querySelector('[data-eval-regression-case]')?.textContent?.replace(/\s+/g, ' ').trim() ?? '',
    total: document.querySelector('[data-eval-total-cases]')?.textContent ?? '',
  }));
  if (persisted.list !== 1 || !persisted.text.includes('给建议需要可核对依据') || !persisted.total.includes('9')) {
    failures.push('regression: the custom case did not survive reload');
  }
  await page.locator('[data-eval-run="rule"]').click();
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('corollary:eval-runs') ?? '[]').length === 1 && !document.querySelector('[data-eval-progress]'), null, { timeout: 30000 });
  await page.waitForTimeout(160);
  const withCustom = await page.evaluate(() => {
    const run = JSON.parse(localStorage.getItem('corollary:eval-runs') ?? '[]')[0];
    return {
      cases: document.querySelectorAll('[data-eval-case-id]').length,
      hero: document.querySelector('.lab-stat--hero .lab-stat-value')?.textContent ?? '',
      custom: Array.from(document.querySelectorAll('[data-eval-case-id]')).filter((node) => node.getAttribute('data-eval-case-id')?.startsWith('feedback-')).map((node) => ({
        id: node.getAttribute('data-eval-case-id'),
        status: node.getAttribute('data-eval-status'),
        origin: Boolean(node.querySelector('[data-eval-origin="feedback"]')),
      })),
      runTotal: run?.total,
      runPassed: run?.passed,
      last: run?.results?.at(-1),
    };
  });
  console.log('regression run includes custom', JSON.stringify({ cases: withCustom.cases, hero: withCustom.hero, custom: withCustom.custom, runTotal: withCustom.runTotal }));
  if (withCustom.cases !== 9 || withCustom.hero !== '9/9' || withCustom.runTotal !== 9 || withCustom.runPassed !== 9 ||
      withCustom.custom.length !== 1 || withCustom.custom[0].status !== 'pass' || !withCustom.custom[0].origin ||
      withCustom.custom[0].id !== saved.cases[0].id || withCustom.last?.sourceFeedbackId !== saved.cases[0].sourceFeedbackId) {
    failures.push('regression: the next rule run did not replay the enabled feedback case with its origin');
  }

  const [runDownload] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('[data-eval-run-export]').click(),
  ]);
  const exportedRun = fs.readFileSync(await runDownload.path(), 'utf8');
  const parsedRun = JSON.parse(exportedRun);
  const customExport = parsedRun.results.find((item) => item.caseId === saved.cases[0].id);
  const [casesDownload] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('[data-regression-export]').click(),
  ]);
  const exportedCases = fs.readFileSync(await casesDownload.path(), 'utf8');
  console.log('regression export', JSON.stringify({ runTotal: parsedRun.total, customSource: customExport?.sourceFeedbackId, casesName: casesDownload.suggestedFilename(), casesHasTitle: exportedCases.includes('给建议需要可核对依据') }));
  if (parsedRun.total !== 9 || customExport?.sourceFeedbackId !== saved.cases[0].sourceFeedbackId ||
      !exportedCases.includes('给建议需要可核对依据') || !exportedCases.includes('sourceFeedbackId') ||
      exportedRun.includes(saved.cases[0].sourceFeedbackId + '_secret')) {
    failures.push('regression: run or regression-case export did not preserve the custom case and its source');
  }

  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(200);
  const mobile = await page.evaluate(() => ({
    overflow: document.documentElement.scrollWidth - window.innerWidth,
    list: document.querySelectorAll('[data-eval-regression-case]').length,
  }));
  console.log('regression mobile', JSON.stringify(mobile));
  if (mobile.overflow > 1 || mobile.list !== 1) failures.push('regression: the custom case list overflows at mobile width');
  await page.locator('[data-eval-regression]').scrollIntoViewIfNeeded();
  await page.waitForTimeout(100);
  await page.screenshot({ path: path.join(outDir, 'eval-regression-mobile.png') });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.waitForTimeout(150);

  await page.locator('[data-regression-toggle]').click();
  await page.waitForTimeout(160);
  const disabled = await page.evaluate(() => ({
    enabled: document.querySelector('[data-eval-regression-case]')?.getAttribute('data-regression-enabled'),
    total: document.querySelector('[data-eval-total-cases]')?.textContent ?? '',
    count: document.querySelector('[data-eval-regression-count]')?.getAttribute('data-eval-regression-count'),
  }));
  console.log('regression disabled', JSON.stringify(disabled));
  if (disabled.enabled !== 'false' || !disabled.total.includes('8') || disabled.count !== '0') {
    failures.push('regression: disabling a custom case did not remove it from the next run count');
  }
  await page.locator('[data-eval-run="rule"]').click();
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('corollary:eval-runs') ?? '[]').length === 2 && !document.querySelector('[data-eval-progress]'), null, { timeout: 30000 });
  await page.waitForTimeout(160);
  const disabledRun = await page.evaluate(() => ({
    cases: document.querySelectorAll('[data-eval-case-id]').length,
    hero: document.querySelector('.lab-stat--hero .lab-stat-value')?.textContent ?? '',
    runTotal: JSON.parse(localStorage.getItem('corollary:eval-runs') ?? '[]')[0]?.total,
  }));
  console.log('regression after disable', JSON.stringify(disabledRun));
  if (disabledRun.cases !== 8 || disabledRun.hero !== '8/8' || disabledRun.runTotal !== 8) {
    failures.push('regression: a disabled custom case still ran');
  }
  await page.locator('[data-regression-delete]').click();
  await page.waitForTimeout(160);
  const deleted = await page.evaluate(() => ({
    list: document.querySelectorAll('[data-eval-regression-case]').length,
    empty: Boolean(document.querySelector('[data-eval-regression-empty]')),
    stored: JSON.parse(localStorage.getItem('corollary:eval-custom-cases') ?? '[]').length,
    convert: document.querySelector('[data-feedback-regression]')?.textContent?.trim() ?? '',
    total: document.querySelector('[data-eval-total-cases]')?.textContent ?? '',
  }));
  console.log('regression deleted', JSON.stringify(deleted));
  if (deleted.list !== 0 || !deleted.empty || deleted.stored !== 0 || deleted.convert !== '转为回归用例' || !deleted.total.includes('8')) {
    failures.push('regression: deleting a custom case did not restore the feedback conversion path');
  }
  await context.close();
}

// 27. Workbench orientation and a deliberate entry transition: the same gate
// pacing for all three home entries, with readable status copy in the hold.
{
  const { context, page } = await newOfflinePage({ width: 1440, height: 1000 });
  await page.goto(`${fileUrl}#/`, { waitUntil: 'load' });
  await page.waitForSelector('.entry--primary');
  await page.waitForTimeout(750);
  const secondaryButtons = await page.evaluate(() => {
    const buttons = Array.from(document.querySelectorAll('.home-secondary .entry'));
    return buttons.map((button) => {
      const label = button.querySelector('.entry-label');
      const style = getComputedStyle(button);
      const icon = label?.querySelector('svg');
      return {
        text: label?.textContent?.replace(/\s+/g, ' ').trim() ?? '',
        fontWeight: label ? getComputedStyle(label).fontWeight : '',
        background: style.backgroundColor,
        border: style.borderTopColor,
        cursor: style.cursor,
        iconColor: icon ? getComputedStyle(icon).color : '',
      };
    });
  });
  console.log('home secondary buttons', JSON.stringify(secondaryButtons));
  if (secondaryButtons.length !== 2 ||
      secondaryButtons.some((button) => button.fontWeight !== '600' || button.cursor !== 'pointer' ||
        button.background === 'rgba(0, 0, 0, 0)' || button.border === 'rgba(0, 0, 0, 0)' || !button.iconColor) ||
      !secondaryButtons[1].text.includes('上传自己的数据')) {
    failures.push('home entries: the secondary/upload buttons do not read as clear, enabled actions');
  }
  const clickedAt = Date.now();
  await page.locator('.entry--primary').click();
  await page.waitForTimeout(80);
  const early = await page.evaluate(() => ({
    hash: location.hash,
    overlay: Boolean(document.querySelector('.home-transition')),
    kind: document.querySelector('.home')?.getAttribute('data-leaving-kind'),
    button: document.querySelector('.entry--primary .entry-label')?.textContent?.replace(/\s+/g, ' ').trim() ?? '',
    disabled: document.querySelector('.entry--primary')?.hasAttribute('disabled') ?? false,
    title: document.querySelector('.home-transition-title')?.textContent ?? '',
    detail: document.querySelector('.home-transition-detail')?.textContent ?? '',
    copyOpacity: document.querySelector('.home-transition-card') ? getComputedStyle(document.querySelector('.home-transition-card')).opacity : null,
    overlayMs: document.querySelector('.home-transition') ? getComputedStyle(document.querySelector('.home-transition')).animationDuration : null,
    phase: document.querySelector('.home-transition')?.getAttribute('data-entry-transition-phase') ?? '',
  }));
  console.log('entry transition early', JSON.stringify(early));
  if (early.hash !== '#/' || !early.overlay || early.kind !== 'sample' || !early.disabled ||
      !early.button.includes('正在打开样例工作台') || !early.title.includes('正在打开样例工作台') ||
      !early.detail.includes('12 周') || !early.detail.includes('768 行') || !early.detail.includes('5 条候选发现') ||
      early.copyOpacity !== '1' || early.overlayMs !== '0.3s' || early.phase !== 'covering') {
    failures.push('entry transition: the first 80ms does not give clear pressed/loading feedback and visible status copy');
  }
  await page.waitForSelector('.home-transition[data-entry-transition-phase="holding"]', { timeout: 2000 });
  await page.waitForFunction(
    () => location.hash === '#/workbench' && Boolean(document.querySelector('.wb-main')),
    null,
    { timeout: 2000 },
  );
  const hold = await page.evaluate(() => ({
    hash: location.hash,
    overlay: Boolean(document.querySelector('.home-transition')),
    phase: document.querySelector('.home-transition')?.getAttribute('data-entry-transition-phase') ?? '',
    title: document.querySelector('.home-transition-title')?.textContent ?? '',
    clip: document.querySelector('.home-transition') ? getComputedStyle(document.querySelector('.home-transition')).clipPath : '',
    destinationMounted: Boolean(document.querySelector('.wb-main')),
    prefaceMounted: Boolean(document.querySelector('[data-wb-preface]')),
  }));
  console.log('entry transition hold', JSON.stringify(hold));
  if (hold.hash !== '#/workbench' || !hold.overlay || hold.phase !== 'holding' || !hold.destinationMounted ||
      !hold.prefaceMounted || !hold.title.includes('正在打开样例工作台') ||
      (hold.clip !== 'none' && hold.clip.includes('50%'))) {
    failures.push('entry transition: the destination should mount under a fully covering gate during the holding phase');
  }
  await page.screenshot({ path: path.join(outDir, 'home-transition-hold.png') });
  await page.waitForFunction(
    () => {
      const overlay = document.querySelector('.home-transition');
      if (!overlay || overlay.getAttribute('data-entry-transition-phase') !== 'revealing') return false;
      const match = getComputedStyle(overlay).clipPath.match(/([0-9.]+)%/);
      const inset = match ? Number(match[1]) : 0;
      return inset > 5 && inset < 45;
    },
    null,
    { timeout: 2500, polling: 20 },
  );
  const revealing = await page.evaluate(() => {
    const overlay = document.querySelector('.home-transition');
    const style = overlay ? getComputedStyle(overlay) : null;
    return {
      hash: location.hash,
      overlay: Boolean(overlay),
      phase: overlay?.getAttribute('data-entry-transition-phase') ?? '',
      destinationMounted: Boolean(document.querySelector('.wb-main')),
      animation: style?.animationName ?? '',
      duration: style?.animationDuration ?? '',
      clip: style?.clipPath ?? '',
      pointerEvents: style?.pointerEvents ?? '',
      titleOpacity: document.querySelector('.home-transition-card') ? getComputedStyle(document.querySelector('.home-transition-card')).opacity : '',
      title: document.querySelector('.home-transition-title')?.textContent ?? '',
    };
  });
  console.log('entry transition revealing', JSON.stringify(revealing));
  const revealInset = Number(revealing.clip.match(/([0-9.]+)%/)?.[1]);
  if (revealing.hash !== '#/workbench' || !revealing.overlay || revealing.phase !== 'revealing' ||
      !revealing.destinationMounted || revealing.animation !== 'home-gate-close' ||
      revealing.duration !== '0.34s' || revealing.pointerEvents !== 'none' ||
      revealing.titleOpacity !== '0' || !revealing.title.includes('正在打开样例工作台') ||
      !(revealInset > 5 && revealInset < 50)) {
    failures.push('entry transition: the outgoing gate does not shrink inward over the already-mounted destination');
  }
  await page.screenshot({ path: path.join(outDir, 'home-transition-reveal.png') });
  await page.waitForSelector('.home-transition', { state: 'detached', timeout: 2500 });
  const elapsed = Date.now() - clickedAt;
  console.log('entry transition arrived', JSON.stringify({ elapsed, preface: await page.locator('[data-wb-preface]').isVisible(), overlay: await page.locator('.home-transition').count() }));
  if (elapsed < 900 || elapsed > 2600 || (await page.locator('.home-transition').count()) !== 0) failures.push(`entry transition: expected a deliberate ~1s handoff, got ${elapsed}ms`);
  await page.waitForTimeout(350);
  const preface = await page.evaluate(() => ({
    visible: Boolean(document.querySelector('[data-wb-preface]')),
    title: document.querySelector('.wb-preface-title')?.textContent ?? '',
    text: document.querySelector('[data-wb-preface]')?.textContent?.replace(/\s+/g, ' ').trim() ?? '',
    items: document.querySelectorAll('.wb-preface-item').length,
    beforeHero: Boolean(document.querySelector('[data-wb-preface]')?.compareDocumentPosition(document.querySelector('.wb-lead')) & Node.DOCUMENT_POSITION_FOLLOWING),
    overflow: document.documentElement.scrollWidth - window.innerWidth,
  }));
  console.log('workbench preface', JSON.stringify({ title: preface.title, items: preface.items, beforeHero: preface.beforeHero, overflow: preface.overflow }));
  if (!preface.visible || preface.items !== 3 || !preface.beforeHero || !preface.title.includes('有证据的内容复盘') ||
      !preface.text.includes('内容增长复盘的业务负责人') || !preface.text.includes('12 周') || !preface.text.includes('768 行') ||
      !preface.text.includes('5 条候选发现') || !preface.text.includes('最近 4 周对比前 4 周') ||
      !preface.text.includes('算清') || !preface.text.includes('核实') || !preface.text.includes('交付') ||
      !preface.text.includes('不替你拍板') || !preface.text.includes('数据留在浏览器里') || preface.overflow > 1) {
    failures.push('workbench preface: the context/role/task/site-capability orientation is incomplete or misplaced');
  }
  await page.locator('[data-wb-preface]').scrollIntoViewIfNeeded();
  await page.waitForTimeout(100);
  await page.screenshot({ path: path.join(outDir, 'workbench-preface.png') });

  // The two secondary entries use the same readable transition instead of snapping.
  await page.goto(`${fileUrl}#/`, { waitUntil: 'load' });
  await page.waitForTimeout(700);
  await page.locator('.home-secondary .entry').first().click();
  await page.waitForTimeout(80);
  const prefilled = await page.evaluate(() => ({
    kind: document.querySelector('.home')?.getAttribute('data-leaving-kind'),
    title: document.querySelector('.home-transition-title')?.textContent ?? '',
    detail: document.querySelector('.home-transition-detail')?.textContent ?? '',
    label: document.querySelector('.home-secondary .entry .entry-label')?.textContent?.replace(/\s+/g, ' ').trim() ?? '',
  }));
  if (prefilled.kind !== 'prefilled' || !prefilled.title.includes('正在打开决策简报') || !prefilled.detail.includes('5 条发现') || !prefilled.label.includes('正在打开决策简报')) {
    failures.push('entry transition: the prefilled-report entry does not share the readable pacing');
  }
  await page.waitForFunction(() => location.hash === '#/report' && Boolean(document.querySelector('.report-topbar')), null, { timeout: 4000 });
  await page.waitForSelector('.home-transition', { state: 'detached', timeout: 2500 });
  await page.goto(`${fileUrl}#/`, { waitUntil: 'load' });
  await page.waitForTimeout(700);
  await page.locator('.home-secondary .entry').nth(1).click();
  await page.waitForTimeout(80);
  const upload = await page.evaluate(() => ({
    kind: document.querySelector('.home')?.getAttribute('data-leaving-kind'),
    title: document.querySelector('.home-transition-title')?.textContent ?? '',
    label: document.querySelectorAll('.home-secondary .entry .entry-label')[1]?.textContent?.replace(/\s+/g, ' ').trim() ?? '',
  }));
  if (upload.kind !== 'upload' || !upload.title.includes('正在打开数据配置') || !upload.label.includes('正在打开数据配置')) {
    failures.push('entry transition: the upload entry does not share the readable pacing');
  }
  await page.waitForFunction(() => location.hash.includes('#/configure?upload=1'), null, { timeout: 4000 });
  await page.waitForSelector('.home-transition', { state: 'detached', timeout: 2500 });
  await context.close();

  const reduced = await newOfflinePage({ width: 1440, height: 900 });
  await reduced.page.emulateMedia({ reducedMotion: 'reduce' });
  await reduced.page.goto(`${fileUrl}#/`, { waitUntil: 'load' });
  await reduced.page.waitForSelector('.entry--primary');
  await reduced.page.locator('.entry--primary').click();
  await reduced.page.waitForFunction(() => location.hash === '#/workbench', null, { timeout: 1500 });
  if ((await reduced.page.locator('.home-transition').count()) !== 0) {
    failures.push('entry transition: reduced-motion still shows the full-screen gate');
  }
  await reduced.context.close();

  const mobile = await newOfflinePage({ width: 390, height: 844 });
  await mobile.page.goto(`${fileUrl}#/workbench`, { waitUntil: 'load' });
  await mobile.page.waitForSelector('[data-wb-preface]');
  await mobile.page.waitForTimeout(350);
  const mobilePreface = await mobile.page.evaluate(() => ({
    overflow: document.documentElement.scrollWidth - window.innerWidth,
    items: document.querySelectorAll('.wb-preface-item').length,
    height: Math.round(document.querySelector('.wb-preface-card')?.getBoundingClientRect().height ?? 0),
  }));
  console.log('workbench preface mobile', JSON.stringify(mobilePreface));
  if (mobilePreface.overflow > 1 || mobilePreface.items !== 3 || mobilePreface.height <= 0) {
    failures.push('workbench preface: the mobile orientation overflows or is incomplete');
  }
  await mobile.page.locator('[data-wb-preface]').scrollIntoViewIfNeeded();
  await mobile.page.waitForTimeout(100);
  await mobile.page.screenshot({ path: path.join(outDir, 'workbench-preface-mobile.png') });
  await mobile.page.goto(`${fileUrl}#/`, { waitUntil: 'load' });
  await mobile.page.waitForTimeout(700);
  await mobile.page.locator('.entry--primary').click();
  await mobile.page.waitForTimeout(420);
  const mobileGate = await mobile.page.evaluate(() => ({
    overflow: document.documentElement.scrollWidth - window.innerWidth,
    title: document.querySelector('.home-transition-title')?.textContent ?? '',
    detail: document.querySelector('.home-transition-detail')?.textContent ?? '',
    phase: document.querySelector('.home-transition')?.getAttribute('data-entry-transition-phase') ?? '',
    destinationMounted: Boolean(document.querySelector('.wb-main')),
  }));
  if (mobileGate.overflow > 1 || !mobileGate.title.includes('正在打开样例工作台') || !mobileGate.detail.includes('768 行') ||
      mobileGate.phase !== 'holding' || !mobileGate.destinationMounted) {
    failures.push('entry transition: the status gate is missing or overflows on mobile');
  }
  await mobile.page.screenshot({ path: path.join(outDir, 'home-transition-hold-mobile.png') });
  await mobile.page.waitForSelector('.home-transition', { state: 'detached', timeout: 2500 });
  await mobile.context.close();
}

// 28. Workspace backup/import/clear and evidence-lineage deep links.
{
  const { context, page } = await newOfflinePage({ width: 1440, height: 1000 });
  await page.goto(`${fileUrl}#/workbench`, { waitUntil: 'load' });
  await page.waitForSelector('.wb-main');
  await page.waitForTimeout(600);
  await page.locator('[data-evidence-bag] > summary').click();
  await page.locator('.workspace-bag-details').first().locator('summary').click();
  await page.waitForTimeout(100);
  const firstLineage = await page.evaluate(() => {
    const insight = document.querySelector('.workspace-bag-details');
    return {
      id: insight?.getAttribute('data-lineage-id') ?? '',
      refs: Array.from(insight?.querySelectorAll('.workspace-bag-ref') ?? []).map((node) => ({
        kind: node.getAttribute('data-lineage-kind'),
        href: node.getAttribute('href'),
        label: node.textContent?.replace(/\s+/g, ' ').trim() ?? '',
      })),
      count: insight?.querySelector('.workspace-bag-refcount')?.getAttribute('data-lineage-count'),
    };
  });
  console.log('lineage base', JSON.stringify(firstLineage));
  if (!firstLineage.id || firstLineage.refs.length < 2 ||
      firstLineage.refs[0]?.kind !== 'brief' ||
      !firstLineage.refs[0].href.startsWith('#/report?focus=report-finding-') ||
      !firstLineage.refs.some((ref) => ref.kind === 'eval' && ref.label.includes('黄金任务')) ||
      firstLineage.count !== String(firstLineage.refs.length)) {
    failures.push('lineage: a selected finding does not show its decision-brief and golden-eval references');
  }
  const findingFocus = firstLineage.refs[0].href.split('focus=')[1];
  await page.locator('.workspace-bag-ref.is-brief').first().click();
  await page.waitForSelector('.report-paper', { timeout: 5000 });
  await page.waitForTimeout(500);
  const briefFocus = await page.evaluate(() => ({
    hash: location.hash,
    active: document.activeElement?.id ?? '',
    exists: Boolean(document.getElementById(decodeURIComponent(location.hash.split('focus=')[1] ?? ''))),
  }));
  if (briefFocus.hash !== `#/report?focus=${findingFocus}` || briefFocus.active !== decodeURIComponent(findingFocus) || !briefFocus.exists) {
    failures.push('lineage: clicking the decision-brief reference did not focus the matching finding section');
  }

  // Generate a PRD so the same finding now has section-level PRD references.
  await page.goto(`${fileUrl}#/prd`, { waitUntil: 'load' });
  await page.waitForSelector('[data-prd-page]');
  await page.locator('[data-prd-input="productName"]').fill('证据引用验证');
  await page.locator('[data-prd-generate]').click();
  await page.waitForSelector('[data-prd-draft]');
  await page.goto(`${fileUrl}#/workbench`, { waitUntil: 'load' });
  await page.waitForSelector('.wb-main');
  await page.waitForTimeout(500);
  await page.locator('[data-evidence-bag] > summary').click();
  const lineageDetails = page.locator(`.workspace-bag-details[data-lineage-id="${firstLineage.id}"]`);
  await lineageDetails.locator('summary').click();
  await page.waitForTimeout(100);
  const prdLineage = await lineageDetails.locator('.workspace-bag-ref.is-prd').first().evaluate((node) => ({
    href: node.getAttribute('href'),
    label: node.textContent?.replace(/\s+/g, ' ').trim() ?? '',
  }));
  console.log('lineage prd', JSON.stringify(prdLineage));
  if (!prdLineage.href.startsWith('#/prd?focus=prd-section-') || !prdLineage.label.includes('PRD')) {
    failures.push('lineage: generated PRD section references are missing');
  }
  const prdFocus = prdLineage.href.split('focus=')[1];
  await lineageDetails.locator('.workspace-bag-ref.is-prd').first().click();
  await page.waitForSelector('[data-prd-draft]', { timeout: 5000 });
  await page.waitForTimeout(500);
  const prdFocusRead = await page.evaluate(() => ({
    hash: location.hash,
    active: document.activeElement?.id ?? '',
  }));
  if (prdFocusRead.hash !== `#/prd?focus=${prdFocus}` || prdFocusRead.active !== decodeURIComponent(prdFocus)) {
    failures.push('lineage: clicking the PRD reference did not focus the matching PRD section');
  }

  // A negative rating records which insights appeared in the result. The
  // regression case keeps those ids, and the evidence bag links back to it.
  await page.goto(`${fileUrl}#/workbench`, { waitUntil: 'load' });
  await page.waitForSelector('.wb-main');
  await page.waitForTimeout(550);
  await page.locator('[data-agent-open]').click();
  await page.waitForSelector('.agent-drawer');
  await page.locator('[data-agent-tab="suggest"]').click();
  await page.waitForSelector('[data-agent-task="suggest"]', { timeout: 5000 });
  await page.waitForTimeout(160);
  await page.locator('[data-agent-rate="insufficient"]').click();
  await page.waitForTimeout(120);
  const feedbackWithEvidence = await page.evaluate(() => JSON.parse(localStorage.getItem('corollary:agent-feedback') ?? '[]')[0]);
  if (!Array.isArray(feedbackWithEvidence?.sourceEvidenceIds) || feedbackWithEvidence.sourceEvidenceIds.length === 0) {
    failures.push('lineage: a negative rating did not capture the insights cited by the rated result');
  }
  await page.goto(`${fileUrl}#/eval`, { waitUntil: 'load' });
  await page.waitForSelector('[data-eval-page]');
  await page.waitForTimeout(250);
  await page.locator('[data-feedback-regression]').first().click();
  await page.waitForSelector('[data-eval-regression-editor]');
  const evidenceNote = await page.locator('[data-regression-evidence]').getAttribute('data-regression-evidence');
  await page.locator('[data-regression-save]').click();
  await page.waitForTimeout(200);
  const customCase = await page.evaluate(() => JSON.parse(localStorage.getItem('corollary:eval-custom-cases') ?? '[]')[0]);
  console.log('lineage regression evidence', JSON.stringify({ feedback: feedbackWithEvidence?.sourceEvidenceIds?.length, editor: evidenceNote, saved: customCase?.evidenceIds?.length }));
  if (!Array.isArray(customCase?.evidenceIds) || customCase.evidenceIds.length === 0 || evidenceNote !== String(customCase.evidenceIds.length)) {
    failures.push('lineage: a feedback-derived regression case did not keep the cited evidence ids');
  }
  await page.locator('[data-eval-run="rule"]').click();
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('corollary:eval-runs') ?? '[]').length === 1 && !document.querySelector('[data-eval-progress]'), null, { timeout: 30000 });
  await page.waitForTimeout(200);
  await page.goto(`${fileUrl}#/workbench`, { waitUntil: 'load' });
  await page.waitForSelector('.wb-main');
  await page.waitForTimeout(500);
  await page.locator('[data-evidence-bag] > summary').click();
  const linkedInsightId = customCase.evidenceIds[0];
  const linkedDetails = page.locator(`.workspace-bag-details[data-lineage-id="${linkedInsightId}"]`);
  await linkedDetails.locator('summary').click();
  await page.waitForTimeout(120);
  const regressionRef = linkedDetails.locator('.workspace-bag-ref.is-feedback').first();
  const feedbackRefCount = await linkedDetails.locator('.workspace-bag-ref.is-feedback').count();
  if (feedbackRefCount < 1) failures.push('lineage: the evidence bag does not link to the feedback-derived regression case');
  await regressionRef.click();
  await page.waitForSelector('[data-eval-page]', { timeout: 5000 });
  await page.waitForTimeout(500);
  const regressionFocus = await page.evaluate(() => ({
    hash: location.hash,
    active: document.activeElement?.id ?? '',
  }));
  if (regressionFocus.hash !== `#/eval?focus=eval-regression-${customCase.id}` || regressionFocus.active !== `eval-regression-${customCase.id}`) {
    failures.push('lineage: clicking the regression reference did not focus the matching regression case');
  }

  // End-to-end workspace export -> clear -> import, with a fake key present to
  // prove the credential scope is excluded and survives.
  await page.evaluate(() => {
    localStorage.setItem('corollary:agent-settings', JSON.stringify({
      provider: 'zhipu', baseUrl: 'https://open.bigmodel.cn/api/paas/v4', model: 'glm-4-flash', apiKey: 'sk-qa-backup-secret',
    }));
  });
  await page.locator('[data-workspace-backup] > summary').click();
  const [backupDownload] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('[data-workspace-backup-export]').click(),
  ]);
  const backupPath = await backupDownload.path();
  const backupText = fs.readFileSync(backupPath, 'utf8');
  const backup = JSON.parse(backupText);
  const backupKeys = Object.keys(backup.data ?? {});
  const backupCounts = {
    evalRuns: backup.data?.evalRuns ? JSON.parse(backup.data.evalRuns).length : 0,
    feedback: backup.data?.agentFeedback ? JSON.parse(backup.data.agentFeedback).length : 0,
    customEvalCases: backup.data?.customEvalCases ? JSON.parse(backup.data.customEvalCases).length : 0,
  };
  console.log('workspace backup export', JSON.stringify({ name: backupDownload.suggestedFilename(), format: backup.format, keys: backupKeys, counts: backupCounts, hasApiKey: backupText.includes('sk-qa-backup-secret') }));
  if (backup.format !== 'corollary-workspace-backup' || backup.version !== 1 ||
      !backupKeys.includes('prdDraft') || !backupKeys.includes('prdForm') || !backupKeys.includes('evalRuns') ||
      !backupKeys.includes('agentFeedback') || !backupKeys.includes('customEvalCases') ||
      backupCounts.evalRuns !== 1 || backupCounts.feedback !== 1 || backupCounts.customEvalCases !== 1 ||
      backupText.includes('sk-qa-backup-secret')) {
    failures.push('workspace backup: export does not include the expected workspace data or leaked the agent settings');
  }
  await page.once('dialog', (dialog) => dialog.accept());
  await Promise.all([
    page.waitForEvent('load'),
    page.locator('[data-workspace-backup-clear]').click(),
  ]);
  await page.waitForSelector('[data-eval-page]', { timeout: 5000 });
  await page.waitForTimeout(250);
  const afterClear = await page.evaluate(() => ({
    prd: localStorage.getItem('corollary:prd-draft'),
    evalRuns: localStorage.getItem('corollary:eval-runs'),
    feedback: localStorage.getItem('corollary:agent-feedback'),
    custom: localStorage.getItem('corollary:eval-custom-cases'),
    keyPreserved: JSON.parse(localStorage.getItem('corollary:agent-settings') ?? '{}').apiKey === 'sk-qa-backup-secret',
  }));
  console.log('workspace backup clear', JSON.stringify({ cleared: !afterClear.prd && !afterClear.evalRuns && !afterClear.feedback && !afterClear.custom, keyPreserved: afterClear.keyPreserved }));
  if (afterClear.prd || afterClear.evalRuns || afterClear.feedback || afterClear.custom || !afterClear.keyPreserved) {
    failures.push('workspace backup: clear did not remove exactly the workspace keys or touched the key settings');
  }
  await page.locator('[data-workspace-backup] > summary').click();
  page.once('dialog', (dialog) => dialog.accept());
  await Promise.all([
    page.waitForEvent('load'),
    page.locator('[data-workspace-backup-file]').setInputFiles(backupPath),
  ]);
  await page.waitForSelector('[data-eval-page]', { timeout: 5000 });
  await page.waitForTimeout(300);
  const afterImport = await page.evaluate(() => ({
    prd: Boolean(localStorage.getItem('corollary:prd-draft')),
    evalRuns: JSON.parse(localStorage.getItem('corollary:eval-runs') ?? '[]').length,
    feedback: JSON.parse(localStorage.getItem('corollary:agent-feedback') ?? '[]').length,
    custom: JSON.parse(localStorage.getItem('corollary:eval-custom-cases') ?? '[]').length,
    keyPreserved: JSON.parse(localStorage.getItem('corollary:agent-settings') ?? '{}').apiKey === 'sk-qa-backup-secret',
  }));
  console.log('workspace backup import', JSON.stringify(afterImport));
  if (!afterImport.prd || afterImport.evalRuns !== 1 || afterImport.feedback !== 1 || afterImport.custom !== 1 || !afterImport.keyPreserved) {
    failures.push('workspace backup: import did not restore the workspace data or overwrote the key settings');
  }
  await page.locator('[data-workspace-backup] > summary').click();
  await page.locator('[data-workspace-backup-file]').setInputFiles({ name: 'bad-backup.json', mimeType: 'application/json', buffer: Buffer.from('{"nope":1}') });
  await page.waitForTimeout(180);
  const invalidMsg = await page.locator('[data-workspace-backup-error]').innerText();
  console.log('workspace backup invalid', invalidMsg);
  if (!invalidMsg.includes('不是有效的 Corollary 工作区备份')) failures.push('workspace backup: invalid files do not show a safe error');
  await context.close();
}

console.log('external requests', external.length ? external : 'none');
console.log('requests', requests.length);
console.log('console errors', consoleErrors.length ? consoleErrors : 'none');
console.log('failures', failures.length ? failures : 'none');
await browser.close();
if (failures.length) process.exitCode = 1;
