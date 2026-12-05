import { _electron as electron } from 'playwright';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

async function findMainWindow(electronApp, timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    for (const win of electronApp.windows()) {
      if (win.url().includes('index.html')) {
        return win;
      }
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  const first = await electronApp.firstWindow();
  return first;
}

async function main() {
  const checks = [];
  const consoleErrors = [];
  const pageErrors = [];
  let electronApp;

  const record = (name, ok, detail = '') => {
    checks.push({ name, ok: Boolean(ok), detail });
  };

  try {
    electronApp = await electron.launch({
      args: ['out/main/index.js'],
      cwd: rootDir,
    });

    const page = await findMainWindow(electronApp);
    await page.waitForLoadState('domcontentloaded');

    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      }
    });
    page.on('pageerror', (err) => {
      pageErrors.push(String(err));
    });

    // Wait for React root & sidebar to render
    await page.waitForSelector('.nav-item', { timeout: 10000 });
    record('window-loaded', page.url().includes('index.html'), page.url());

    // 1. TitleBar lang & theme toggles
    const initialTitle = (await page.locator('.titlebar__title').textContent())?.trim() || '';
    const initialTheme = await page.evaluate(() => document.documentElement.getAttribute('data-theme'));

    await page.locator('.lang-toggle').click();
    await page.waitForTimeout(150);
    const toggledTitle = (await page.locator('.titlebar__title').textContent())?.trim() || '';
    const langChanged = toggledTitle !== initialTitle;

    // Ensure English mode for predictable assertions, or toggle back if it started in English
    if (toggledTitle !== 'Office') {
      await page.locator('.lang-toggle').click();
      await page.waitForTimeout(150);
    }
    const afterLangTitle = (await page.locator('.titlebar__title').textContent())?.trim() || '';

    await page.locator('.theme-toggle').click();
    await page.waitForTimeout(150);
    const toggledTheme = await page.evaluate(() => document.documentElement.getAttribute('data-theme'));
    const themeChanged = toggledTheme !== initialTheme;
    // Toggle theme back
    await page.locator('.theme-toggle').click();
    await page.waitForTimeout(150);

    record(
      'titlebar-toggles',
      langChanged && themeChanged,
      `lang: "${initialTitle}" -> "${toggledTitle}" (now "${afterLangTitle}"), theme: "${initialTheme}" -> "${toggledTheme}"`
    );

    // 2. All 7 sidebar tabs
    const tabs = page.locator('.nav-item');
    const tabCount = await tabs.count();
    const tabTitles = [];
    for (let i = 0; i < tabCount; i++) {
      await tabs.nth(i).click();
      await page.waitForTimeout(150);
      const title = (await page.locator('.titlebar__title').textContent())?.trim() || '';
      tabTitles.push(title);
    }
    record(
      'sidebar-7-tabs',
      tabCount === 7 && tabTitles.every((t) => t.length > 0),
      `count=${tabCount}, titles=[${tabTitles.join(', ')}]`
    );

    // 3. OfficePage prompt & start button
    await tabs.nth(0).click();
    await page.waitForTimeout(150);
    const promptBox = page.locator('textarea.input');
    const startBtn = page.locator('button', { hasText: /Start Run|بدء التنفيذ/ });
    const disabledWhenEmpty = await startBtn.isDisabled();
    await promptBox.fill('E2E smoke check prompt');
    const enabledWhenFilled = !(await startBtn.isDisabled());
    await promptBox.fill('');
    record(
      'office-prompt-start',
      disabledWhenEmpty && enabledWhenFilled,
      `disabledWhenEmpty=${disabledWhenEmpty}, enabledWhenFilled=${enabledWhenFilled}`
    );

    // 4. ModelsPage + policy + Ollama preset + cleanup
    await tabs.nth(3).click();
    await page.waitForTimeout(150);
    const policyVisible = await page.locator('.policy-row .segmented button').first().isVisible();
    const ollamaBtn = page.locator('button.preset', { hasText: 'Ollama' }).first();
    await ollamaBtn.click();
    await page.waitForTimeout(250);
    const ollamaVisible = await page.locator('.card.provider', { hasText: 'Ollama' }).first().isVisible();
    // Cleanup Ollama provider from store & main process
    await page.evaluate(async () => {
      if (window.api?.removeProvider) {
        await window.api.removeProvider('ollama');
      }
    });
    await page.waitForTimeout(150);
    record('models-ollama-cleanup', policyVisible && ollamaVisible, `policyVisible=${policyVisible}, ollamaVisible=${ollamaVisible}`);

    // 5. SkillsPage real skills loading
    await tabs.nth(4).click();
    await page.waitForFunction(
      () => {
        const text = document.body.innerText || '';
        const match = text.match(/(?:Installed Skills|Skills count|مهارات مثبتة|عدد المهارات):\s*(\d+)/);
        return match && Number(match[1]) > 0;
      },
      { timeout: 10000 }
    );
    const skillsText = await page.locator('main.page').innerText();
    const skillsMatch = skillsText.match(/(?:Installed Skills|Skills count|مهارات مثبتة|عدد المهارات):\s*(\d+)/);
    const skillsCount = skillsMatch ? Number(skillsMatch[1]) : 0;
    record('skills-real-loading', skillsCount > 0, `skillsCount=${skillsCount}`);

    // 6. BrowserPage Go button
    await tabs.nth(5).click();
    await page.waitForTimeout(200);
    const urlInput = page.locator('input[type="text"].input');
    await urlInput.fill('about:blank');
    const goBtn = page.locator('button', { hasText: /^(Go|فتح)$/ });
    await goBtn.click();
    await page.waitForTimeout(300);
    const goBtnVisible = await goBtn.isVisible();
    record('browser-go-button', goBtnVisible, `urlInputValue=${await urlInput.inputValue()}`);

    // 7. SettingsPage
    await tabs.nth(6).click();
    await page.waitForTimeout(200);
    const settingsHeading = await page.locator('main.page h2').first().textContent();
    const settingsRendered = Boolean(settingsHeading && /Settings|الإعدادات/.test(settingsHeading));
    record('settings-page', settingsRendered, `heading="${settingsHeading?.trim() || ''}"`);

    // Restore initial language if changed
    const currentTitle = (await page.locator('.titlebar__title').textContent())?.trim() || '';
    if (initialTitle === 'مكتبة العمل' && currentTitle === 'Settings') {
      await page.locator('.lang-toggle').click();
    }
  } catch (err) {
    record('unhandled-exception', false, String(err));
  } finally {
    if (electronApp) {
      await electronApp.close();
    }
  }

  const allChecksOk = checks.length > 0 && checks.every((c) => c.ok);
  const passed = allChecksOk && consoleErrors.length === 0 && pageErrors.length === 0;

  console.log(
    JSON.stringify(
      {
        passed,
        checks,
        consoleErrors,
        pageErrors,
      },
      null,
      2
    )
  );

  process.exit(passed ? 0 : 1);
}

main();
