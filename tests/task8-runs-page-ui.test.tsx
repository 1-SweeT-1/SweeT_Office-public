// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import RunsPage from '../src/renderer/src/pages/RunsPage';
import { useAppStore } from '../src/renderer/src/store/appStore';
import { useRunStore } from '../src/renderer/src/store/runStore';

describe('RunsPage UI: filter empty state, detail panel visibility, title header, and RTL date formatting', () => {
  const sampleRuns = [
    {
      id: 'run-failed-123456',
      companyId: 'main',
      mode: 'chat' as const,
      prompt: 'Build landing page hero',
      status: 'failed' as const,
      steps: [],
      createdAt: '2026-12-05T15:10:00.000Z',
      updatedAt: '2026-12-05T15:11:00.000Z',
    },
  ];

  beforeEach(() => {
    (globalThis as any).window = Object.assign((globalThis as any).window || {}, {
      api: {
        listRuns: vi.fn(async () => ({ ok: true, value: sampleRuns })),
        getRun: vi.fn(async (id: string) => ({ ok: true, value: sampleRuns.find((r) => r.id === id) })),
        listDeliverables: vi.fn(async () => ({ ok: true, value: [] })),
      },
    });
    useAppStore.setState({
      activeCompany: { id: 'main', name: { ar: 'الرئيسية', en: 'Main' }, departments: [] } as any,
      agents: [],
      lang: 'ar',
    } as any);
    useRunStore.setState({
      runHistory: sampleRuns as any,
      activeRun: null,
      isRunning: false,
    });
  });

  it('1. shows filter-specific empty message when filter matches no runs, and "start from HQ" only when runHistory is empty', async () => {
    render(React.createElement(RunsPage));
    await act(async () => {});

    // Switch to "مكتمل" (completed) -> 0 matches while 1 failed run exists
    fireEvent.click(screen.getByRole('button', { name: 'مكتمل' }));
    expect(screen.queryByText(/ابدأ من المقر/)).toBeNull();
    expect(screen.getByText('لا توجد مهام مطابقة للتصفية')).toBeTruthy();

    // When runHistory is truly empty -> shows "ابدأ من المقر"
    act(() => {
      useRunStore.setState({ runHistory: [] });
    });
    fireEvent.click(screen.getByRole('button', { name: 'الكل' }));
    expect(screen.getByText(/ابدأ من المقر/)).toBeTruthy();
  });

  it('2 & 3. hides detail panel when selected run is filtered out, and shows run title + secondary id in detail header', async () => {
    const { container } = render(React.createElement(RunsPage));
    await act(async () => {});

    // Select the failed run card
    fireEvent.click(screen.getByText('Build landing page hero'));
    await act(async () => {});
    const detailHead = container.querySelector('.run-head');
    expect(detailHead).toBeTruthy();
    expect(detailHead!.textContent).toContain('Build landing page hero');
    expect(detailHead!.textContent).toContain('run-fail');

    // Switch to "مكتمل" -> selected failed run is filtered out, so detail panel must hide
    fireEvent.click(screen.getByRole('button', { name: 'مكتمل' }));
    expect(container.querySelector('.run-head')).toBeNull();

    // Switch back to "الكل" -> selection is preserved and detail panel reappears
    fireEvent.click(screen.getByRole('button', { name: 'الكل' }));
    expect(container.querySelector('.run-head')).toBeTruthy();
  });

  it('4. formats date/time with Intl.DateTimeFormat for active locale inside a dir-correct isolated element', async () => {
    const { container } = render(React.createElement(RunsPage));
    await act(async () => {});
    const timeEl = container.querySelector('time');
    expect(timeEl).toBeTruthy();
    expect(timeEl!.getAttribute('dir')).toBe('rtl');
    const expectedAr = new Intl.DateTimeFormat('ar-EG', {
      dateStyle: 'short',
      timeStyle: 'short',
    }).format(new Date(sampleRuns[0].createdAt));
    expect(timeEl!.textContent).toBe(expectedAr);
  });
});
