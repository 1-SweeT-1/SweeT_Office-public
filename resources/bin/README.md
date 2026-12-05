# FFmpeg Binaries

`ffmpeg.exe`, `ffprobe.exe`, and the accompanying FFmpeg `*.dll` runtime libraries are **not** bundled in this repository.

- **Build used during development:** Official Windows shared build from Gyan.dev (https://www.gyan.dev/ffmpeg/builds/), which is licensed under **GPLv3** (see [FFMPEG-LICENSE.txt](./FFMPEG-LICENSE.txt)).
- **Setup:** Download an FFmpeg shared build and place `ffmpeg.exe`, `ffprobe.exe`, and the accompanying `*.dll` files into `resources/bin/` before running `npm run dist` or using media skill scripts that invoke FFmpeg.
- **Distribution & GPLv3 obligations:** If you distribute a packaged build that bundles GPLv3 FFmpeg binaries, you must comply with GPLv3 (keep FFmpeg as separate out-of-process binaries, include `FFMPEG-LICENSE.txt` and GPLv3 notices, and provide or offer the corresponding FFmpeg source code and build scripts). Alternatively, use an LGPLv2.1+ FFmpeg build if your distribution terms require LGPL.
