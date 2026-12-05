# Third-Party Notices

SweeT Office incorporates or bundles the following third-party open-source components and assets.

## Runtime & Bundled npm Dependencies

| Package | License | Notes |
|---|---|---|
| `electron` | MIT | Desktop application runtime |
| `react`, `react-dom` | MIT | Renderer UI framework (bundled via Vite) |
| `zustand` | MIT | State management (bundled via Vite) |
| `lucide-react` | ISC | Icon library (bundled via Vite) |
| `marked` | MIT | Markdown renderer (bundled via Vite) |
| `three` | MIT | 3D office visualization (bundled via Vite) |
| `@dimforge/rapier3d-compat` | Apache-2.0 | Physics engine (transitive/optional) |
| `openai` | Apache-2.0 | OpenAI-compatible API client |
| `undici` | MIT | HTTP/1.1 & HTTP/2 client |
| `zod` | MIT | Runtime schema validation |
| `@mozilla/readability` | Apache-2.0 | Article extraction |
| `linkedom` | ISC | Lightweight DOM parser |
| `turndown` | MIT | HTML-to-Markdown converter |
| `unpdf` | MIT | PDF text extraction |
| `ipaddr.js` | MIT | IP address parsing & SSRF protection |

## Bundled Fonts (`src/renderer/src/assets/`)

- **Cairo** (`Cairo-VF-gF84A2Tc.ttf`): SIL Open Font License 1.1 (OFL-1.1)
- **Inter** (`inter-*.woff2`): SIL Open Font License 1.1 (OFL-1.1)
- **Noto Sans Arabic** (`noto-sans-arabic-*.woff2`): SIL Open Font License 1.1 (OFL-1.1)

## External Media Binaries (Not Bundled in Source Repo)

- **FFmpeg (`ffmpeg.exe`, `ffprobe.exe`, `*.dll`)**: Not included in this source repository. Users who download an official Gyan.dev Windows shared build and place it in `resources/bin/` should note that those builds are licensed under **GNU General Public License Version 3 (GPLv3)** (see `resources/bin/FFMPEG-LICENSE.txt` and `resources/bin/README.md`). Distributing a packaged build that includes GPLv3 FFmpeg binaries carries GPLv3 obligations.
