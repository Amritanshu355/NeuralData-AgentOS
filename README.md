# NeuralData AgentOS 5.0

**[Launch AgentOS](https://neuraldata-agentos.vercel.app/)** · [Try Python Lab](https://neuraldata-agentos.vercel.app/#python-lab)

**Public beta.** The default server shares a single workspace without sign-in. Keep it on localhost. See the [deployment checklist](SECURITY.md) before enabling remote access.

Manage a team of agents from one chat. The browser app opens in Auto Free. Cloud models run on remote hardware, so the browser needs internet access but no model files, GPU, API key or installed app. Anyone with the link can use the browser edition without signing in. The site opens directly to the Command center. The first cloud prompt asks for permission to send the conversation to the model provider.

## New in 5.0

- [Python Lab](https://neuraldata-agentos.vercel.app/#python-lab) runs Python 3.12 locally in a disposable browser worker. Choose an example, open a .py file or enter a script. Press **Run Python** or Ctrl/⌘ + Enter. Use **Stop**, **Copy** and **Save .py** as needed. Save before reloading.
- **Ask AI for a script** opens an editable prompt in the Command Center. This action does not attach your script. For a public example, send the supplied task. When the reply contains a complete Python code block, choose **Review in Python lab**, inspect the draft, then press **Run Python**. The action is available for fenced code in completed agent outputs too. Generated code never runs automatically.
- Turn on **Parallel · 2** in Workflow or select the parallel option when confirming a cloud run. The scheduler starts at most two independent cloud requests at a time, waits for each dependency and skips steps with missing inputs. Unrelated branches can finish if one fails. Leave this off on shared or rate-limited networks.
- The execution viewer opens the last agent when you select a run. **Delete run** confirms before removing stored output. This action cannot recall data sent to remote providers, clear existing chat messages or remove downloaded reports. If browser storage fills up, check the event log and export your result before closing the tab.
- Agent Studio prevents ambiguous names. Browser workflows check duplicate connections, graph size and dependency cycles. Saved workspaces retain the existing storage keys.

### Python Lab boundaries

The static site and local launcher include Pyodide 0.27.7 with CPython 3.12.7. Approximately 14 MB of runtime assets load from this site on first use. Python Lab needs a modern browser with WebAssembly, sandboxed frames and blob workers. It uses an opaque-origin frame and a worker with network restrictions. Each run has a fresh, temporary filesystem. The parent stops the worker after 10 seconds of execution, with a separate 60-second runtime loading limit. Code and captured output are each limited to 16,000 characters. Background tab throttling may delay timeouts.

Use the included Python standard library modules. Interactive stdin, arbitrary package installation, network requests, desktop GUI libraries and host file paths are unsupported. There is no hard memory quota. Review every script before running it, including AI-generated code. Very large allocations can freeze or crash the tab. The legacy FastAPI script endpoint refuses execution even with old environment flags.

## Public deployment

The live site serves static files. Each visitor uses a workspace stored in their browser profile. Sending someone this URL gives them access to the app. To share a team, use the export and import commands below. On a shared computer, use a separate browser profile or a private window and close it when finished. Export anything you want to keep first.

You can reproduce the public release with Python 3.10 or newer. Run these commands from the extracted project directory.

```sh
python public_release.py
python public_release.py --check
```

The first command produces AgentOS-public-site.zip from the prebuilt browser edition using a fixed list of public assets. Choose a new filename with `--output my-site.zip` for later builds. No external package installation is required. The second command checks the live URL without cookies or credentials. It rejects redirects and compares the delivered application code and CSS with this release.

To host your own copy, serve only the extracted contents of the generated static ZIP at the root of an HTTPS domain with public read access. Publish only the static output to the web root. Keep runtime credentials, app databases and private data out of source control. Enable JavaScript and WebAssembly file types and allow outbound requests from the browser to https://api.kilo.ai. Keep any server or paid integrations on a separate protected deployment. Check your copy with `python public_release.py --check https://your-domain.example`. Use a private browser window to try a public question. The access check itself never sends a prompt.

After editing app source, rebuild preview/index.html using TESTING.md before packaging again. The hosting provider controls public access. The browser code requires no sign-in service.

## First run

1. Choose **Ask the model** or enter a public question. Review the disclosure and choose **Send and allow this chat**. The answer streams into the conversation. Check the model ID shown with the completed answer. Stop cancels the browser request. It cannot recall data already sent.
2. Try `@Critic Agent Give one risk of adding a subscription.` to use that agent's instructions. Use **New chat** to clear the conversation and chat approval while keeping the canvas.
3. Choose **Compare viewpoints**, **Apply changes**, **Run workflow** and **Start live run**. The decision editor compares the advocate, skeptic and experiment designer. Watch the status of each role and inspect the outputs under **Executions**. A busy service can take several minutes.
4. Try `export report` for Markdown or `save workflow` to keep the team and objective. Ask `What if Data Analyst fails?` on the default team to inspect downstream dependencies.

## Pick a model

| Choice | How to use it |
|---|---|
| Auto Free | The Kilo gateway chooses a free model per request. This is the default. |
| Super 120B | Select NVIDIA Nemotron 3.5 Super VL for analysis or coding. |
| Lightning 30B | Select NVIDIA Nemotron 3.5 Lightning for everyday tasks and team runs. |
| Liquid LFM3 | Choose the 1.7B model in the chat dropdown for short requests. |
| SmolLM2 135M | Optional offline mode. This compact source package fetches weights on first use. The hosted app fetches about 162 MB of model and runtime assets on first use of this option. |
| Qwen 2.5 0.5B | Optional local model. The first use downloads about 540 MB from Hugging Face. |
| Ollama | Optional full application only. Install a model on the server and set OLLAMA_MODEL. |

The sizes in the selector describe total parameters. The gateway catalog and free slots can change. The cloud interface accepts text. It sends requests directly from the browser to https://api.kilo.ai/api/gateway/v1/chat/completions without cookies, referrers or authorization headers. Only the four free routes listed in app/device.ts are enabled. There is no automatic paid fallback or simulated response. If the gateway is busy, wait for the displayed retry interval or return later. If a model is retired, choose another free route. See [Kilo authentication](https://kilo.ai/docs/gateway/authentication) and the [model catalog](https://api.kilo.ai/api/gateway/v1/models).

## Privacy and limits

**Use only public test prompts on the free service.** Kilo and upstream providers can log prompts and replies or use them for training. Avoid personal data, confidential instructions and credentials. The credential check covers common patterns only. The public site does not synchronize visitor workspaces. Anyone using the same browser profile can see saved runs, notes and workflows. Free model access can be rate-limited by IP.

- Cloud chat sends the current question (up to 4,000 characters), a system prompt and up to six recent messages from successful exchanges with the same model selection, workflow and recipient (up to 2,400 characters per message). A direct request includes the agent name and instructions. The animated brain indicates activity and does not visualize actual model internals.
- Cloud workflows ask for separate approval. The provider receives agent names, roles, instructions, the objective and connected outputs. Saved memory, search and tool calls are disabled. Browser workflows default to one agent at a time. Cloud workflows can opt into two independent agents at a time. Each final review adds a generation. Cloud requests have a two-minute timeout per call and a budget of 2,048 tokens for intermediate agents or 4,096 for chat and final agents, including any provider reasoning. The interface shows answer text only. Providers may return shorter answers.
- The graph editor uses local commands and planning templates. It never executes generated text as code. The optional FastAPI runner supports parallel branches, model planning and permissioned tools. Check all generated claims independently.
- Browser storage keeps workflows, notes and up to 50 runs in plaintext on this device, subject to storage limits. Keep the original tab open while running. Use one tab on browsers without Web Locks. A reload can interrupt a run. In the full application, browser-managed runs live in the current tab. Server workflows, runs and memory use SQLite. An explicit simulation setting remains available in the full server interface for development.
- Browser agents do not have server calculator, live search or automatic Python access. Use Python Lab manually. Dictation can send audio to a browser vendor. Use typed input for offline work.

## Start the ZIP locally

Extract the entire ZIP. With Python 3.10 or newer installed, double-click Start-Windows.cmd or run `py -3 launch.py` in PowerShell. On macOS or Linux run `python3 launch.py`. The launcher serves the prebuilt page and public assets at http://127.0.0.1:8080. To choose another port, pass it after launch.py. Keep the terminal open. Press Ctrl+C to stop it.

**For local inference**, select **SmolLM2 · local** before sending a message. This compact ZIP includes the runtime and tokenizer. First use requires internet to fetch the 137 MB weights from Hugging Face. The browser can cache them for later use. The worker verifies the checksum and runs on CPU with Transformers.js and ONNX Runtime Web. Use a current desktop browser with WebAssembly SIMD and module workers. Serve the page over localhost or HTTPS. Opening the HTML directly does not support local inference. Local models have a short context window, can be slow and may make basic factual errors. They send no prompts to Hugging Face. The local memory switch and memory_lookup permission enable up to two matching excerpts per agent. Local chat generates up to 220 tokens. Intermediate agents get 90 and final agents get 180.

## Command reference

| What you want | Message |
|---|---|
| Inspect the active team and IDs | `team` or `show goal` |
| Speak to one agent | Click a roster name or type `@Critic Agent What could we be overlooking?` |
| Plan a replacement team | `Build a team for testing a mobile app` |
| Change one role | `Rename Critic Agent to QA` then `Instruct QA: Prioritize reproducible failures.` |
| Route work | `Connect Research Agent to Data Analyst` or `Disconnect Research Agent from Data Analyst` |
| Remove a node and its links | `Remove Critic Agent` |
| Set the task | `Set goal: Explain why weekly orders fell from 120 to 84` |
| Control execution | `run workflow`, `status`, `cancel run`, `show results` |
| Keep two versions | Save the original, type `Fork as Alternate strategy`, apply it, then save the copy |
| Share a team | `export team` or `import team` |
| Find more examples | `help` or the Commands button |

Send one command at a time. Enter submits and Shift+Enter adds a line. Approve or discard each proposal before the next edit. A later proposal replaces the pending one. Chat remembers up to 120 messages and 20 undo steps in the current tab. New chat clears the conversation and undo history while retaining the canvas. Reloading also clears unsaved edits. Save explicitly. Undo cannot recall sent data, stop provider billing or roll back saved runs.

## Reuse another team's approach

Type `import team` and choose `examples/launch-review.json` or `examples/bug-triage.json`. Review instructions and apply the draft. Set a new goal before running. Imported graphs get a new ID, no tools and no objective. Export includes the team name, agent names, IDs, roles, instructions and routes. Check text for private information before sharing it. Use unique names and IDs. See CONTRIBUTING.md for the format.

## Optional full-stack provider chat

With both servers running, select a configured server provider in the composer. Commands can still run locally. General questions and direct messages go through the Next.js proxy to the FastAPI chat endpoint. The model receives the question, the first 3,000 characters of the objective, the roster, routes and up to six recent messages for that provider and workflow. Direct requests include the selected specialist's instructions. Messages in a shared thread may include earlier agent replies or results. Start a new chat before changing sensitive topics.

The coordinator can suggest up to ten edits per response. The client tests them on a copy and checks the dependency graph before showing the proposal. The chat endpoint does not save workflows, run tools or launch agents. A specialist reply is text only. For live workflow execution, review the goal, provider and options before pressing **Start live run**. Chat and planning calls themselves can incur costs when a provider is selected. The chat box is never a place for credentials.

## Full application on Windows

Use Node 24 and Python 3.12. In PowerShell, from this folder, open two terminals.

Backend in the first terminal

```powershell
cd backend
py -3.12 -m venv .venv
.venv\Scripts\python.exe -m pip install -r requirements.txt
if (!(Test-Path .env)) { Copy-Item .env.example .env }
.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

Frontend in the second terminal

```powershell
npm ci
npm run build
npm run start -- --hostname 127.0.0.1
```

Open http://localhost:3000. For macOS/Linux, use `python3.12 -m venv .venv`, replace the Windows interpreter path with `.venv/bin/python` and copy the example using `cp -n .env.example .env`. Development also works with `npm run dev -- --hostname 127.0.0.1`.

## Optional server services

Use fresh credentials in backend/.env only. Never reuse keys exposed in earlier chats. Restart FastAPI and refresh after changes. Simulation needs no credentials. Each server workflow uses one selected provider. Choose an available model supporting chat completions, plus tool calling when permissions are granted.

| Feature | Configuration and scope |
|---|---|
| NVIDIA NIM | NVIDIA_API_KEY and NVIDIA_MODEL |
| OpenAI | OPENAI_API_KEY and OPENAI_MODEL |
| Ollama | Set OLLAMA_MODEL to an installed model and adjust OLLAMA_URL to the server's /v1 endpoint if needed. |
| Build team | Server mode asks the selected model for a 3–7 agent graph. Validate roles and explicitly grant tools before running. Save earlier edits first. |
| Web research | Set BRAVE_SEARCH_KEY and enable Web research. Each root searches the first 350 characters of the objective. Search snippets and URLs go to the selected model. Source URLs appear in root outputs. Verify claims against originals. |
| Review & revise | Adds one critique and rewrite per final agent in live mode. This costs extra requests and can still introduce errors. |
| Memory | Import trusted PDF, XLSX, DOCX, CSV, Markdown or text files up to 3 MB. Enable Memory and grant memory_lookup to selected agents. Include distinctive document terms in the task. TF-IDF cosine similarity ranks up to five passages among the last 200 notes. These are sparse lexical vectors. |
| Marketplace | Search presets or publish a specialist's role and instructions to everyone on this installation. Review before installing. Tools are stripped. There are no payments, public storefront or moderation service. |
| Voice | Dictate replaces the objective in browsers supporting speech recognition. Microphone permission and browser service availability apply. |

For documents, extraction stops at 30,000 characters. PDF reads text from up to 20 pages. Excel uses cached values from up to three sheets, 150 rows and 20 columns. No OCR, formula recalculation or exhaustive spreadsheet analysis. The model only sees retrieved passages. Downstream agents can inherit content through connected outputs. Check the graph before sending sensitive information to providers.

## Accounts and cloud hosting

Default local mode uses one workspace without login. To enable sign-in, run `.venv\Scripts\python.exe create_accounts.py` from backend after creating .env. Repeat for each user, then restart. Passwords are prompted privately. User-specific SQLite files live under backend/data. Existing anonymous data stays separate. Sessions last eight hours or until restart. One server process handles up to two simultaneous runs and four concurrent agents per run. Workflows, notes and history are stored in plaintext. The catalog is shared. Back up the data directory and credentials separately.

The public edition and two-terminal setup above need no Docker. For an optional private VM with Docker Compose, provision accounts first. Create root .env from .env.example with APP_ORIGIN set to the exact HTTPS origin without a trailing slash and a fresh long random NEURALDATA_ACCESS_TOKEN. Compose passes the same service token to both containers. Use `docker compose up -d --build`. Terminate HTTPS on the host and reverse proxy to 127.0.0.1:3000 with request size, rate and access limits. Keep FastAPI private. Compose stores workspace databases in the workspace volume. Recreate the API service after changing its environment. Python Lab always runs in the browser. No Docker socket is mounted.

This is a small private deployment design. Use trusted files and templates. There is no durable task queue, distributed session storage, audit system, automatic retry, per-user billing or high-availability failover. Do not expose the service to unrestricted traffic. Jobs can be interrupted by restarts. Review model answers and external source links. See TESTING.md for verification scope.

## Runtime credits

The optional offline weights are from https://huggingface.co/HuggingFaceTB/SmolLM2-135M-Instruct and the optional Qwen distribution is https://huggingface.co/onnx-community/Qwen2.5-0.5B-Instruct. See public/ai/NOTICES.txt for licenses and provenance. The bundled assets are distributed with their upstream licenses. See public/python/NOTICE.txt for the Python runtime and corresponding source links.

## License

Original NeuralData AgentOS code is licensed under the [MIT License](LICENSE), copyright 2026 NeuralData AgentOS contributors. Third-party software, models, runtimes and service access retain their own terms. See THIRD-PARTY-NOTICES.txt, public/ai/NOTICES.txt and public/python/ for notices and license texts. No cloud service access or model rights are granted by the project license.
