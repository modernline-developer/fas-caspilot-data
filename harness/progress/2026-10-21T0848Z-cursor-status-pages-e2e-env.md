# 2026-10-21T0848Z — status-pages e2e reads password and screenshot dir from env

- Branch cursor/status-pages-e2e-env-cf30.
- tests/e2e/status-pages.spec.ts: password from E2E_PASSWORD (falls back to the local seed password); screenshots under E2E_SCREENSHOT_DIR (default test-results) instead of /opt/cursor/artifacts. No real password in code.
