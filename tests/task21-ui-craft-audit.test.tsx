import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';

const root = join(__dirname, '..', 'src', 'renderer');

describe('Task 21 UI Craft Audit: 22 Anti-AI-Slop Engineering Rules', () => {
  it('enforces meta + Open Graph tags in index.html', () => {
    const html = readFileSync(join(root, 'index.html'), 'utf8');
    expect(html).toContain('name="description"');
    expect(html).toContain('property="og:title"');
    expect(html).toContain('property="og:description"');
    expect(html).toContain('property="og:image"');
  });

  it('enforces GPU transform switches, hue-tinted surfaces/shadows, slashed-zero code, hanging quotes, dvh viewports, and isolation in styles.css', () => {
    const css = readFileSync(join(root, 'src', 'styles.css'), 'utf8');

    // Rule 4 & 16: Hue-tinted dark neutrals and tinted shadows (no pure black 0 0 0 shadow in menu)
    expect(css).not.toContain('box-shadow: 0 12px 32px rgb(0 0 0 / 0.28)');
    expect(css).not.toContain('--bg: #1b1d20;');

    // Rule 7 & 20: Slashed zero + tabular-nums on mono/code
    expect(css).toContain('slashed-zero tabular-nums');

    // Rule 8: Group fade / isolation on overlapping/transitioning chrome
    expect(css).toContain('isolation: isolate;');

    // Rule 3: Switch thumb transitions transform (GPU) not inset-inline-start
    expect(css).not.toContain('transition: inset-inline-start var(--base) var(--ease);');

    // Rule 15: Uses dvh/svh rather than raw vh viewport lock
    expect(css).not.toContain('height: 72vh;');
    expect(css).not.toContain('max-height: 60vh;');
    expect(css).not.toContain('min(86vh, 900px)');

    // Rule 17: Hanging punctuation on blockquotes
    expect(css).toContain('hanging-punctuation: first last;');
  });

  it('eliminates hardcoded #fff / undefined tokens / raw 100vh in renderer TSX pages', () => {
    const skills = readFileSync(join(root, 'src', 'pages', 'SkillsPage.tsx'), 'utf8');
    const office = readFileSync(join(root, 'src', 'pages', 'OfficePage.tsx'), 'utf8');
    const browser = readFileSync(join(root, 'src', 'pages', 'BrowserPage.tsx'), 'utf8');
    const app = readFileSync(join(root, 'src', 'App.tsx'), 'utf8');

    expect(skills).not.toContain("background: '#fff'");
    expect(office).not.toContain('#0f1011');
    expect(office).not.toContain('--ok, #4ade80');
    expect(office).not.toContain('100vh');
    expect(browser).not.toContain('100vh');
    expect(app).not.toContain('100vh');
  });
});
