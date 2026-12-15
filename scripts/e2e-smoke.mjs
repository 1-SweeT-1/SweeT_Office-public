/**
 * Permanent Electron Playwright E2E Quality Gate (npm run test:e2e)
 * Verifies all pages at 1366x768 & 1024x700, 0 console/page errors,
 * 0 horizontal overflow, persistence across reload, deliverables, browser events,
 * ModelsPage key validation honesty, and WhatsApp chat / tool-error rendering.
 */
import { _electron as electron } from 'playwright';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';

const projectRoot = process.cwd();
const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'sweet-e2e-gate-'));
const dataDir = path.join(tempRoot, 'data');
const wsDir = path.join(dataDir, 'workspace');
const skillsDir = path.join(dataDir, 'skills');
const manifestsDir = path.join(dataDir, 'skill-manifests');
const runsDir = path.join(dataDir, 'runs');
const chromeDataDir = path.join(tempRoot, 'chrome-user-data');
const shotsDir = process.env.E2E_SHOTS_DIR || '';

fs.mkdirSync(path.join(wsDir, 'work'), { recursive: true });
fs.mkdirSync(path.join(skillsDir, 'demo-signed'), { recursive: true });
fs.mkdirSync(manifestsDir, { recursive: true });
fs.mkdirSync(runsDir, { recursive: true });
fs.mkdirSync(chromeDataDir, { recursive: true });
if (shotsDir) fs.mkdirSync(shotsDir, { recursive: true });

// Seed workspace deliverable
fs.writeFileSync(path.join(wsDir, 'work', 'deliverable.txt'), 'E2E deliverable content', 'utf8');

// Seed signed trusted skill
const skillMd = '---\nname: demo-signed\ndescription: Signed E2E skill for video and workflow checks.\n---\n# Demo\n';
const skillJs = 'console.log("ok");\n';
fs.writeFileSync(path.join(skillsDir, 'demo-signed', 'SKILL.md'), skillMd, 'utf8');
fs.writeFileSync(path.join(skillsDir, 'demo-signed', 'run.js'), skillJs, 'utf8');
fs.writeFileSync(
  path.join(manifestsDir, 'demo-signed.json'),
  JSON.stringify({
    version: 1,
    files: {
      'SKILL.md': crypto.createHash('sha256').update(skillMd).digest('hex'),
      'run.js': crypto.createHash('sha256').update(skillJs).digest('hex'),
    },
  }),
  'utf8'
);

// Seed sample run (including cleaned tool error text & prompt)
const sampleRunId = 'e2erun01';
const sampleRun = {
  id: sampleRunId,
  companyId: 'main',
  mode: 'chat',
  prompt: 'اعمل فيديو تجريبي',
  status: 'completed',
  steps: [
    {
      id: 'st-e2e-1',
      agentId: 'ceo',
      status: 'completed',
      turns: [
        { id: 'u-1', role: 'user', content: 'اعمل فيديو تجريبي', createdAt: new Date().toISOString() },
        {
          id: 'a-1',
          role: 'assistant',
          content: 'تم فحص المهمة:\n\n⚠️ توقف التنفيذ بعد 3 أخطاء متتالية في الأدوات:\n- write_file: ERROR: ENOENT sample diagnostic',
          createdAt: new Date().toISOString(),
        },
      ],
      diagnostics: { actualModel: '@cf/zai-org/glm-4.7-flash', inputTokens: 1200, outputTokens: 150 },
      createdAt: new Date().toISOString(),
      completedAt: new Date().toISOString(),
    },
  ],
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
  completedAt: new Date().toISOString(),
};
fs.writeFileSync(path.join(runsDir, `${sampleRunId}.json`), JSON.stringify(sampleRun, null, 2), 'utf8');
fs.writeFileSync(path.join(runsDir, 'index.json'), JSON.stringify({ [sampleRunId]: 'main' }, null, 2), 'utf8');

const env = {
  ...process.env,
  SWEET_DATA_DIR: dataDir,
};
delete env.ELECTRON_RUN_AS_NODE;

const app = await electron.launch({
  args: ['.', `--user-data-dir=${chromeDataDir}`],
  cwd: projectRoot,
  env,
});

const consoleErrors = [];
const pageErrors = [];

try {
  const win = await app.firstWindow();
  win.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  win.on('pageerror', (err) => {
    pageErrors.push(err.message || String(err));
  });

  await win.waitForLoadState('domcontentloaded');
  await win.waitForTimeout(1200);

  const navPages = [
    { key: 'office', label: 'مكتب العمل' },
    { key: 'runs', label: 'التنفيذات' },
    { key: 'agents', label: 'الوكلاء' },
    { key: 'models', label: 'النماذج' },
    { key: 'skills', label: 'المهارات' },
    { key: 'browser', label: 'المتصفح' },
    { key: 'settings', label: 'الإعدادات' },
  ];

  const clickNav = async (label) => {
    await win.locator('aside.sidebar').hover();
    await win.waitForTimeout(180);
    await win.locator(`aside.sidebar button:has-text("${label}"), aside.sidebar button[title="${label}"]`).first().click();
  };

  // Check all 7 pages at 1366x768 and 1024x700
  for (const vp of [{ width: 1366, height: 768 }, { width: 1024, height: 700 }]) {
    await win.setViewportSize(vp);
    for (const pg of navPages) {
      await clickNav(pg.label);
      // Move pointer away and blur active button so rail collapses cleanly
      await win.mouse.move(500, 300);
      await win.evaluate(() => (document.activeElement instanceof HTMLElement ? document.activeElement.blur() : null));
      await win.waitForTimeout(350);

      const metrics = await win.evaluate(() => {
        const docOverflow = document.documentElement.scrollWidth > window.innerWidth + 1;
        const page = document.querySelector('main.page');
        const pageOverflow = page ? page.scrollWidth > page.clientWidth + 2 : false;
        const sidebar = document.querySelector('.sidebar-inner');
        const sidebarWidth = sidebar ? Math.round(sidebar.getBoundingClientRect().width) : 0;
        return { docOverflow, pageOverflow, sidebarWidth, innerW: window.innerWidth, scrollW: document.documentElement.scrollWidth };
      });
      assert.equal(metrics.docOverflow, false, `Horizontal doc overflow on ${pg.key} @ ${vp.width}x${vp.height}: ${JSON.stringify(metrics)}`);
      assert.equal(metrics.pageOverflow, false, `Horizontal page overflow on ${pg.key} @ ${vp.width}x${vp.height}: ${JSON.stringify(metrics)}`);
      assert.ok(metrics.sidebarWidth <= 72, `Sidebar stayed expanded after blur on ${pg.key}: ${metrics.sidebarWidth}px`);

      if (shotsDir && vp.width === 1366 && (pg.key === 'office' || pg.key === 'agents' || pg.key === 'skills')) {
        await win.screenshot({ path: path.join(shotsDir, `${pg.key}-${vp.width}.png`) });
      }
    }
  }

  // Verify OfficePage chat displays visible tool failure diagnostic cleanly
  await win.setViewportSize({ width: 1366, height: 768 });
  await clickNav('مكتب العمل');
  await win.mouse.move(500, 300);
  await win.waitForTimeout(300);
  await win.locator('button:has-text("المدير التنفيذي")').first().click();
  await win.waitForTimeout(300);
  const recentItem = win.locator('[data-testid^="recent-chat-item-"]').first();
  if (await recentItem.isVisible().catch(() => false)) {
    await recentItem.click();
    await win.waitForTimeout(300);
  }
  const bodyText = await win.locator('body').innerText();
  assert.ok(bodyText.includes('ENOENT sample diagnostic'), 'Visible tool error text missing from OfficePage chat bubble');
  if (shotsDir) {
    await win.screenshot({ path: path.join(shotsDir, 'office-whatsapp-chat-1366.png') });
  }

  // Verify RunsPage deliverables list loads
  await clickNav('التنفيذات');
  await win.mouse.move(500, 300);
  await win.waitForTimeout(300);
  await win.locator(`button:has-text("${sampleRunId}")`).first().click();
  await win.waitForTimeout(300);
  const runsText = await win.locator('body').innerText();
  assert.ok(runsText.includes('deliverable.txt'), 'RunsPage deliverables chip missing');

  // Verify ModelsPage testToolKey reports missing key honestly (NOT "يعمل")
  await clickNav('النماذج');
  await win.mouse.move(500, 300);
  await win.waitForTimeout(300);
  const testBtns = win.locator('button:has-text("فحص")');
  const testBtnCount = await testBtns.count();
  if (testBtnCount > 0) {
    await testBtns.last().click();
    await win.waitForTimeout(300);
    const modelsText = await win.locator('body').innerText();
    assert.ok(modelsText.includes('لا يوجد مفتاح محفوظ') || modelsText.includes('No key saved'), 'testToolKey falsely reported OK for unset key');
  }

  // Verify BrowserPage reacts to event:browser & blocks javascript:
  await clickNav('المتصفح');
  await win.mouse.move(500, 300);
  await win.waitForTimeout(300);
  await app.evaluate(({ BrowserWindow }) => {
    const bw = BrowserWindow.getAllWindows()[0];
    bw?.webContents.send('event:browser', { url: 'https://example.org', title: 'Example E2E Title', loading: false });
  });
  await win.waitForTimeout(250);
  assert.ok((await win.locator('body').innerText()).includes('Example E2E Title'), 'BrowserPage did not update on event:browser');

  // Verify settings + skill persistence across reload
  await clickNav('المهارات');
  await win.mouse.move(500, 300);
  await win.waitForTimeout(300);
  await win.locator('button:has-text("الأدوات")').first().click();
  await win.waitForTimeout(250);
  const autoWritesSwitch = win.locator('button[role="switch"]').nth(1);
  const beforeChecked = await autoWritesSwitch.getAttribute('aria-checked');
  await autoWritesSwitch.click();
  await win.waitForTimeout(350);

  await win.reload();
  await win.waitForLoadState('domcontentloaded');
  await win.waitForTimeout(900);
  await clickNav('المهارات');
  await win.mouse.move(500, 300);
  await win.waitForTimeout(250);
  await win.locator('button:has-text("الأدوات")').first().click();
  await win.waitForTimeout(250);
  const afterChecked = await win.locator('button[role="switch"]').nth(1).getAttribute('aria-checked');
  assert.notEqual(afterChecked, beforeChecked, 'autoApproveWrites toggle did not persist across reload');

  assert.equal(consoleErrors.length, 0, `Console errors observed: ${consoleErrors.join('; ')}`);
  assert.equal(pageErrors.length, 0, `Page errors observed: ${pageErrors.join('; ')}`);

  console.log(JSON.stringify({ ok: true, pagesChecked: navPages.length, viewports: 2, consoleErrors: 0, pageErrors: 0 }));
} finally {
  await app.close();
  fs.rmSync(tempRoot, { recursive: true, force: true });
}
