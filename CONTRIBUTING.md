# Contributing to NeuralData AgentOS

Start with the setup in README.md. Keep examples reproducible without keys. Before sharing changes run the checks in TESTING.md and include a short before-and-after command sequence. Report any new network access, data retention or tool permissions.

## Add a portable team

Copy examples/bug-triage.json. Keep the format tag `neuraldata/team-1`. Supply 1–24 specialists with unique IDs, names, roles and plain-text instructions. Use letters, digits, underscores and hyphens for IDs. Connect source IDs to target IDs with at most 120 directed edges. Do not include credentials, files, private goals or actual run results. Import the file, review each role, apply, set a goal and run it with SmolLM2. Check a dependency failure and export it again. Check factual claims independently.

## Where to extend the code

- app/commands.ts handles parsing, graph validation, impact analysis, layout and portable JSON. Add positive and invalid cases in tests/commands.mjs.
- app/center.tsx owns the conversation and approvals. app/page.tsx holds the shared workflow and the API client.
- app/browser-demo.ts schedules browser runs. app/device.ts controls model lifetime and streaming. public/ai/worker.js hosts optional on-device inference. Keep free model IDs in the explicit allowlist. Preserve consent and memory isolation. Run the cloud and graph regression tests before changing the provider path. Keep generated replies separate from legacy simulation in app/dialogue.ts. Run python tests/check-assets.py after changing the model payload.
- backend/app/conversation.py validates advisory model output. Keep credentials on the server. Do not dispatch tools from model text. Extend backend/tests/test_chat.py for each new operation.
- backend/app/runner.py schedules work. engine.py handles tools and provider calls. Use mocked providers in tests. Do not include a workspace database or .env in patches.
- Rebuild preview/index.html after frontend changes. Keep backend-only functionality out of that bundle.

## Python Lab and licensing

app/lab.tsx owns the editor. app/lab-engine.ts hosts the sandboxed frame. The isolated worker starts in public/python/runner.js. Preserve manual review for every AI draft, runtime isolation, network restrictions, timeout and output limits. Check the public release file list if runtime files change.

Contributions to original project code use the MIT license in LICENSE. Retain upstream notices for all third-party code and models. Do not commit personal data, .env files, private prompts or saved runs.
