# Security Policy

## Local-First Architecture

- **What runs locally:** All company configurations, agent definitions, run histories, approval states, and logs (`userData/logs/app.log`) are stored locally on your machine.
- **What is off by default:**
  - `autoApproveWrites` is `false` by default (file writes and external uploads require explicit user approval).
  - `allowSkillScripts` is `false` by default (local skill scripts require explicit user enablement and per-script/manifest verification).
  - Untrusted tool output (web fetches, file reads, external tool outputs) gates subsequent sensitive actions (`write_file`, `run_skill_script`, `kie_upload`), requiring a fresh approval.
  - No telemetry or analytics are collected.
- **How secrets are stored:** API keys and tool credentials are encrypted using Electron's `safeStorage` (OS keychain / DPAPI on Windows) when available and scrubbed from logs and error messages.

## Reporting a Vulnerability

Please report security vulnerabilities privately through GitHub's **"Report a vulnerability"** button on the repository's **Security** tab.

Do not open public issues for undisclosed security vulnerabilities.
