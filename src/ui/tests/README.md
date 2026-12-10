# Browser regressions

## Workflow approvals

`/tests/workflow-approval.html` mounts ordinary messages, approval cards,
the project decision handler and the messages hook. Only HTTP is replaced.
The checks cover refinement, stale decisions, failed requests, same-ID REST/SSE
updates and watched approval IDs on reconnect, and run the chat revert fixture.
Screenshots and overflow checks use 1440px and 390px viewports.

In a Node 22 container with UI dependencies installed, start the fixture server
from `src/ui` after the Node tests finish:

```sh
./node_modules/.bin/vite --force --host 0.0.0.0 --port 5174
```

In another shell in the same container, with Playwright and Chromium installed
under `/tmp/browser`, run from `src/ui`:

```sh
node tests/workflow-approval.checks.cjs
```

The script reports `workflow approval browser checks passed at 1440 and 390`
and writes screenshots to `/tmp/workflow-approval-1440.png` and
`/tmp/workflow-approval-390.png`. This fixture does not verify a deployed stand.

`/tests/delegation-approval.html` mounts the real Execution Monitor and replaces
only HTTP. With the same server and browser installation, run
`node tests/delegation-approval.checks.cjs` to check approve and reject refusals,
unknown outcomes, authoritative refresh, and a new explicit decision after refresh.
An unavailable refresh keeps decisions disabled until `Refresh review` succeeds.

## Appearance and monitor confirmations

Open `/tests/dark-surfaces.html` at 1440 and 390 px to check workflow edges,
trace nodes, controls and minimap contrast, trace zoom, and the A2A registry
under all three palettes. In `/tests/project-preferences.html`, use
`?confirmations=running` or `?confirmations=stopped` for the monitor's Russian
confirmation dialogs. The default scenario checks the first workspace display
after profile loading and keeps the active tab and chat draft while settings
change. Use `?savedWarm=1` with the device scheme set to Dark to check that a
saved Warm account preference is applied on the first workspace render. Each
page must report `PASS`.

Open `/tests/device-preferences.html?system=1` to exercise a browser media query
changing between Light and Dark. The fixture changes the host frame's scheme,
checks that System follows it, checks that each manual choice takes priority,
then returns to System. Leave browser-level colour scheme emulation disabled so
the embedded browser can receive the frame's scheme.

## Organizations

Open `/tests/organizations.html` for search by administrator, the status filter,
edit validation, partial save failure and retry, creation, protected system tenants,
and deletion confirmation. It also checks that preview does not persist the gateway,
and common save writes the key, model and explicit unlimited limit. Creation checks
the generated ID, the unlimited default and retry without duplicating the Tenant.
Saved and preview model cards expose their independent price sources. It must report
`PASS`. Only HTTP is replaced.
Use `?pluginValidation=1` to check that an invalid plugin configuration blocks
Save and that correcting it re-enables Save within one editor and across language
changes. The fixture submits the corrected configuration through the sheet.
Use `?show=ready`, `details`, `create`, `empty`, `loading`, `error`,
`metadataError` or `settingsError` for visual inspection; add `&shell=1` to include
the real app sidebar. `/tests/organizations-viewport.html?width=390&show=details`
mounts the page in an actual mobile viewport; use `width=1440` for desktop.
Add `&catalog=idle`, `syncing`, `ready`, `error` or `stale` with `show=details`
to inspect persisted catalog states, including an error without a message.

Open `/tests/inline-model-picker.html` for preview-only filtering, sorting,
unknown reasoning support, the zero-price boundary and pagination. It must report
`PASS` without requesting a persisted catalog.

## Tenant LLM gateway

Open `/tests/tenant-llm.html`, then repeat with `?root=1`, `?create=1`,
`?race=1`, `?raceSwitch=1`, `?validation=1`, `?saveSyncError=1`,
`?pagination=1`, `?slowReload=1`, `?pollRecovery=1`, and `?general=1`.
Each reports `PASS`. These fixtures mount the real tenant settings, tenant
management or general settings page and replace only HTTP. They verify masked
keys, creation and PATCH payloads, key rotation, catalog errors and retry,
fresh model prices and independent sources, search and selection, tenant scope,
version/connection changes while editing, validation recovery and removal of
the browser-only OpenAI key field. `?pollRecovery=1` returns two identical
background request failures, then a ready catalog, to check polling resumes,
clears the error and stops after recovery.

Use `?show=ready`, `empty`, `idle`, `syncing`, `stale`, `error`, `failList`,
`multiple`, `disabled`, `hiddenUrl` or `loading` for visual inspection without
automatic interactions. `/tests/tenant-llm-viewport.html?width=390&show=ready`
mounts the same page in an actual 390px CSS viewport; use `width=1440` for
desktop. Edit gateway opens the shared Sheet; the default model control opens
the real ModelPicker. These illustrative HTTP responses do not use a live key
or modify a stand.

Run project code inside a container, from `src/ui`:

```sh
npm ci
npx vite build --config tests/vite.config.mjs
npx vite preview --config tests/vite.config.mjs --host 0.0.0.0
```

The monitor fixtures also run automatically in UI checks. From `src/ui` in a
container with Node 22 or newer:

```sh
npm ci
npx playwright install --with-deps chromium --only-shell
npm run test:browser:monitor
```

This checks the project page and its Files tab at desktop and phone widths, Run source and
checkpoint navigation, event replay across attempts, delayed project summaries,
chat revert after reload, and approval card versions after a refine.

## Agent copy names

Open `/tests/agent-copy-name.html` and repeat with `?wire=1` and `?default=1`. Each page must
report `PASS`. The fixture mounts the real Agent Configurations screen,
clones an agent, edits its name, and checks the submitted POST and the card
after reloading. The two cases cover a human-readable name and a wire-style
name while retaining the clone ID. The default case checks that Name
matches the card immediately after Clone and saves without editing it,
preserving the separately generated ID. Only HTTP responses are substituted.

Repeat with `?custom-id=1` to edit only the technical ID, and with `?nested=1`
to rename an unsaved draft and clone it again. The copied label must survive
saving, nested IDs must stay valid, and the parent draft must stay unchanged.
Renaming a clone preserves its ID. New agents created from scratch derive an ID
from Name until the first manual ID edit, including clearing the ID field.
The unit cases are in `src/pages/agentIdentity.test.mjs`.

## MCP discovery and import

Open `/tests/mcp-discovery.html`. The page must report `PASS`. It mounts the real
discovery hook and substitutes HTTP responses. It checks that clearing a Docker
image prevents a batch import and leaves the original command for discovery to
validate. It also checks a failed retry, connection edits during a request,
overlapping manual and ZIP requests, resetting the ZIP wizard, and applying a
preset during discovery. The ZIP wizard requires results for its connection. A
matching successful discovery still imports with the current lifecycle settings.

## Run navigation

Open `/tests/run-trace-navigation.html` on the preview server. The page must
report `PASS`. Repeat with `?missing=1` to exercise a source lookup that
returns 404 and succeeds on Retry, and `?absentActive=1` to load the current
Run outside the list response. Use `?long=1` at a narrow viewport to inspect
wrapping. These flags can be combined.

Use `?projectSwitch=1` to switch the mounted monitor across projects while a
summary response is delayed. It checks that requests never mix a new project
with an old Run, old traces disappear, and the late summary cannot replace the
current trace or chat draft.

Use `?checkpointError=403` or `?checkpointError=network` to check that a failed
checkpoint request shows an error and Retry while keeping the recorded ID and
source trace; Retry must load the checkpoint. Use `?checkpointMissing=1` for a
successful lookup with no matching checkpoint, which keeps its distinct empty
message and does not offer an error retry.

The fixture mounts the real ExecutionMonitor, Router and auth provider, and
substitutes only HTTP responses. The project summary contains `current_run_id`
without `run_id`; the source Run is absent from the list response. The router
starts with an old `?run=parent-run` URL. Assertions expand the Runs list
(compact switcher when there are two or more runs), then check the active
trace, the source's own trace and exact checkpoint, no activation, page
navigation or chat remount, and closing with Escape and focus return.
A project with one run keeps its `Open in Jaeger` link in the launch summary
instead of the Runs panel (`?projectSwitch=1`). A delayed source response after switching projects must not
reopen the old details or expose its trace link. The source view replaces
the former source-row focus assertions because it now shows actual details.

The fixture and its HTTP substitution are separate from the application entry
point. Node rendering and HTTP helper tests remain in
`src/components/monitor/RunTraceNavigation.test.mjs`.

## Chat tool groups

Open `/tests/chat-tool-groups.html` on the preview server. Run
`CHAT_TEST_ORIGIN=http://localhost:4173 node tests/chat-tool-groups.browser.cjs`
with Playwright available, or set `PLAYWRIGHT_MODULE` and `CHROMIUM_PATH`.
The fixture mounts the real chat and substitutes HTTP and SSE responses.
It checks collapsed summaries, keyboard disclosure, live appends, late results,
project/run/revert reset, and desktop/mobile wrapping.

## Ontology review

Open `/tests/ontology-review.html`. Run
`ONTOLOGY_TEST_ORIGIN=http://localhost:4173 node tests/ontology-review.browser.cjs`
with Playwright available, or set `PLAYWRIGHT_MODULE` and `CHROMIUM_PATH`. The
driver prints `PASS` and saves desktop and mobile screenshots under
`ONTOLOGY_SCREENSHOTS` (default `/tmp/ontology-screenshots`). It loads the page
from `https://ontology.test` and proxies every request to the origin: the
fixture hashes the ontology attachments with `crypto.subtle`, which browsers
give only to a secure context, so the preview server may be reached by IP.
The fixture mounts the real approval card for an `approve_ontology` gate with
two ontology versions and substitutes only HTTP responses. The driver checks
the schema list and the inspector's highlighted property (`aria-current`), the
version diff, that a historic version cannot be approved, that a refine request
posts the selected element, that an approval of a replaced card posts nothing,
the unknown-outcome path with Refresh, a refresh on an `approval_updated`
event, and mobile width without horizontal overflow.

## Manifest review

Open `/tests/ontology-review.html?manifest=1`. Run
`ONTOLOGY_TEST_ORIGIN=http://localhost:4173 node tests/manifest-review.browser.cjs`
with the same variables as Ontology review; screenshots go to
`MANIFEST_SCREENSHOTS` (default `/tmp/manifest-screenshots`). The fixture
serves an `approve_manifest` gate with three project attachments. The driver
checks that Approve is enabled with no alert, that the table lists the three
attachment ids, that Open file downloads the first one through `?raw=1`, that
the approval posts the attachments without an `attachment_id`, and mobile width
without horizontal overflow.

## Research cards

Open `/tests/research-cards.html`. It is a visual page: it renders every saved
news and knowledge stage message from `src/components/chat/research/fixtures`,
two messages in the new format with a next step, and the brief approval as
pending, stale (served with an empty recorded output), approved and
superseded. Look at each card's title, status line, sources and the step that
follows. Run
`RESEARCH_TEST_ORIGIN=http://localhost:4173 node tests/research-cards.browser.cjs`
with Playwright available, or set `PLAYWRIGHT_MODULE` and `CHROMIUM_PATH`, to
check that the page renders its three groups and both live cards without a
page error or horizontal overflow at 390px, and to save desktop and mobile
screenshots under `RESEARCH_SCREENSHOTS` (default `/tmp/research-cards`). The
card bodies themselves are asserted in the unit tests next to the components
(`src/components/chat/research/*.test.mjs`).

## Project events

Use `/tests/project-events.html?localizedFailure=1` to check localized failure
and completion notifications. The check also verifies that historical failures
and previously completed projects raise no toast and that raw errors remain
available to the project page.

Open `/tests/project-events.html`. The page must report `PASS`. The fixture
mounts the real `useProjectEvents` hook and substitutes only HTTP responses:
the event stream replays history the way the backend route does, then sends
`replay_complete`, then delivers live events. It switches Runs A → B → A after
a revert in A and checks that each Run's Events log holds its own history once,
and that the replayed revert neither prefills nor resets the composer. It then
refreshes between `project_reverting` and `project_reverted` twice. An outcome
that arrives live after the replay prefills and resets the composer once. An
outcome that is both replayed and delivered again from the live queue, as the
route does for an event saved while it reads history, appears once in the
Events log and changes nothing else; after a reload the composer text comes
from the chat revert itself (see Chat revert). The pure revert rules are in
`src/utils/revertEffects.test.mjs`.

Open `/tests/project-summary-races.html` to check delayed summary responses after
resume and Run switching, starts without event IDs, a live start before its
summary arrives, current terminal state, and failed summary reads. It mounts the
real hook and substitutes only HTTP responses and the event stream.

## Chat revert

Open `/tests/chat-revert.html`. The page must report `PASS`. The fixture
mounts the real ExecutionMonitor and substitutes only HTTP responses. It opens
Conversation, clicks Revert to here on a user message, confirms, and reloads the
page (unmounts and mounts it again) while the revert request is unanswered: the
page opens Conversation by itself, the composer holds the message text after the
reload, and it is empty after the next one. It repeats the
reload with the request failing as the page unloads and a project summary that
still carries an older revert's `last_revert_prefill`; the message text wins. A
revert the server has answered, with success or 409, is not restored by a later
reload.

## Approval card versions

Open `/tests/approval-versions.html`. The page must report `PASS`. The fixture
mounts the real ExecutionMonitor and substitutes only HTTP responses, the two
event streams included. It requests changes on a plan card: the faked server
marks the card `superseded` and adds the next version under the feedback. The
replaced card keeps its content, shows `Version 1` and has no actions; the new
card shows `Version 2` and is the only open one, also after a reload. A third
version then arrives over the live streams alone, and approving it resolves
`plan-v3`. The monitor run checks it at 1440px and 390px, including sideways
scrolling. The rendering of every card type is in
`src/components/chat/ApprovalCardV2.versions.test.mjs`. The workflow approval
harness above still fakes a refine that edits the card in place.

## Sign-in session

Open `/tests/sign-in-session.html` in a fresh browser context. It mounts the
real app twice in same-origin frames, shares browser storage, and replaces
HTTP responses. It must report `PASS`. It checks that sign-in returns to the
requested URL, revisiting `/login` waits for the verified profile and opens the
workspace, and the other frame keeps its unsent project request.

Use a fresh context for each of `?case=stale`, `?case=late`, `?case=malformed`,
`?case=reset` and `?case=recovery`. They check submission before the storage event,
competing sign-ins with a late valid or malformed response, the password reset
receipt before and after signing out, and retry or sign-in after a profile failure.

## Project page

Open `/tests/project-localization.html` to verify the localized trace search and
navigation, task changes and reverts, and notification rendering. It uses
the real components with HTTP fixture responses and reports `PASS` after the
interactions succeed.

Use the following `/tests/project-preferences.html` modes to check additional
project localization behavior:

- `?emptyLaunch=empty` and `?emptyLaunch=failed` check that workflow states
  explain why launching is unavailable.
- `?launchCatalog=ready`, `?launchCatalog=stale`, and `?launchCatalog=error`
  check workflow IDs, run-configuration rematching, and model configuration errors.
- `?closeProject` checks the project title in the localized close confirmation.
- `?stopAction=stop`, `?stopAction=cancel`, and `?stopAction=stop-and-revert-latest`
  check that the reason in the project summary follows the selected language and
  the request keeps its original reason.
- `?outcomeFailure=unknown`, `?outcomeFailure=timeout`, `?outcomeFailure=invalid_workflow`,
  and `?outcomeFailure=configuration_error` check failure summaries and original
  technical details for coded and uncoded events.
- `?files=populated` and `?files=empty` check file sections, metadata, the
  preview label, and the empty state.
- `?confirmations=running&revertWarning=snapshot`, `revertWarning=stop`, and
  `revertWarning=event` check that partial file restoration shows a localized
  warning in place of the generic success notification.

Open `/tests/project-preferences.html` to check account preferences on the real
app shell and project monitor. The fixture delays the profile response and
checks that the first project view uses the account palette. It opens the
preference menus with the keyboard and verifies language and palette writes,
focus return, and preservation of the open project, selected tab, and chat
draft across all nine language and palette combinations. It must report `PASS`.

Use `?completed=1` to check the launch summary in Russian and Simplified Chinese,
or `?projectList=1` to check the Russian restart confirmation in the projects list.
With `?oldApi=1`, the profile lacks Warm support. The menu still saves Dark and the
language, and omits Warm.

Open `/tests/project-page.html` at 1440 and 390 px in both device schemes.
The page must report `PASS`. The fixture mounts the real ExecutionMonitor with
HTTP responses for five projects. A finished, deployed project shows its long
request in the outcome band cut to three lines, with Show more and Show less,
and omits it from the header;
the band shows the answer and a link to the app but no files. Its tabs are
Answer, Preview, Files, Plan, Conversation and Details. The preview shell follows
the platform appearance. The fixture loads a transparent document into the actual
preview frame and checks its text contrast in every platform palette while the
frame follows the device scheme. It also checks the side preview in Conversation
when there is room for it. Plan lists the tasks, and Details has no Tasks tab.
In a 328px Files tab, the width a 360px phone leaves, no file row overflows, a
long sandbox path wraps in full, and a sandbox file name wraps only when it has
at least 200px. A running project's task progress opens Plan. A run without a
written answer links to its files with no number until Files has read the
sandbox, then counts its attachment but not the records of generated files; a
run with no files at all loses the link once Files has found none. A project
whose last deploy failed, though it has a host, shows no app anywhere, not even
beside the chat.

Add `?show=deployed`, `running`, `noAnswer`, `noFiles` or `failedDeploy`, and
optionally `&tab=Files` or another tab, to open one project for a screenshot
without the checks.

## Files tab

Open `/tests/project-files.html` at 1440 and 390 px. The page must report
`PASS`. The fixture mounts the real ExecutionMonitor and replaces only HTTP
responses, the sandbox listing and file routes included. It checks that:

- the sandbox is listed when Files opens, not before, then again on Refresh and
  on every reopening, without reading the project again, whatever the run is
  doing; a file written in the sandbox between two reads appears after Refresh;
- the records of generated files are never listed, in any state; uploads stay
  in Uploaded by User; Large Tool Outputs leaves out the stored copy of a saved
  file; the tab badge counts what the sections list;
- Download All as ZIP opens the link the server mints, under `/api`, and the
  page saves nothing itself; a refused link raises a toast that says the ZIP
  failed;
- when the run ends the list stays while its sandbox still runs, and the
  summary counts its files; once the server says the sandbox closed
  (`sandbox_closed`), Download All as ZIP, the badge and the summary's link to
  the files follow without a click, the link with no number since the saved
  files are not listed, and the tab says the sandbox is stopped and when its
  files were saved, whether Files was open, visited earlier or never opened; the
  close reads the sandbox again only on an open tab;
- Stop and revert from the header does the same, whether Files is open or was
  visited earlier, also when the revert leaves the project waiting for
  approval; the approval opening again reads nothing;
- a stopped project offers its saved files without opening them, and its ZIP
  opens none in the page; Show saved files lists them beside the ZIP, says when
  they were saved, and downloads them byte for byte from the saved files; opening Files
  again keeps them, and Refresh reads them again; a sandbox opening again
  (`sandbox_opened`, as a chat reply opens it) replaces them with its live
  list, and its closing brings the stopped state back;
- after the event stream drops and comes back, as it does when the backend
  restarts, the open tab reads the sandbox again;
- folders are not rows; an entry the sandbox cannot send (a `$` in its name, a
  link) is listed with the reason and no Download; tool outputs are a separate
  group, closed until opened or matched by the filter;
- a download saves the exact bytes under the file's name, Cyrillic, spaces and
  no extension included; a missing file or a stopped sandbox raises a toast
  that says so;
- a long path wraps inside its row, and no path shows the old product name;
- a sandbox the server cannot read (closed with nothing saved) offers no ZIP;
  with no sandbox the ZIP is offered for the uploads alone, and with no uploads
  the tab says there are no files yet; a failed list shows an error with Try
  again, beside the other sections or alone, offers no ZIP, and an upload and a
  large tool output still download beside it; a cut list says where it stops,
  adds `+` to its counts and still offers the ZIP; the first list shows a
  loading line and no ZIP.

Use `?show=running`, `empty`, `closed`, `stopped`, `none`, `uploads-only`,
`failed`, `failed-alone`, `unreadable`, `truncated` or `loading` to open one
state without the checks. Add `&tools=open` to open the tool outputs, `&saved=open` to press
Show saved files, or `&download=<path>` to press Download on that sandbox file. The rendering tests are in
`src/components/monitor/WorkspaceFilesSection.test.mjs`, the listing rules and
requests in `workspaceFiles.test.mjs` and `workspaceFilesRequests.test.mjs`
beside it, and which archive records are tool outputs in
`generatedArtifactFiles.test.mjs`.

## Root edits a system workflow

Open `/tests/workflow-system-edit.html` in a window of at least 1024×600; in a
smaller one the minimap covers the canvas and the page asks for a larger window.
The page must report `PASS`. The fixture mounts the real Workflow Builder as
root, reuses the workflow picker search backend and catalogue, answers Delete
with 204 like the backend, and opens the system tenant's HITLTest. With every
field enabled and no clone-to-edit notice, root renames and saves it, edits a
node in the node panel, drops a palette node on the canvas, connects, drags and
deletes it with the Delete key, edits the JSON and takes it back to Visual, and
deletes the workflow after confirming. Each save is checked in the stored
workflow. Last, it opens Example prompts, adds twelve rows and checks that the
canvas keeps its height and the page scrolls it into view, and that the JSON
editor keeps its height too. The fixture switches browser language through
Russian, Simplified Chinese and English and checks Monaco Find, the unsaved
JSON, the cursor, Undo and Redo, and syntax and schema diagnostics. Monaco and
its language resources load locally. In each language, switching the platform
between Light, Dark and Warm keeps the editor's dark scheme, Find, cursor and draft.

Use `/tests/workflow-system-edit.html?viewport=1` at 390 and 1440 px to switch
between all three palettes while editing a node. It checks the canvas and panel
bounds, the graph position and the unsaved node label.

## Run configuration localization

Open `/tests/run-configurations-localization.html`. The fixture mounts the
real page with local HTTP responses and checks load, model, save and delete
errors. It verifies that names stay intact in save requests, notices and
confirmations use display names, and the same screen and existing model error
switch to Simplified Chinese without losing the selected configuration.

## File preview keyboard

Open `/tests/file-preview-keyboard.html` and press Escape at each of the two
prompts. The first key dismisses Monaco Find and the second closes the file
preview. At 390 and 1440 px the fixture switches all three platform palettes,
checks that the file stays open with a dark editor, and checks the loading
announcement and busy state.

## Workflow picker search

Open `/tests/workflow-picker-search.html`. The page must report `PASS`. The
fixture mounts the real Workflow Builder behind `ProtectedRoute` as root and
substitutes only HTTP responses: 40 workflows across seven tenants, shaped like
the production catalogue, with duplicate display names across tenants. Root
switches the tenant picker to All tenants, then the checks open the workflow
picker and type into its search field the way a user would.

It checks the focused search field, the counter and the open workflow kept in
view; tenant groups with root first and system last for an empty search, and a
flat ranked list with a tenant badge per row while searching; word search in any
order across names, wire names and both descriptions, in any case and in
Cyrillic, with highlights and the long-description line; the empty-result
message; no request while typing; arrows, PageUp, Enter and Tab; closing with
Esc and with a press on the canvas, but not in the search field; Backspace,
Delete and arrows in the search field leaving a selected canvas node alone; Esc
outside the closed list left to the field that has focus; Enter or a click on
the open workflow closing the list without loading it again, with and without
unsaved edits, while a workflow of the same name in another tenant still opens;
the unsaved-changes line before and after Save, and Save still refusing a
duplicate name that the search hid.

Repeat with `?tenant=1` to sign in as an urban tenant user, who sees only the
tenant's ten workflows, with no groups or badges, and with `?failList=1` to
fail the workflow list request: the page stays up, shows a localized error,
and the picker still offers New Workflow. The JSON editor is covered by the
system workflow fixture. The rendering tests for the picker panel are in
`src/components/workflow/WorkflowPickerPanel.test.mjs`.

Use `?lateList=1` to hold each workflow list response until the checks have
acted. When root hides the open workflow's tenant, edits made while the list
loads are asked about once it arrives, even when root already confirmed the
close at the click, and Cancel keeps the workflow with its edits while OK closes
it; a workflow opened while the list loads stays open; a list answering an
earlier tenant pick closes nothing; a workflow without edits, or one whose close
was confirmed at the click and that got no edits since, still closes without a
second question; and a list with nothing in it (the `trial` tenant owns no
workflow) opens a new one, while a list that fails to load closes nothing: the
workflow stays open with its edits, even when its close was confirmed at the
click, and the error shows. A tenant pick never closes a workflow that was never
saved. The question names the workflow the way the picker does: masked, or
Untitled when the name is empty.

## Dialog, sheet and checkbox

Open `/tests/dialog-sheet.html`. The page must report `PASS`. It mounts the
real `ConfirmDialog`, `Sheet` and `Checkbox` and checks that a dialog takes
focus, keeps it, hides the page from screen readers and gives focus back to
the button that opened it after Escape, a click outside, Close or confirming.
A dialog opened from a menu item, as the project page's Stop menu does,
must give focus back to the menu's button and leave the page clickable.
It also checks the sizes, shadow and dimming from `DESIGN.md`, that a sheet
submits its form without leaving the page, and that every checkbox, the
shared one and a plain `<input type="checkbox">`, is Ink when on.

The focus checks need a page that has focus. A tab you opened yourself has it;
a headless browser needs focus emulation turned on (in Chrome DevTools
Protocol, `Emulation.setFocusEmulationEnabled`), or the trap check fails.

Use `?theme=dark` or `?theme=warm` to run the checks with that palette.

Use `?show=confirm` or `?show=sheet` to open one of them without running the
checks, to look at it at different widths.

## Users page

Open `/tests/users-page.html`, then `?tenantAdmin=1` and `?failList=1`. Each
page must report `PASS`. The fixture mounts the real Users page and replaces
only HTTP responses; its fake API in `users-page.backend.js` applies the same
rules as `api/auth/routes.py`.

As root, it checks:
- Names and emails are masked. Cards show tenant names and sort by name.
- Cards fit beside the sidebar at 1280px and on a 360px phone.
- Search finds users by name, email or ID. The filters count themselves, list tenants by name, group the sort field and direction under Sort, and clear, with Clear filters in line with the labels. Sorting works.
- Saving sends only the fields that changed; a failed save keeps the sheet open with the server's reason.
- On your own record, access and Active are locked and there is no Delete.
- The create sheet names every problem in an empty form without sending it, catches a mistyped confirmation, and marks a duplicate email on the Email field, with focus there. It then creates a Viewer without a tenant when Same as yours is chosen.
- Reset password and Delete, both opened from the sheet, send the right request. Focus returns to the sheet after a reset and moves to the next user after a delete.

As a tenant admin:
- The page shows only their tenant, with no tenant names or tenant filter.
- A root user opens read-only.
- It offers only the roles the API accepts, and creates users in their own tenant.

With a failed first load, the page says why and Try again loads the users.

Use `?show=cards`, `details`, `self`, `readonly` (with `tenantAdmin=1`), `new`, `errors`, `duplicate`, `password` and `password-errors` (the create sheet scrolled to its password fields), `filters`, `nomatch`, `reset`, `delete`, `failed`, `empty` or `loading` to open one state without running the checks. Add `shell=1` to render it inside the app shell with the sidebar.

## Sandbox health

Open `/tests/sandbox-health.html` with `?status=up`, `down`, `disabled`, or
`missing`. Each case mounts the real status badge and substitutes only the HTTP
response. It must report `PASS` when the Container indicator matches the sandbox status.
