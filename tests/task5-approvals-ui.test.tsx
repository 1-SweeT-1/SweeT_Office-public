// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import ApprovalModal from '../src/renderer/src/components/ApprovalModal';
import { useAppStore } from '../src/renderer/src/store/appStore';

describe('Task 5 UI: ApprovalModal readable write_file details and localization', () => {
  beforeEach(() => {
    (globalThis as any).window = Object.assign((globalThis as any).window || {}, {
      api: { respondApproval: vi.fn(async () => ({ ok: true, value: true })) },
    });
  });

  it('renders path, size, and preview for write_file and translates reason in Arabic', () => {
    useAppStore.setState({ lang: 'ar' } as any);
    render(
      React.createElement(ApprovalModal, {
        approval: {
          id: 'app-1',
          type: 'tool',
          entityId: 'write_file',
          reason: 'Approval required to run write_file',
          details: {
            path: 'docs/readme.md',
            size: 128,
            preview: 'Hello preview content',
          },
          createdAt: new Date().toISOString(),
        },
        onClose: () => {},
      })
    );

    expect(screen.getAllByText(/docs\/readme\.md/).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/128/).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/Hello preview content/).length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByText('Approval required to run write_file')).toBeNull();
  });
});
