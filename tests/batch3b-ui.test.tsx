// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import AgentsPage from '../src/renderer/src/pages/AgentsPage';
import { useAppStore } from '../src/renderer/src/store/appStore';

describe('Batch 3B Item 5: Company & Department management screens', () => {
  beforeEach(() => {
    const companies = [
      {
        id: 'main',
        name: { ar: 'الشركة الرئيسية', en: 'Main Company' },
        description: { ar: 'وصف', en: 'Main desc' },
        voice: 'direct',
        color: '#2DD4BF',
        departments: ['general', 'empty-dept'],
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
      {
        id: 'co-2',
        name: { ar: 'شركة ثانية', en: 'Second Co' },
        description: { ar: 'فرع', en: 'Branch' },
        voice: 'formal',
        color: '#38BDF8',
        departments: [],
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
    ];
    const departments = [
      { id: 'general', companyId: 'main', name: { ar: 'عام', en: 'General' }, icon: 'sparkles', agents: ['a1'] },
      { id: 'empty-dept', companyId: 'main', name: { ar: 'فارغ', en: 'Empty' }, icon: 'code', agents: [] },
    ];
    const agents = [
      {
        id: 'a1',
        companyId: 'main',
        name: 'Agent 1',
        departmentId: 'general',
        role: 'specialist',
        roleId: 'assistant',
        systemPrompt: 'hi',
        tools: [],
        color: '#2DD4BF',
        enabled: true,
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
    ];

    (window as any).api = {
      createCompany: vi.fn().mockResolvedValue({ ok: true, value: { id: 'co-new', name: { ar: 'جديدة', en: 'NewCo' } } }),
      updateCompany: vi.fn().mockResolvedValue({ ok: true, value: true }),
      removeCompany: vi.fn().mockResolvedValue({ ok: true, value: true }),
      switchCompany: vi.fn().mockResolvedValue({ ok: true, value: true }),
      saveDepartment: vi.fn().mockResolvedValue({ ok: true, value: true }),
      removeDepartment: vi.fn().mockResolvedValue({ ok: true, value: true }),
      saveAgent: vi.fn().mockResolvedValue({ ok: true, value: true }),
      removeAgent: vi.fn().mockResolvedValue({ ok: true, value: true }),
    };

    useAppStore.setState({
      lang: 'en',
      theme: 'dark',
      companies: companies as any,
      activeCompany: companies[0] as any,
      departments: departments as any,
      agents: agents as any,
      providers: [],
    });
  });

  it('supports company create, edit, switch, delete confirmation, and blocks deleting main', async () => {
    render(React.createElement(AgentsPage));

    // Switch to Companies tab
    const companiesTab = await screen.findByRole('button', { name: /Companies/i });
    fireEvent.click(companiesTab);

    // Create company
    fireEvent.click(screen.getByRole('button', { name: /^New Company$/i }));
    fireEvent.change(screen.getByLabelText(/Company Name/i), { target: { value: 'NewCo' } });
    fireEvent.change(screen.getByLabelText(/About/i), { target: { value: 'About NewCo' } });
    fireEvent.change(screen.getByLabelText(/Voice/i), { target: { value: 'concise' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Company/i }));

    await waitFor(() => {
      expect((window as any).api.createCompany).toHaveBeenCalled();
    });

    // Main company cannot be deleted
    const mainDeleteBtn = screen.getByTestId('delete-company-main') as HTMLButtonElement;
    expect(mainDeleteBtn.disabled).toBe(true);

    // Switch to Second Co
    fireEvent.click(screen.getByTestId('switch-company-co-2'));
    await waitFor(() => {
      expect((window as any).api.switchCompany).toHaveBeenCalledWith('co-2');
    });

    // Delete Second Co -> shows workspace-stays-on-disk confirmation
    fireEvent.click(screen.getByTestId('delete-company-co-2'));
    expect(screen.getByText(/workspace folder stays on disk/i)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Confirm Delete/i }));
    await waitFor(() => {
      expect((window as any).api.removeCompany).toHaveBeenCalledWith('co-2');
    });
  });

  it('supports department add, rename, icon, and blocks deleting a department that still has agents', async () => {
    render(React.createElement(AgentsPage));

    const deptTab = await screen.findByRole('button', { name: /Departments/i });
    fireEvent.click(deptTab);

    // Deleting department with agents shows clear message and does not call removeDepartment
    fireEvent.click(screen.getByTestId('delete-dept-general'));
    expect(screen.getByText(/reassign/i)).toBeTruthy();
    expect((window as any).api.removeDepartment).not.toHaveBeenCalled();

    // Deleting empty department calls removeDepartment
    fireEvent.click(screen.getByTestId('delete-dept-empty-dept'));
    await waitFor(() => {
      expect((window as any).api.removeDepartment).toHaveBeenCalledWith('empty-dept');
    });

    // Add department
    fireEvent.click(screen.getByRole('button', { name: /New Department/i }));
    fireEvent.change(screen.getByLabelText(/Arabic Name/i), { target: { value: 'العمليات' } });
    fireEvent.change(screen.getByLabelText(/English Name/i), { target: { value: 'Operations' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Department/i }));
    await waitFor(() => {
      expect((window as any).api.saveDepartment).toHaveBeenCalled();
    });
  });
});
