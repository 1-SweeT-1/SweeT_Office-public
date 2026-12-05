import { describe, it, expect } from 'vitest';
import { CHANNELS, EVENT_RUN, EVENT_APPROVAL, EVENT_APPROVAL_DISMISS, EVENT_BROWSER } from '../src/shared/types';

describe('CHANNELS', () => {
  it('should have exactly 50 channels', () => {
    expect(CHANNELS).toHaveLength(50);
  });

  it('should have all unique channel names', () => {
    const uniqueChannels = new Set(CHANNELS);
    expect(uniqueChannels.size).toBe(CHANNELS.length);
  });

  it('should include all expected channels', () => {
    const expectedChannels = [
      'getState',
      'addProvider',
      'updateProvider',
      'removeProvider',
      'setProviderKey',
      'clearProviderKey',
      'testProvider',
      'setToolKey',
      'testToolKey',
      'saveAgent',
      'removeAgent',
      'saveDepartment',
      'removeDepartment',
      'autoAssignModels',
      'proposeCompany',
      'createCompany',
      'updateCompany',
      'removeCompany',
      'switchCompany',
      'pickAttachments',
      'saveSchedule',
      'removeSchedule',
      'runScheduleNow',
      'benchAgent',
      'browserOpen',
      'browserCommand',
      'browserBounds',
      'listDeliverables',
      'searchRepos',
      'inspectRepo',
      'installSkill',
      'removeInstalledSkill',
      'updateSettings',
      'chooseWorkspace',
      'chooseSkillsDir',
      'resetSkillsDir',
      'checkRuntime',
      'refreshSkills',
      'openWorkspace',
      'openWorkspaceFile',
      'openExternal',
      'setTitleBarTheme',
      'listRuns',
      'getRun',
      'startRun',
      'followUp',
      'cancelRun',
      'deleteRun',
      'respondApproval',
      'pendingApprovals',
    ];

    expectedChannels.forEach((channel) => {
      expect(CHANNELS).toContain(channel);
    });
  });
});

describe('EVENT constants', () => {
  it('should define EVENT_RUN', () => {
    expect(EVENT_RUN).toBe('event:run');
  });

  it('should define EVENT_APPROVAL', () => {
    expect(EVENT_APPROVAL).toBe('event:approval');
  });

  it('should define EVENT_APPROVAL_DISMISS', () => {
    expect(EVENT_APPROVAL_DISMISS).toBe('event:approval-dismiss');
  });

  it('should define EVENT_BROWSER', () => {
    expect(EVENT_BROWSER).toBe('event:browser');
  });
});