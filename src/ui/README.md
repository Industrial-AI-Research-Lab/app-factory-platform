# UI Overview

This directory contains the React frontend for AppFactory.

## Responsibilities

- Render the project execution UI (chat + graph, tabs, banners, approvals).
- Subscribe to SSE events and `GET /api/projects/{id}` and project them into UI state.
- Enforce "no synthetic UI state": everything visible must be backed by backend data.

## Key components

- `pages/ExecutionMonitor.jsx`
  - Owns project-level state for the UI through `hooks/useProjectEvents.js` and `hooks/useProjectActions.js`.
  - Subscribes to SSE, seeds pending approvals from the project summary, and shows the stopped and recovery states.
- `components/ChatInterface.jsx`
  - Renders the conversation and approval cards.
  - Sends messages with attachments to `POST /api/projects/{id}/messages`; while an approval is pending, the intent router (`api/intent_router.py`) turns feedback-like messages into a refinement of it.
  - Passes approve and reject to the page's `onApprove` / `onReject`.
  - Reverts to a user message (`POST /api/projects/{id}/revert`), and "Stop, Revert & Send" calls `POST /api/projects/{id}/stop-and-revert-latest` before sending.

## Working on the UI

The rules are in [`AGENTS.md` section 3.8](../../AGENTS.md#38-frontend-srcui): [`DESIGN.md`](../../DESIGN.md) is binding, pages are built from `src/components/ui`, and the checks to run before a PR are listed there. This section covers setup and impeccable.

For interface copy and language resources, see the [localization guide](../../handbook/getting-started/ui-localization.md).

### Run it against staging

Node.js 22 or newer. In PowerShell:

```powershell
cd src/ui
npm ci
$env:VITE_API_TARGET = "https://staging.AppFactory.example.com"
npm run dev
```

Open http://localhost:5173 and sign in with your staging account. The dev server sends `/api` to staging. In bash, run `VITE_API_TARGET=https://staging.AppFactory.example.com npm run dev` instead.

Agents, Tools, MCP tools, Users, Tenant settings, Tenant artifacts and Config bundle under `/configurations` need the `tenant_admin` role; Settings and Tenants need `root`. Projects, Workflow Builder, Run configurations and A2A configurations open for any signed-in user; the API may still refuse an action by role (see the routes in `src/App.jsx`). Ask a root user for an account with the role your page needs.

### impeccable

Install it as [`skills/README_MANUAL_INSTALL.md`](../../skills/README_MANUAL_INSTALL.md) shows. Start your agent at the repo root, not in `src/ui`: impeccable treats the folder it starts in as the project, and from `src/ui` it finds neither `PRODUCT.md` nor `DESIGN.md`. Then type `/impeccable <command> <file>`.

| When | Command |
|---|---|
| Find problems on a page | `/impeccable critique <file>` for a UX review with scores; `/impeccable audit <file>` for accessibility, performance and phone layout |
| Bring a page into the design | Ask in plain words: `/impeccable bring <file> into the existing design in DESIGN.md, using components/ui; keep behaviour and copy` |
| Change a flow, not just the look | `/impeccable shape <feature>`. It interviews you first; answer its questions. |
| Fix one aspect | `layout` (spacing and hierarchy), `typeset` (type), `clarify` (copy and error messages), `adapt` (phone widths), `harden` (errors, empty states, long text), `distill` (remove clutter), `onboard` (first run and empty states) |
| Before the PR | `/impeccable polish <file>`. impeccable then tells the agent to run its detector on the changed files; check that it did. |
| Move a repeated pattern into `components/ui` | `/impeccable extract <file>`, only when the task is about shared components |

Don't use:

- the word "redesign": impeccable reads it as permission to replace the whole look;
- `init` or `document`: they rewrite `PRODUCT.md` and `DESIGN.md`, which change only through review;
- `colorize`, `bolder`, `delight` or `overdrive`: they add colour and effects that DESIGN.md's rules forbid, since colour only reports state and primary buttons are Ink;
- `craft`: a deprecated alias.

## Design references

- Business logic and project lifecycle: [`docs/business-logic.md`](../../docs/business-logic.md).
- Human documentation: [`handbook/`](../../handbook/README.md); agent artifacts: [`docs/`](../../docs/README.md).
- UI pages are described in the handbook: routes and roles in [`handbook/reference/ui-pages.md`](../../handbook/reference/ui-pages.md), how to use a page in the how-to and concepts articles it links. The Wiki pages are outdated.

The UI should treat backend data as the source of truth and avoid fabricating messages, approvals, or status that do not exist on the backend.

