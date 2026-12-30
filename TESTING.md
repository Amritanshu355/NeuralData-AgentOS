# NeuralData AgentOS 5.0 verification

## Reproduce the checks

Use Python 3.12 and Node 24. Install backend/requirements.txt into a virtual environment as described in README.md and activate it. Run these commands at the repository root. The browser build uses the locked esbuild development dependency.

```sh
npm ci
npm run build:browser
npm test
python tests/check-assets.py
python tests/launcher.py
cd backend
python -m unittest discover -s tests -v
cd ..
npm run build
python tests/mock-chat.py
python tests/live.py
```

The loopback mock integration uses ports 13291 and 18291. For an additional end-to-end API check, start both production servers on loopback with a disposable database, accounts and credentials disabled. Run `node tests/smoke-api.mjs` to create and delete a smoke-test workflow and its execution. Do not point the smoke test at user data.

## Local production checks

Run `python tests/live.py` after building the server edition. Keep ports 13292 and 18292 free. This starts isolated Next.js and FastAPI processes on loopback with disposable accounts and databases. It checks the proxy request limit, origin enforcement, service authentication, session revocation and account separation for workflows, notes and demo runs. The load sample uses 12 workers for 240 reads across two sessions. It checks every response and reports local timings without imposing a hardware-specific threshold.

For the optional browser test, install Playwright in the test environment with `python -m pip install playwright` and run `python -m playwright install chromium` if Chromium is missing. Run `python tests/live.py --browser`. This exercises sign-in, Python execution and sign-out at desktop and phone viewport sizes, plus the desktop workflow graph. GitHub Actions runs the HTTP checks only.

## Verification scope

- Node checks cover commands, graph validation, portable teams, worker lifetimes, cloud streaming, credential detection, cancellation, parallel scheduling, join ordering, branch failure handling, storage failure, script extraction and Python error formatting. Provider and browser storage tests use test doubles. The Python wrapper test runs only fixed test fixtures with the developer's Python installation.
- The backend suite covers API behavior, persistence, tool permissions, account separation and run deletion. The legacy execution route refuses Python even when the old switch is enabled.
- Chrome checks used the application UI and a public example. Ask AI for a script returned a fenced Python answer for the change from 120 to 83. The editor waited for review and printed -30.83% when run. A bounded 12-second test was stopped at the 10-second limit.
- Create a static build with `python public_release.py --output site.zip`. Only the 20 allowlisted assets belong on your public host. For a fresh directory use `python tests/package-browser.py dist --online`. The default local launcher uses the included optional offline weights.
- After deployment, run `python public_release.py --check`. The test requires a direct HTTP 200 and compares the JavaScript and CSS without signing in. For another deployment pass its HTTPS origin after --check. Open Python Lab in an up-to-date browser and run the included sales and CSV examples.
- Live provider availability, regional restrictions, all mobile browsers, dictation, paid provider APIs, large workloads, optional private hosting and a live Ollama instance are outside automated coverage. Tests cannot establish that every bug is fixed.
