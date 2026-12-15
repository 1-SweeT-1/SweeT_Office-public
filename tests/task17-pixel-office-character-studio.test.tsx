// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { findOfficePath, getAgentSeat, isCellBlocked } from '../src/renderer/src/components/officePathfinding';
import { resolveWalkDirection, parseDesignerTraitsFromPrompt } from '../src/renderer/src/components/characterSprites';
import { Office3DModal } from '../src/renderer/src/components/Office3DModal';
import AgentsPage from '../src/renderer/src/pages/AgentsPage';
import { useAppStore } from '../src/renderer/src/store/appStore';

describe('Task 17: Pixel-Art Office, A* Pathfinding, 3-Pose Sprites, Unlimited Agents & Character Studio', () => {
  beforeEach(() => {
    (globalThis as any).window = Object.assign((globalThis as any).window || {}, {
      api: {
        benchAgent: vi.fn(async () => ({
          ok: true,
          value: {
            designerResult: {
              reply: 'تم تصميم الشخصية بالأشكال الثلاثة جاهزة للمراجعة',
              appearance: {
                hairColor: '#eab308',
                shirtColor: '#ef4444',
                jacketColor: '#1f2937',
                skinTone: '#e5b88f',
                accessory: 'glasses',
              },
            },
          },
        })),
        saveAgent: vi.fn(async (a: any) => ({ ok: true, value: a })),
        listRuns: vi.fn(async () => ({ ok: true, value: [] })),
      },
    });
    useAppStore.setState({
      activePage: 'agents',
      lang: 'ar',
      roles: [{ id: 'assistant', name: { ar: 'مساعد', en: 'Assistant' } }] as any,
      departments: [],
      companies: [{ id: 'main', name: { ar: 'الشركة', en: 'Main' }, departments: [] }] as any,
      activeCompany: { id: 'main', name: { ar: 'الشركة', en: 'Main' }, departments: [] } as any,
      providers: [
        { id: 'freellmapi', name: 'FreeLLMAPI', isEnabled: true, defaultModel: 'gemini-2.5-flash', models: ['gemini-2.5-flash', 'gpt-4o'] },
      ] as any,
      agents: [
        { id: 'ceo', name: { ar: 'المدير التنفيذي', en: 'CEO' }, roleId: 'assistant', providerId: 'freellmapi', model: 'gemini-2.5-flash' } as any,
      ],
      saveAgent: vi.fn(async (a: any) => {
        useAppStore.setState((s) => ({
          agents: s.agents.some((x) => x.id === a.id) ? s.agents.map((x) => (x.id === a.id ? a : x)) : [...s.agents, a],
        }));
      }),
    } as any);
  });

  it('1. findOfficePath routes through open doorways without cutting through solid walls', () => {
    const start = getAgentSeat(0); // CEO behind Exec desk
    const path = findOfficePath(start, { x: 462, y: 400 }); // Inside Conference room
    expect(path.length).toBeGreaterThan(3);
    for (const pt of path) {
      expect(isCellBlocked(pt.x, pt.y)).toBe(false);
    }
  });

  it('2. getAgentSeat allocates distinct non-overlapping seats for any number of agents (up to 20+)', () => {
    const coords = new Set<string>();
    for (let i = 0; i < 20; i++) {
      const seat = getAgentSeat(i);
      const key = `${Math.round(seat.x)},${Math.round(seat.y)}`;
      expect(coords.has(key)).toBe(false);
      coords.add(key);
      expect(['front', 'back', 'left', 'right']).toContain(seat.dir);
    }
    expect(coords.size).toBe(20);
  });

  it('3. resolveWalkDirection and parseDesignerTraitsFromPrompt handle front/back/side and styling cues', () => {
    expect(resolveWalkDirection(0, -10)).toBe('back');
    expect(resolveWalkDirection(0, 10)).toBe('front');
    expect(resolveWalkDirection(12, 2)).toBe('right');
    expect(resolveWalkDirection(-12, 2)).toBe('left');

    const traits = parseDesignerTraitsFromPrompt('شعر أشقر وجاكيت أحمر مع نظارة طبية', {});
    expect(traits.hairColor).toBe('#eab308');
    expect(traits.shirtColor).toBe('#ef4444');
    expect(traits.accessory).toBe('glasses');
  });

  it('4. Office3DModal supports 18 agents cleanly without dropping anyone', () => {
    const eighteen = Array.from({ length: 18 }, (_, i) => ({
      id: `ag-${i}`,
      name: `وكيل ${i + 1}`,
      active: i === 2,
    }));
    const { container } = render(
      <Office3DModal
        open={true}
        embedded={true}
        onClose={() => {}}
        isRunning={false}
        lang="ar"
        mode="company"
        agents={eighteen}
      />
    );
    expect(container.querySelectorAll('[data-agent-id]').length).toBe(18);
    expect(container.querySelector('canvas.live-office-canvas')).toBeTruthy();
  });

  it('5. AgentsPage pre-creation Character Studio connects to provider/model, previews Front/Back/Side, and requires explicit Approve before applying', async () => {
    render(<AgentsPage />);
    await act(async () => {});

    // Open "+ New agent" modal
    fireEvent.click(screen.getByRole('button', { name: /وكيل جديد|New agent/i }));
    expect(screen.getByText(/مصمم الشخصية|Character Studio/i)).toBeTruthy();

    // 3 directional preview canvases exist
    expect(document.querySelector('[data-pose="front"]')).toBeTruthy();
    expect(document.querySelector('[data-pose="back"]')).toBeTruthy();
    expect(document.querySelector('[data-pose="side"]')).toBeTruthy();

    // Enter name & AI styling prompt, click Design
    fireEvent.change(screen.getByPlaceholderText(/أدخل اسم الوكيل/i), { target: { value: 'مصمم خبير' } });
    fireEvent.change(screen.getByPlaceholderText(/اوصف شكل الشخصية|Describe the character/i), {
      target: { value: 'شعر أشقر وجاكيت أحمر بنظارة' },
    });
    fireEvent.click(screen.getByRole('button', { name: /تصميم|Design/i }));
    await act(async () => {});

    expect((window.api.benchAgent as any)).toHaveBeenCalledWith(
      expect.objectContaining({
        agentId: '__character_designer__',
        providerId: 'freellmapi',
        model: 'gemini-2.5-flash',
      })
    );

    // Approve button must be explicitly clicked to lock in the generated 3-view sprites
    fireEvent.click(screen.getByRole('button', { name: /موافق.*اعتماد|Approve.*apply/i }));
    fireEvent.click(screen.getByRole('button', { name: /^حفظ$|^Save$/i }));
    await act(async () => {});

    const saved = useAppStore.getState().agents.find((a: any) => a.name === 'مصمم خبير' || (a.name as any)?.ar === 'مصمم خبير') as any;
    expect(saved).toBeTruthy();
    expect(saved.appearance?.hairColor).toBe('#eab308');
    expect(saved.appearance?.customSprites?.front).toBeTruthy();
    expect(saved.appearance?.customSprites?.back).toBeTruthy();
    expect(saved.appearance?.customSprites?.side).toBeTruthy();
  });
});
