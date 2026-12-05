import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';

export function checkFfmpegBinaries(binDir = resolve(import.meta.dirname, '..', 'resources', 'bin')) {
  const ext = process.platform === 'win32' ? '.exe' : '';
  const required = [`ffmpeg${ext}`, `ffprobe${ext}`];
  const missing = required.filter((file) => !existsSync(join(binDir, file)));
  if (missing.length > 0) {
    return {
      ok: false,
      missing,
      message:
        `Missing FFmpeg binaries in ${binDir}: ${missing.join(', ')}. ` +
        `Download a Windows shared build (e.g. from https://www.gyan.dev/ffmpeg/builds/) and place ffmpeg.exe, ffprobe.exe, and its DLLs in resources/bin before running npm run dist. See resources/bin/README.md for GPLv3 obligations.`,
    };
  }
  return { ok: true, missing: [], message: 'OK' };
}

const isCli =
  process.argv[1] &&
  resolve(process.argv[1]).toLowerCase() === resolve(import.meta.filename).toLowerCase();

if (isCli) {
  const res = checkFfmpegBinaries();
  if (!res.ok) {
    console.error(res.message);
    process.exit(1);
  }
}
