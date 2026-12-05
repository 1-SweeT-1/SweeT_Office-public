// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ErrorBoundary } from '../src/renderer/src/App';
import { useAppStore } from '../src/renderer/src/store/appStore';

function Boom(): React.ReactElement {
  throw new Error('render boom');
}

describe('Task 7 UI: Top-level React ErrorBoundary', () => {
  it('renders localized fallback with reload button when a child throws', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const onReload = vi.fn();
    useAppStore.setState({ lang: 'ar' } as any);

    render(
      React.createElement(
        ErrorBoundary,
        { onReload },
        React.createElement(Boom)
      )
    );

    const btn = screen.getByRole('button');
    expect(btn.textContent).toMatch(/إعادة|Reload/i);
    fireEvent.click(btn);
    expect(onReload).toHaveBeenCalledTimes(1);
    spy.mockRestore();
  });
});
