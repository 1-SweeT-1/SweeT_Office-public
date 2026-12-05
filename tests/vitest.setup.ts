import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { afterAll } from 'vitest';

const tempDataDir = mkdtempSync(join(tmpdir(), 'sweet-vitest-data-'));
process.env.SWEET_DATA_DIR = tempDataDir;

afterAll(() => {
  try {
    rmSync(tempDataDir, { recursive: true, force: true });
  } catch {
    // ignore cleanup errors
  }
});
