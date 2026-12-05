/**
 * Scheduler for SweeT Office
 * Handles scheduled task execution with due times
 */
import { setInterval, clearInterval } from 'timers';

/**
 * Maximum delay allowed for catching up (>12h skipped)
 */
export const MAX_LATE = 43200000; // 12 hours in milliseconds

/**
 * Schedule interface
 */
export interface Schedule {
  id: string;
  name?: string;
  dueTime?: string; // ISO timestamp or "daily" / "weekly" patterns
  lastRun?: string; // ISO timestamp
  enabled?: boolean;
  catchup?: boolean; // Allow catching up if missed
  [key: string]: unknown;
}

/**
 * Scheduler host interface
 */
export interface SchedulerHost {
  onSchedule: (schedule: Schedule) => Promise<void>;
  onError?: (error: Error, schedule: Schedule) => void;
}

/**
 * Calculate the last due time for a schedule
 * @param schedule - The schedule to calculate for
 * @param now - Current timestamp (defaults to now)
 * @returns The calculated last due time as a timestamp, or 0 if never due
 */
export function lastDue(schedule: Schedule, now: number = Date.now()): number {
  // If no due time, can't calculate
  if (!schedule.dueTime) {
    return 0;
  }

  const nowDate = new Date(now);

  // Handle "daily" pattern
  if (schedule.dueTime === 'daily') {
    // Return yesterday at same time or today at start of day
    const todayStart = new Date(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate()).getTime();
    return todayStart;
  }

  // Handle "weekly" pattern
  if (schedule.dueTime === 'weekly') {
    const dayOfWeek = nowDate.getDay();
    const lastSunday = new Date(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate() - dayOfWeek).getTime();
    return lastSunday;
  }

  // Parse ISO timestamp
  const dueTime = new Date(schedule.dueTime);
  if (isNaN(dueTime.getTime())) {
    return 0;
  }

  // If due time is in the future, return 0 (never due)
  if (dueTime.getTime() > now) {
    return 0;
  }

  return dueTime.getTime();
}

/**
 * Check if a schedule is due for execution
 * @param schedule - The schedule to check
 * @param now - Current timestamp (defaults to now)
 * @returns true if the schedule is due
 */
export function isDue(schedule: Schedule, now: number = Date.now()): boolean {
  // Skip if disabled
  if (schedule.enabled === false) {
    return false;
  }

  // If no due time, never due
  if (!schedule.dueTime) {
    return false;
  }

  // Get last due time
  const lastDueTime = lastDue(schedule, now);

  // If no valid last due time, check if due time is in the past
  if (lastDueTime === 0) {
    const dueDate = new Date(schedule.dueTime);
    return dueDate.getTime() <= now;
  }

  // Check if the schedule has ever run
  if (!schedule.lastRun) {
    // If never ran, check if last due time is in the past
    if (lastDueTime > 0) {
      return true;
    }
  } else {
    // If already ran, check if ran after last due time
    const lastRunTime = new Date(schedule.lastRun).getTime();
    if (lastRunTime > lastDueTime) {
      return false;
    }
  }

  // Check if late (more than MAX_LATE)
  const timeSinceDue = now - lastDueTime;
  if (timeSinceDue > MAX_LATE && !schedule.catchup) {
    return false;
  }

  return true;
}

/**
 * Scheduler state
 */
interface SchedulerState {
  running: boolean;
  intervalId: ReturnType<typeof setInterval> | null;
  schedules: Schedule[];
  host: SchedulerHost | null;
}

let schedulerState: SchedulerState = {
  running: false,
  intervalId: null,
  schedules: [],
  host: null
};

/**
 * Start the scheduler
 * @param host - The host that will receive schedule events
 * @param schedules - Initial schedules to manage
 * @returns The scheduler instance
 */
export function startScheduler(host: SchedulerHost): Scheduler {
  if (schedulerState.running) {
    return new Scheduler();
  }

  schedulerState.running = true;
  schedulerState.host = host;
  schedulerState.schedules = [];

  // First check after 15 seconds
  const firstTimeout = setTimeout(() => {
    checkSchedules();
  }, 15000);

  // Then check every 60 seconds
  schedulerState.intervalId = setInterval(() => {
    checkSchedules();
  }, 60000);

  // Clear on process exit
  process.on('exit', () => {
    clearTimeout(firstTimeout);
    if (schedulerState.intervalId) {
      clearInterval(schedulerState.intervalId);
    }
  });

  return new Scheduler();
}

/**
 * Stop the scheduler
 */
export function stopScheduler(): void {
  schedulerState.running = false;
  schedulerState.host = null;
  if (schedulerState.intervalId) {
    clearInterval(schedulerState.intervalId);
    schedulerState.intervalId = null;
  }
}

/**
 * Check all schedules and trigger due ones
 */
async function checkSchedules(): Promise<void> {
  if (!schedulerState.host || !schedulerState.running) {
    return;
  }

  const now = Date.now();

  for (const schedule of schedulerState.schedules) {
    try {
      if (isDue(schedule, now)) {
        await schedulerState.host.onSchedule(schedule);
      }
    } catch (error) {
      if (schedulerState.host.onError) {
        schedulerState.host.onError(error as Error, schedule);
      }
    }
  }
}

/**
 * Add a schedule to the scheduler
 */
export function addSchedule(schedule: Schedule): void {
  const existingIndex = schedulerState.schedules.findIndex(s => s.id === schedule.id);
  if (existingIndex >= 0) {
    schedulerState.schedules[existingIndex] = schedule;
  } else {
    schedulerState.schedules.push(schedule);
  }
}

/**
 * Remove a schedule from the scheduler
 */
export function removeSchedule(scheduleId: string): void {
  schedulerState.schedules = schedulerState.schedules.filter(s => s.id !== scheduleId);
}

/**
 * Get all schedules
 */
export function getSchedules(): Schedule[] {
  return [...schedulerState.schedules];
}

/**
 * Scheduler class
 */
export class Scheduler {
  /**
   * Add a schedule
   */
  add(schedule: Schedule): void {
    addSchedule(schedule);
  }

  /**
   * Remove a schedule
   */
  remove(scheduleId: string): void {
    removeSchedule(scheduleId);
  }

  /**
   * Get all schedules
   */
  get(): Schedule[] {
    return getSchedules();
  }

  /**
   * Check if a specific schedule is due
   */
  check(schedule: Schedule): boolean {
    return isDue(schedule);
  }

  /**
   * Manual trigger check
   */
  async checkNow(): Promise<void> {
    await checkSchedules();
  }

  /**
   * Stop the scheduler
   */
  stop(): void {
    stopScheduler();
  }
}