/**
 * Run history management for SweeT Office
 */
import { join } from 'path';
import { existsSync, readdirSync, readFileSync } from 'fs';
import { readJson, writeJson, getDataDir } from './store';
import type { Run } from '../shared/types';

const RUNS_DIR = 'runs';

/**
 * Migrate persisted runs from legacy companyId "default-company" to "main".
 */
export async function migrateRunsCompanyId(): Promise<void> {
  const indexFile = join(RUNS_DIR, 'index.json');
  try {
    const index = readJson<{ [runId: string]: string }>(indexFile, {});
    let indexChanged = false;
    for (const [runId, companyId] of Object.entries(index)) {
      if (companyId === 'default-company') {
        index[runId] = 'main';
        indexChanged = true;
        const runFile = join(RUNS_DIR, `${runId}.json`);
        const run = readJson<Run | null>(runFile, null);
        if (run && run.companyId === 'default-company') {
          run.companyId = 'main';
          await writeJson(runFile, run);
        }
      }
    }
    if (indexChanged) {
      await writeJson(indexFile, index);
    }
  } catch {
    // Ignore if runs dir does not exist yet
  }
}

/**
 * Get all runs for a company
 */
async function rebuildRunsIndex(): Promise<{ [runId: string]: string }> {
  const runsDir = join(getDataDir(), RUNS_DIR);
  const index: { [runId: string]: string } = {};
  if (!existsSync(runsDir)) return index;

  for (const entry of readdirSync(runsDir, { withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.endsWith('.json') || entry.name === 'index.json') continue;
    try {
      const raw = readFileSync(join(runsDir, entry.name), 'utf8');
      const parsed = JSON.parse(raw) as Run;
      if (parsed && typeof parsed.id === 'string' && typeof parsed.companyId === 'string') {
        index[parsed.id] = parsed.companyId;
      }
    } catch {
      // Skip corrupt run file
    }
  }
  await writeJson(join(RUNS_DIR, 'index.json'), index).catch(() => undefined);
  return index;
}

export async function listRuns(companyId: string): Promise<Run[]> {
  const indexFile = join(RUNS_DIR, 'index.json');
  const indexPath = join(getDataDir(), indexFile);

  try {
    let index: { [runId: string]: string } | null = null;
    if (existsSync(indexPath)) {
      try {
        const parsed = JSON.parse(readFileSync(indexPath, 'utf8'));
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          index = parsed as { [runId: string]: string };
        }
      } catch {
        index = null;
      }
    }
    if (!index || Object.keys(index).length === 0) {
      index = await rebuildRunsIndex();
    }

    const companyRuns = Object.entries(index)
      .filter(([_, id]) => id === companyId || id === 'all')
      .map(([runId]) => runId);

    const runs: Run[] = [];
    for (const runId of companyRuns) {
      const run = await getRun(runId);
      if (run && run.companyId === companyId) {
        runs.push(run);
      }
    }

    return runs.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  } catch {
    return [];
  }
}

/**
 * Get a specific run by ID
 */
export async function getRun(runId: string): Promise<Run | null> {
  const runFile = join(RUNS_DIR, `${runId}.json`);
  try {
    const result = readJson<Run>(runFile, null as any);
    return result;
  } catch {
    return null;
  }
}

/**
 * Save a run (persist)
 */
export async function saveRun(run: Run): Promise<void> {
  const runFile = join(RUNS_DIR, `${run.id}.json`);
  const indexFile = join(RUNS_DIR, 'index.json');

  // Update run timestamp
  run.updatedAt = new Date().toISOString();

  // Write the run file
  await writeJson(runFile, run);

  // Update index
  const index = readJson<{ [runId: string]: string }>(indexFile, {});
  index[run.id] = run.companyId;
  await writeJson(indexFile, index);
}

/**
 * Delete a run
 */
export async function deleteRun(runId: string): Promise<boolean> {
  try {
    // Write empty to effectively delete (since we can't directly delete files)
    // In a real implementation, this would use unlinkSync
    const fs = require('fs');
    const fullPath = join(getDataDir(), 'runs', `${runId}.json`);

    if (fs.existsSync(fullPath)) {
      fs.unlinkSync(fullPath);
    }

    // Update index
    const indexFile = join(RUNS_DIR, 'index.json');
    const index = readJson<{ [runId: string]: string }>(indexFile, {});
    delete index[runId];
    await writeJson(indexFile, index);

    return true;
  } catch {
    return false;
  }
}