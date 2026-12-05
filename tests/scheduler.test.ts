/**
 * Tests for scheduler module
 */
import { describe, it, expect } from 'vitest';
import { lastDue, isDue, MAX_LATE, Schedule } from '../src/main/scheduler';

describe('Scheduler', () => {
  describe('lastDue', () => {
    it('should return 0 for schedule with no due time', () => {
      const schedule: Schedule = { id: 'test', enabled: true };
      const result = lastDue(schedule);
      expect(result).toBe(0);
    });

    it('should return yesterday for daily schedule', () => {
      const now = Date.now();
      const nowDate = new Date(now);
      const todayStart = new Date(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate()).getTime();
      const yesterday = todayStart - 86400000;

      const schedule: Schedule = {
        id: 'test',
        dueTime: 'daily',
        enabled: true
      };

      const result = lastDue(schedule, now);
      expect(result).toBeGreaterThanOrEqual(yesterday);
      expect(result).toBeLessThanOrEqual(todayStart);
    });

    it('should return last Sunday for weekly schedule', () => {
      const now = Date.now();
      const nowDate = new Date(now);
      const dayOfWeek = nowDate.getDay();
      const lastSunday = new Date(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate() - dayOfWeek).getTime();

      const schedule: Schedule = {
        id: 'test',
        dueTime: 'weekly',
        enabled: true
      };

      const result = lastDue(schedule, now);
      expect(result).toBe(lastSunday);
    });

    it('should return the due time for ISO timestamp schedule', () => {
      const dueTime = new Date('2024-01-15T10:00:00Z').toISOString();
      const schedule: Schedule = {
        id: 'test',
        dueTime,
        enabled: true
      };

      const now = new Date('2024-01-15T12:00:00Z').getTime();
      const result = lastDue(schedule, now);
      expect(result).toBe(new Date(dueTime).getTime());
    });

    it('should return 0 for future due time', () => {
      const futureTime = new Date('2030-01-01T00:00:00Z').toISOString();
      const schedule: Schedule = {
        id: 'test',
        dueTime: futureTime,
        enabled: true
      };

      const now = Date.now();
      const result = lastDue(schedule, now);
      expect(result).toBe(0);
    });
  });

  describe('isDue', () => {
    it('should return false for disabled schedule', () => {
      const now = Date.now();
      const schedule: Schedule = {
        id: 'test',
        dueTime: new Date(now - 86400000).toISOString(), // Yesterday
        enabled: false
      };

      expect(isDue(schedule, now)).toBe(false);
    });

    it('should return false for schedule with no due time', () => {
      const schedule: Schedule = { id: 'test', enabled: true };
      expect(isDue(schedule)).toBe(false);
    });

    it('should return true when due time is in the past and never ran', () => {
      const pastTime = new Date(Date.now() - 86400000).toISOString();
      const schedule: Schedule = {
        id: 'test',
        dueTime: pastTime,
        enabled: true
      };

      expect(isDue(schedule)).toBe(true);
    });

    it('should return false when schedule already ran after last due time', () => {
      const pastTime = new Date(Date.now() - 86400000).toISOString();
      const schedule: Schedule = {
        id: 'test',
        dueTime: pastTime,
        enabled: true,
        lastRun: new Date(Date.now() - 86400000 + 3600000).toISOString() // Ran 1 hour ago
      };

      expect(isDue(schedule)).toBe(false);
    });

    it('should return true for daily schedule that has never run', () => {
      const schedule: Schedule = {
        id: 'test',
        dueTime: 'daily',
        enabled: true
      };

      expect(isDue(schedule)).toBe(true);
    });

    it('should return true for weekly schedule that has never run', () => {
      const schedule: Schedule = {
        id: 'test',
        dueTime: 'weekly',
        enabled: true
      };

      expect(isDue(schedule)).toBe(true);
    });

    it('should return false for already-ran daily schedule', () => {
      const schedule: Schedule = {
        id: 'test',
        dueTime: 'daily',
        enabled: true,
        lastRun: new Date().toISOString()
      };

      expect(isDue(schedule)).toBe(false);
    });

    it('should return false for already-ran weekly schedule', () => {
      const schedule: Schedule = {
        id: 'test',
        dueTime: 'weekly',
        enabled: true,
        lastRun: new Date().toISOString()
      };

      expect(isDue(schedule)).toBe(false);
    });

    it('should return false for disabled daily schedule', () => {
      const schedule: Schedule = {
        id: 'test',
        dueTime: 'daily',
        enabled: false
      };

      expect(isDue(schedule)).toBe(false);
    });

    it('should return false for disabled weekly schedule', () => {
      const schedule: Schedule = {
        id: 'test',
        dueTime: 'weekly',
        enabled: false
      };

      expect(isDue(schedule)).toBe(false);
    });
  });

  describe('>12h late skip', () => {
    it('should return false for daily schedule >12h late if no catchup', () => {
      // Create a daily schedule that ran today (after due time) and is now late
      const now = Date.now();
      const todayStart = new Date(now).setHours(0, 0, 0, 0);
      const schedule: Schedule = {
        id: 'test',
        dueTime: 'daily',
        enabled: true,
        lastRun: new Date(todayStart + 6 * 3600000).toISOString() // Ran 6 hours ago (after today's due time)
      };

      expect(isDue(schedule)).toBe(false);
    });

    it('should return true for daily schedule >12h late if catchup enabled', () => {
      // Create a daily schedule that was due 15 hours ago and catchup is enabled
      const schedule: Schedule = {
        id: 'test',
        dueTime: 'daily',
        enabled: true,
        catchup: true,
        lastRun: new Date(Date.now() - (2 * 24 * 3600000)).toISOString() // Ran 2 days ago
      };

      expect(isDue(schedule)).toBe(true);
    });
  });

  describe('<12h catchup', () => {
    it('should return true for daily schedule <12h late', () => {
      // Create a schedule that was due 6 hours ago
      const pastTime = new Date(Date.now() - (6 * 3600000)).toISOString();
      const schedule: Schedule = {
        id: 'test',
        dueTime: pastTime,
        enabled: true
      };

      expect(isDue(schedule)).toBe(true);
    });

    it('should return false for ISO schedule in the future', () => {
      const futureTime = new Date(Date.now() + 86400000).toISOString();
      const schedule: Schedule = {
        id: 'test',
        dueTime: futureTime,
        enabled: true
      };

      expect(isDue(schedule)).toBe(false);
    });
  });

  describe('edge cases', () => {
    it('should handle invalid ISO timestamp gracefully', () => {
      const schedule: Schedule = {
        id: 'test',
        dueTime: 'invalid-timestamp',
        enabled: true
      };

      expect(isDue(schedule)).toBe(false);
    });
  });
});

describe('MAX_LATE constant', () => {
  it('should be 12 hours in milliseconds', () => {
    const twelveHours = 12 * 60 * 60 * 1000;
    expect(MAX_LATE).toBe(twelveHours);
  });
});