# Deployment checklist

Use the static edition for a public demo. Serve only the generated site files. The Next.js headers in this repository apply to the server edition. Configure equivalent headers at your static host if needed.

## Private server beta

- Provision accounts before starting Compose. Keep the API private. Verify an unauthenticated request to `/api/agentos/workflows` through the web host returns 401.
- Set an exact HTTPS origin and a unique service token as described in the README. Keep both environment files and the data volume out of source control.
- Terminate TLS at a reverse proxy. Limit request bodies to 5 MiB and rate-limit login and model requests. Confirm the proxy rejects oversized requests and throttles repeated attempts.
- Run one API process. Sessions are held in memory and expire on restart. Back up the SQLite data volume and test restoration before storing important work.
- Test with two accounts and verify workflows, memory and run history stay separate. Avoid sensitive prompts on shared devices. Browser history and notes may remain in local storage.
- Run the checks in TESTING.md. Exercise Python Lab, model downloads and interrupted workflows in a real browser before release. The mocked integration test does not contact a live model provider.

## Reporting security issues

Use GitHub private vulnerability reporting if enabled, or contact the maintainer privately. Exclude secrets, personal prompts and account data from public issues.
