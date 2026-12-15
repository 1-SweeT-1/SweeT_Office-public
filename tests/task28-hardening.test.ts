import { describe, it, expect } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import {
  executeToolCallForTest,
  verifyClaimedDeliverables,
  stripRawToolCallLeak,
} from '../src/main/engine';

describe('Task 28: Runtime CEO Guard, Disk Deliverable Verifier & Raw <tool_call> Leak Guard', () => {
  it('blocks write_file and run_skill_script on ceo at runtime while allowing get_datetime', async () => {
    const tmp = mkdtempSync(join(tmpdir(), 'sweet-t28-ceo-'));
    try {
      const state = {
        agents: [{ id: 'ceo', role: 'lead', name: 'CEO', tools: ['delegate_task', 'list_files', 'read_file', 'read_skill', 'get_datetime'] }],
        settings: { workspaceDir: tmp, language: 'ar' },
      };

      const writeRes = await executeToolCallForTest(
        { id: 'c1', type: 'function', function: { name: 'write_file', arguments: JSON.stringify({ path: 'hack.txt', content: 'no' }) } },
        { runId: 'r-ceo', agentId: 'ceo', companyId: 'main', state, secrets: [] }
      );
      expect(writeRes.ok).toBe(false);
      expect(writeRes.output).toContain('not allowed for the orchestrator');

      const scriptRes = await executeToolCallForTest(
        { id: 'c2', type: 'function', function: { name: 'run_skill_script', arguments: JSON.stringify({ skillName: 'ffmpeg-skill', scriptName: 'scripts/a.py' }) } },
        { runId: 'r-ceo', agentId: 'ceo', companyId: 'main', state, secrets: [] }
      );
      expect(scriptRes.ok).toBe(false);
      expect(scriptRes.output).toContain('not allowed for the orchestrator');

      const dtRes = await executeToolCallForTest(
        { id: 'c3', type: 'function', function: { name: 'get_datetime', arguments: '{}' } },
        { runId: 'r-ceo', agentId: 'ceo', companyId: 'main', state, secrets: [] }
      );
      expect(dtRes.ok).toBe(true);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('rejects tools listed in settings.disabledTools at runtime', async () => {
    const tmp = mkdtempSync(join(tmpdir(), 'sweet-t28-dis-'));
    try {
      const state = {
        agents: [{ id: 'engineer', role: 'specialist', name: 'Engineer' }],
        settings: { workspaceDir: tmp, disabledTools: ['write_file'] },
      };
      const res = await executeToolCallForTest(
        { id: 'c1', type: 'function', function: { name: 'write_file', arguments: JSON.stringify({ path: 'a.txt', content: 'hi' }) } },
        { runId: 'r-dis', agentId: 'engineer', companyId: 'main', state, secrets: [] }
      );
      expect(res.ok).toBe(false);
      expect(res.output).toContain('disabled in settings');
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('verifyClaimedDeliverables flags missing claimed deliverables, passes real non-empty files, and ignores URLs/skills', () => {
    const tmp = mkdtempSync(join(tmpdir(), 'sweet-t28-disk-'));
    try {
      mkdirSync(join(tmp, 'work'), { recursive: true });
      writeFileSync(join(tmp, 'work', 'real_cover.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47]));
      writeFileSync(join(tmp, 'work', 'empty.mp4'), Buffer.alloc(0));

      const reply = [
        'تم إنجاز الفيديو!',
        'الملف النهائي: `work/euro_cup_final.mp4`',
        'والغلاف: `work/real_cover.png`',
        'ملف فاضي: `work/empty.mp4`',
        'مرجع مهارة: `skills/goharyai-core/sample.mp4`',
        'رابط: https://example.com/demo.mp4',
      ].join('\n');

      const check = verifyClaimedDeliverables(reply, tmp);
      expect(check.verified).toContain('work/real_cover.png');
      expect(check.missing).toContain('work/euro_cup_final.mp4');
      expect(check.missing).toContain('work/empty.mp4');
      expect(check.claimed).not.toContain('skills/goharyai-core/sample.mp4');
      expect(check.claimed.some((c) => c.includes('example.com'))).toBe(false);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('stripRawToolCallLeak removes raw XML tool_call blocks and adds a clear model warning', () => {
    const raw = 'جاري التنفيذ\n<tool_call>write_file<arg_key>path</arg_key></tool_call>';
    const resAr = stripRawToolCallLeak(raw, 'poolside/laguna-xs-2.1', true);
    expect(resAr.leaked).toBe(true);
    expect(resAr.text).not.toContain('<tool_call>');
    expect(resAr.text).toContain('poolside/laguna-xs-2.1');
    expect(resAr.text).toContain('Tool Calling');

    const clean = stripRawToolCallLeak('تم التنفيذ بنجاح', 'gemini-2.5-flash', true);
    expect(clean.leaked).toBe(false);
    expect(clean.text).toBe('تم التنفيذ بنجاح');
  });
});
