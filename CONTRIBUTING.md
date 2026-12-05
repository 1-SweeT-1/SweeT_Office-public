# Contributing to SweeT Office

Thank you for your interest in contributing!

## Development Workflow

1. Fork the repository and create a feature branch from `main`.
2. Install dependencies with `npm ci`.
3. Run checks before opening a pull request:
   - `npm run typecheck`
   - `npm test`
   - `npm run build`
4. Keep IPC contracts intact (do not expose arbitrary filesystem or shell primitives to the renderer; validate all IPC inputs with Zod schemas).
5. Never commit API keys, `.env` files, personal paths, or binary executables (`*.exe`, `*.dll`).
