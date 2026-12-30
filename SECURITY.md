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

## Monitoring the public demo

The **Check public site integrity** workflow checks the Vercel homepage and security headers every six hours. The midnight UTC run also checks all 20 published files. Run it manually after each release. GitHub may delay scheduled runs and can suspend schedules after 60 days of inactivity in a public repository. Enable failed workflow notifications in your personal GitHub Actions notification settings.

On failure, compare the successful Vercel deployment and the current public build on main. A planned release or a network outage can also cause a mismatch. For unexpected changes, preserve the logs and deployment IDs, inspect repository and project access, and roll back to a verified deployment. Rotate any exposed credentials. Keep the last trusted Git backup outside the hosting account.
