# For AI: EasyEDA Pro Command-Line Client

This document describes the command-line client (CLI) built into the EasyEDA Pro desktop client. It is written for **AI Agents** such as Claude Code, OpenCode, QwenCode, or GitHub Copilot, and assumes the executor can run terminal commands and read/write the file system.

> **This document may lag behind the installed client.** Command names, options, API signatures, and design-file fields change between versions. The installed client's `--help` output and its `doc` command family are always authoritative. If this document conflicts with the installed client's output, the installed output wins.

## When to Use

Read this document and follow its workflow when the user request matches one of the following intents:

- "Drive EasyEDA Pro from the command line / with a script"
- "Draw a schematic or PCB automatically through the API"
- "Generate an EasyEDA Pro project file (`.eprj3`) directly"
- "Export a netlist, BOM, Gerber, STEP, or screenshot from an EasyEDA Pro project"
- Any other request that requires operating the EasyEDA Pro editor programmatically

> **Recommended setup: semi-offline mode with a local project.** Run the desktop client in semi-offline mode and create a local `.eprj3` project, then operate that project through the CLI and its APIs. Do not have the AI read or write the `.eprj3` files directly: the editor keeps them in two-way sync, so concurrent disk edits can race the editor and corrupt the project.

## 1. Hard Facts and Constraints

| Constraint | Description |
| --- | --- |
| Product | EasyEDA Pro desktop client. The browser / online edition does **not** support the session and bridge features described here |
| Executable | Everything is provided by the client executable. The same binary starts the GUI and serves the CLI |
| Bridge | Commands that act on an editor window talk to it through a local bridge; only one bridge is active at a time. `--help`, `doctor`, `doc api`, `doc format` and `format validate` work without a running editor |
| Session | One editor window equals one session. `open` creates a session and returns its session ID; all later commands need that ID |
| Programmatic backend | The running editor is treated as a programmable backend. Anything you can do with the GUI can generally be done from a script |
| Design format | `.eprj3` is a folder-based project format with two-way sync: editor saves land on disk immediately, and disk edits are re-read by the editor |
| Response envelope | **Every** command returns the same JSON envelope. Only the top-level `ok` field must be checked |
| Version reference | This document is based on the Windows client. The CLI help header prints the exact version |

### 1.1 Capabilities

- Open or create projects, and manage multiple editor windows (sessions).
- Execute JavaScript inside the editor, which gives access to the entire [extension API](https://prodocs.easyeda.com/en/api/reference/pro-api.html).
- Query the extension API reference and the design file format reference.
- Return results as uniform JSON, so scripts and AI agents can parse them.
- Run as an [MCP](https://modelcontextprotocol.io/) server, so it can be used directly as a tool by an AI Agent.

### 1.2 Concepts

| Concept | Description |
| --- | --- |
| Session | One editor window. Created by `open`, which returns the session ID |
| Invocation | A piece of JavaScript executed inside a given session through `invoke` |
| Bridge | The local service provided by the client process. The client executable communicates with the editor through it |

### 1.3 Source APIs (Preferred for Building Designs)

Use the **Source** API (`SCH_SourceDocument`, `SCH_SourcePrimitiveComponent`, ...) to build and
edit designs. It is fast, does not render the canvas on every write, gives exact geometry control,
and does not merge or snap wire endpoints, so endpoints must match exactly.

**Public schematic Source classes.** There
is no implicit "current page" in the Source layer: document-level methods take an identity
object carrying `projectId`, `schematicName` and `pageName`, while `waitForPersistReady` takes
just `projectId`:

| Class | `callPath` | Methods |
| --- | --- | --- |
| `SCH_SourcePrimitiveComponent` | `sch_SourcePrimitiveComponent` | `add` `addNetFlag` `update` `updateAttribute` `replace` `remove` `removeNetFlag` `get` |
| `SCH_SourcePrimitiveWire` | `sch_SourcePrimitiveWire` | `add` `remove` `removePinWires` |
| `SCH_SourcePrimitiveAttribute` | `sch_SourcePrimitiveAttribute` | `addNetLabel` `updateNetLabel` `removeNetLabel` |
| `SCH_SourcePin` | `sch_SourcePin` | `getGeometry` `setNoConnect` |
| `SCH_SourceDocument` | `sch_SourceDocument` | `getPersistState` `waitForPersistReady` `getFunctionGroups` `transformFunctionGroup` `removeFunctionGroup` |
| Primitive helpers | `sch_SourcePrimitiveArc` / `...Circle` / `...Polygon` / `...Rectangle` / `...Text` | Add / remove primitives (verify signatures with `doc api`) |

`SCH_SourcePin.getGeometry()` returns `side`, `length`, `direction` and `bodyBBox` for every
pin, which is what you need to route wires correctly. Read pin geometry with this API;
never compute pin coordinates yourself.

**Async semantics.** `ok:true` from a Source `add` / `update` means only that the change was
written to the Source data. Netlist, DRC and region queries refresh **asynchronously**,
typically in about one second. For immediate verification use the Source `get` /
`getGeometry` methods; otherwise wait about one second and retry. A stale snapshot taken
right after a write is not a failed write.

**Wait APIs: four different barriers, do not conflate them.**

| API | What it waits for | When to use |
| --- | --- | --- |
| `SCH_SourceDocument.waitForPersistReady({ projectId, docIds?, timeoutMs? })` | Source data flushed to disk for a folder project: `pendingDocs` empty and `pendingManifest` false | After Source writes, before reading `.esch2` / `.epcb2` from disk, closing a project, or handing files to another process. `timeoutMs` defaults to `30000`, max `120000` (invalid values fall back to `30000`). `PERSIST_TIMEOUT` is retryable (raise `timeoutMs` up to the cap); `PERSIST_FAILED` is a real failure; `INTERNAL_ERROR` is a kernel error; cloud / non-folder projects return `{ notApplicable: true }`, which is success. `getPersistState({ projectId })` is the non-blocking snapshot |
| `SCH_Document.waitForAllDocsConsistent()` | Canvas / topology rebuild after schematic edits | Before DRC, netlist, region or rendered-image queries that read the rebuilt canvas |
| `DMT_Project.waitForReady()` | Project tree populated | After `createProject()` / `openProject()`, before reading the tree back with `getCurrentProjectInfo()` |
| `DMT_EditorControl.waitForDocumentReady(tabId)` | A document / tab finished opening | After `openDocument()`, before interacting with that tab |

Disk flush and canvas rebuild are independent chains; choose the barrier for the side your
next operation depends on, and do not use a fixed sleep as a substitute.

**PCB and DMT Source classes have no callable signatures in `doc api`** (marked @alpha or
absent from the help namespace). Verify them with the installed client before use; never copy a
signature from a document. Use the schematic Source classes above.

## 2. Rules and Verification Checkpoints

Follow these rules when acting on the user's behalf:

1. **Use `invoke` for all editor scripting.** The CLI opens all permissions by default, so scripted code can read and write local files and access system interfaces without any extra flags. Mind the ~32 KB OS command-line limit and use `--code-file` for large sources.
2. **Use forward slashes in paths** (`C:/Users/...`). Backslashes are easily mangled when passed through shells and JSON.
3. **Only write inside the project directories.** Confirm the target is inside `APP_PROJECT_DIR` before writing.
4. **Never compute pin coordinates yourself.** Read them back with `SCH_SourcePin.getGeometry()`

5. **Batch large component sets.** Invoke in batches of 20 to 25 components so the timeout budget stays comfortable.
6. **Wait for the editor to settle.** Prefer readiness barriers over fixed sleeps, and use the right one: `SCH_SourceDocument.waitForPersistReady({ projectId })` for disk flush, `SCH_Document.waitForAllDocsConsistent()` for the canvas rebuild before DRC / netlist / rendering, `DMT_Project.waitForReady()` for the project tree, and `DMT_EditorControl.waitForDocumentReady(tabId)` for a tab (section 1.3).
7. **Verify every key command.** Check `ok` in the response, and check that artifacts exist on disk, before moving on or reporting completion.
8. **Keep evidence.** Persist the returned JSON of each step to disk.
9. **Close sessions.** Run `session close --destroy` when a session created by the CLI is no longer needed, so windows do not pile up. Never close or abort a session the user opened unless they ask for it: closing destroys its window and may discard unsaved edits.
10. **Discover, do not guess.** Read `--help` before running a command, and `doc api` / `doc format` before writing API or design-file code. The installed client is the only authority; older examples and online pages may lag.
11. **Announce long operations** to the user before running them.

## 3. Information to Confirm with the User

Before executing, confirm the following with the user:

1. Target project directory (or the project to open).
2. What to build or export (schematic, PCB, netlist, BOM, Gerber, STEP, screenshot, ...).
3. Whether an existing project should be modified, or a new project created.
4. Values that require user decisions (project friendly name, project name, description, and similar) -- do not invent them.

Also remind the user that GUI-only steps (for example, importing an `.eext` extension) can only be performed by the user, and that the online edition is not supported.

## 4. Environment Preparation

### 4.1 Locate the Executable

The command-line client is built into the EasyEDA Pro desktop client and does not need a separate installation. Download and install the client from the [download page](https://easyeda.com/page/download).


The executable is `easyeda-pro` (the domestic edition is named `lceda-pro`). All examples
below use `easyeda-pro`.

After installation, the executable is usually located at (Windows x64 shown here):

```
C:/Program Files/easyeda-pro/easyeda-pro.exe
```

The installer adds that directory to the system `PATH`, so the executable normally works directly in a terminal. If the command is not found, either add the installation directory to `PATH`, or use the full path to the executable.

Specific versions are available from the [client release history](https://prodocs.easyeda.com/en/faq/client-version/) page.

Verify the executable before anything else. The first line of the help output is the product name and version:

```shell
easyeda-pro --help
```

> If the executable is missing entirely, stop and ask the user to install the EasyEDA Pro desktop client. Do not attempt to download or install it yourself.

### 4.2 Verify the Runtime Environment

```shell
easyeda-pro doctor
```

```json
{
	"ok": true,
	"value": {
		"endpoint": "EasyEDAProf126dbc1",
		"connected": false,
		"bridgeVersion": null,
		"versionMatch": null,
		"resultChannel": null
	},
	"logs": [],
	"durationMs": 207
}
```

- `connected: false` means no editor is running. Open an editor window and the field becomes `true`.
- If the endpoint never becomes connected, tell the user to launch EasyEDA Pro manually, then retry.

The same environment can be inspected from inside a script:

```javascript
return {
	isClient: eda.sys_Environment.isClient(),
	isHalfOfflineMode: eda.sys_Environment.isHalfOfflineMode(),
	version: eda.sys_Environment.getEditorCurrentVersion()
};
```

- `SYS_Environment.isClient()` determines whether the current environment is the desktop client.
- `SYS_Environment.isHalfOfflineMode()` determines whether the client runs in semi-offline mode.
- `SYS_Environment.getEditorCurrentVersion()` returns the current editor version.

### 4.3 Project Storage Directory

In semi-offline / fully-offline mode the overseas client's data directory is:

```
%USERPROFILE%\Documents\EasyEDA-Pro
```

Confirm the actual directory from the installed client's `config.json` rather than assuming
this path.

The `config.json` file in that directory records path configuration. `APP_PROJECT_DIR` holds the project directory list:

```json
{
  "APP_PROJECT_DIR": [
    "C:\\Users\\username\\Documents\\EasyEDA-Pro\\projects",
    "C:\\Users\\username\\Documents\\EasyEDA-Pro\\example-projects"
  ]
}
```

The `SYS_FileSystem` APIs are constrained by the client's path whitelist, which is based on these roots and their subdirectories; `SYS_FileSystem.getProjectsPaths()` returns the same list from inside a script. Windows opened by `open` carry a session id that can bypass the whitelist for CLI-driven invocations. Writing exported artifacts into `projects\<project name>\` remains the path of least resistance.

### 4.4 Response Envelope

All commands return the same JSON structure:

```json
{
	"ok": true,
	"value": {},
	"logs": [],
	"durationMs": 12
}
```

On failure:

```json
{
	"ok": false,
	"error": {
		"code": "EXECUTION_ERROR",
		"message": "..."
	}
}
```

Normally only the outermost `ok` field needs to be checked when processing the result.
Two exceptions: for `invoke`, `ok:true` means the code ran, not that the business
operation succeeded (inspect `value`); for `format validate`, `ok:true` can coexist with
`value.ok:false` when validation errors were found (inspect `value.summary` / `value.problems`).

## 5. Command Reference

### 5.1 Viewing Help

```shell
easyeda-pro --help
```

```
EasyEDA Pro 4.1.x.abcdef01

Usage:
  easyeda-pro <command> [options]
  easyeda-pro [global flags]

Commands:
  activate          Bring the server window up and focus it (--new-window <boolean>)
  open              Open a project and return its session id; .eprj3 folder projects
                    stay in two-way sync; without --path open a bare editor
                    (--headless for a hidden render)
  stop              Gracefully stop the server
  doctor            Probe the endpoint and report its identity

  session/          Manage sessions (every editor window has one: CLI- or user-opened)
    list            List sessions (origin cli/user, project path, window title)
    close           Close any session; --destroy also closes the window
    abort           Force-kill a session (last resort; unsaved edits are lost)

  mode/             Manage the run mode
    switch          Switch offline <-> half_offline (global, immediate, persisted)
    query           Report the current mode (offline / half_offline / online)

  invoke            Invoke a registered function by name
                    (source runs on the editor command space)
  functions         List extensions known to the session (--session <id>)

  doc/              Query the editor API reference (eda / external / format)
    api             Query the eda namespace progressively (surface / class / method),
                    or find classes/methods by keyword with --search
    external        Query the external namespace (extension-injected; needs a session)
    format          Query the design-format reference progressively, or --search

  format/           Format-data utilities
    validate        Validate a complete eprj3 source file (structure, JSON, headers,
                    required fields, cross-atom references and grouping)

Global flags:
  --help              Show help for any command:  easyeda-pro <command> --help
  --search <query>    Fuzzy-search commands when unsure of the name
  --mcp stdio|http    Start MCP server (details: easyeda-pro --mcp --help)
```

### 5.2 Search the API

Search API classes, methods and design-format types by keyword:

```shell
easyeda-pro doc api --search createBoard
easyeda-pro doc format --search stroke
```

`doc api --search` returns `{ name, comment, visibility, matchedMethods }`, so a query such as
`createBoard` resolves to `DMT_Board` with `matchedMethods: ["createBoard"]`. Use English
keywords, then open the exact class / type with `--class-name` and `--method-name`.
### 5.3 Subcommand Help

Every command documents its own usage through `--help`:

```shell
easyeda-pro open --help
```

```
open

Open a project and return its session id; .eprj3 folder projects stay in two-way sync with the editor (disk edits reload automatically, editor saves land on disk automatically); without --path open a bare editor (visible window; --headless for a hidden render)

Usage:
  easyeda-pro open [--path <value>] [--headless <boolean>]

Options:
  --path       Project file path (.eprj/.eprj2/.eprj3/.elib); omit to open a bare editor with no project
  --headless   Open without a visible window (hidden render); default opens a GUI window (default: false)
```

```shell
easyeda-pro invoke --help
```

```
invoke

Invoke a registered function by name (source runs on the editor command space). ok:true means the code ran, not that the operation succeeded

Usage:
  easyeda-pro invoke --session <value> [--code <value>] [--fn <value>] [--args <value>]
                     [--timeout <value>] [--code-file <value>]

Options:
  --session    Session id (string, or positive integer)
  --code       Source snippet (async function body), reads args via __CLI__.args; an OS command-line
               limit (~32 KB on Windows) is enforced before the CLI starts; use --code-file for large sources
  --fn         Function name (default: run)
  --args       Call arguments as a JSON object (e.g. '{"a":1}'), exposed as __CLI__.args; non-object values are rejected
  --timeout    Invocation budget in ms (integer, 1-86400000; default 60000). On expiry the code is NOT interrupted and its late result is discarded
  --code-file  Read source from a file instead of --code (use '-' for stdin)
```

The remaining subcommands work the same way, for example `easyeda-pro session list --help`, `easyeda-pro mode switch --help`, `easyeda-pro format validate --help`, `easyeda-pro doc api --help`, or `easyeda-pro --mcp --help`.

### 5.4 Managing Sessions

`open` opens a new editor window and returns its session ID:

```shell
easyeda-pro open
```

```json
{
	"ok": true,
	"value": {
		"sessionId": "9aca2242-79bb-4e2b-9d03-754316927f96",
		"renderId": 1,
		"path": "",
		"headless": false
	},
	"logs": [],
	"durationMs": 1381
}
```

A project path can be supplied, and `--headless` opens the window hidden:

```shell
# Open a specific project (.eprj3 folder projects sync in both directions automatically)
easyeda-pro open --path "C:\Users\username\Documents\EasyEDA-Pro\projects\MyBoard\MyBoard.eprj3"
```

```shell
# Hidden window (no GUI rendering)
easyeda-pro open --headless true
```

List existing sessions:

```shell
easyeda-pro session list
```

```json
{
	"ok": true,
	"value": [
		{
			"sessionId": "9aca...",
			"renderId": 1,
			"status": "alive",
			"headless": false,
			"origin": "cli",
			"path": null,
			"title": "EasyEDA Pro - V4.1.x"
		},
		{
			"sessionId": "3c66...",
			"renderId": 4,
			"status": "alive",
			"headless": false,
			"origin": "cli",
			"path": "C:\\...\\FMT_Test\\FMT_Test.eprj3",
			"title": "FMT_Test | EasyEDA Pro"
		}
	]
}
```

Close any session. `--destroy` controls whether the window is also closed:

```shell
easyeda-pro session close --session 9aca2242-79bb-4e2b-9d03-754316927f96 --destroy
```

> For a CLI-opened **visible** window, `session close` ends the session but leaves
> the window open and usable unless `--destroy` is passed; windows the user opened are destroyed
> by default. In scripts and any `open` loop, always pass `--destroy` so windows do not pile up.
> `session abort --session <id>` is the last resort for a stuck session: it force-kills the window,
> discards unsaved edits, and also removes user-opened windows from the list.

### 5.5 Running as an MCP Server

The CLI can run as an MCP server and be used directly as a tool by an AI Agent:

```shell
# Local client (Claude Code / Cursor, etc.)
easyeda-pro --mcp stdio
```

```shell
# Remote / browser-based agent
easyeda-pro --mcp http --port 3030 --token <token> --host 127.0.0.1 --cors <origin>
```

| Option | Description |
| --- | --- |
| `--host <addr>` | Bind address, default `127.0.0.1` |
| `--port <port>` | Listen port, default `3030` |
| `--token <token>` | Bearer token required on every request |
| `--cors <origin>` | Allowed CORS origin |

To expose `--mcp http` beyond localhost, bind an explicit `--host` and set `--token`; an open port without a token exposes the editor to every client that can reach it.

## 6. Executing JavaScript

`invoke` runs a piece of JavaScript inside a given session. It is the core capability of the CLI: through it, the whole extension API is reachable.

### 6.1 Minimal Call

```shell
easyeda-pro invoke --session <SESSION_ID> --code "return 1 + 1"
```

```json
{
	"ok": true,
	"value": 2,
	"logs": [],
	"durationMs": 4
}
```

### 6.2 Use Code Files

Long code is hard to maintain when written inline. Save it as a `.js` file and pass it in:

```shell
cat > probe.js <<'EOF'
const out = {};
out.client = eda.sys_Environment.isClient();
out.version = eda.sys_Environment.getEditorCurrentVersion();
out.projectCount = (await eda.dmt_Project.getAllProjectsUuid()).length;
return out;
EOF

easyeda-pro invoke --session $S --code-file probe.js
```

> Current CLI: prefer `--code-file probe.js` (or `--code-file -` to read stdin) for file-based
> sources. `--code` is limited by the OS command-line length (~32 KB on Windows); an oversized
> value fails at spawn with `ENAMETOOLONG` and no JSON envelope.

### 6.3 Essential Options

| Option | Description |
| --- | --- |
| `--timeout <ms>` | Timeout of a single invocation in ms: integer `1-86400000`, default `60000`. On expiry the CLI stops waiting but the code is **not** interrupted and its late result is discarded. Raise it for batch operations |
| `--code-file <path>` | Read the source from a file (`-` = stdin). Use it for large/generated sources: the OS command-line limit (~32 KB on Windows) is enforced before the CLI starts and an oversized `--code` fails at spawn with `ENAMETOOLONG` and no JSON envelope |

### 6.4 Passing Arguments

`--args` passes JSON into the code, which reads it through `__CLI__.args`:

```shell
easyeda-pro invoke --session $S \
  --args '{"designator":"R1","x":1000,"y":800}' \
  --code 'const a = __CLI__.args; return a.designator + "@" + a.x + "," + a.y;'
```

```json
{
	"ok": true,
	"value": "R1@1000,800",
	"logs": [],
	"durationMs": 6
}
```

### 6.5 Code Contract

The supplied code is treated as an async function body, so:

- Use `return` to produce a result; the value is serialized to JSON and sent back.
- `await` may be used directly.
- Prefer forward slashes in paths (`C:/Users/...`), to avoid escaping problems when passing through different shells.

```javascript
// Recommended path style
const DIR = 'C:/Users/username/Documents/EasyEDA-Pro/projects/MyBoard/';
```

### 6.6 Retrieving Files

Some export APIs return `File` or `Blob` objects, for example screenshots, BOMs, STEP files, and netlists. To send such content back through JSON, convert it to a Base64 string first:

```javascript
function toB64(b) {
	return new Promise((res) => {
		const fr = new FileReader();
		fr.onload = () => res(String(fr.result).split(',')[1] || '');
		fr.readAsDataURL(b);
	});
}
```

The example below gets a schematic PNG file and converts it to Base64:

```javascript
const f = await eda.sch_ManufactureData.getPngFile('MySchematic', { width: 1400 });
return { name: f.name, size: f.size, b64: await toB64(f) };
```

### 6.7 Writing Files

A simpler approach is to write files straight into the project directory with the `SYS_FileSystem` APIs:

```javascript
const f = await eda.pcb_ManufactureData.get3DFile('MyBoard', 'step', ['Component Model'], 'Outfit', true);
await eda.sys_FileSystem.saveFileToFileSystem(
	'C:/Users/username/Documents/EasyEDA-Pro/projects/MyBoard/MyBoard.step',
	f,
	undefined
);
// Parameters: uri, fileData, fileName.
// There is no `force` argument; check the returned boolean and, when overwrite
// behavior matters, delete the existing file first with deleteFileInFileSystem.
```

Frequently used file-system APIs:

| API | Description |
| --- | --- |
| `saveFileToFileSystem(uri, fileData, fileName?)` | Writes a file. If `uri` ends with `/` it is treated as a directory and `fileName` decides the final name; otherwise `uri` is a complete file name and `fileName` is ignored. Returns a boolean; there is no `force` parameter |
| `readFileFromFileSystem(uri)` | Reads a file, returning a `File` object |
| `listFilesOfFileSystem(folderPath, recursive?)` | Lists a directory |
| `deleteFileInFileSystem(uri, force?)` | Deletes a file |
| `getProjectsPaths()` / `getEdaPath()` / `getLibrariesPaths()` | Returns the various root directories |

## 7. Querying API Documentation

The extension API has several hundred classes. Its documentation is organized by progressive disclosure: list the classes first, then the methods of one class, then the full signature of a single method.

### 7.1 List All Classes

```shell
easyeda-pro doc api
```

The command returns `value.types`, an array of `{ name, comment, visibility }` covering
classes, interfaces, enums and types. Class names are grouped by domain prefix:

| Prefix | Domain |
| --- | --- |
| `DMT_` | Document tree / project / board / schematic / PCB / editor control |
| `SCH_` | Schematic primitives (Component / Wire / Pin / Text / Drc / Netlist / ManufactureData) |
| `PCB_` | PCB primitives (Component / Pad / Line / Via / Polyline / Pour / Drc / ManufactureData / Layer / Net) |
| `LIB_` | Device library (Device / Symbol / Footprint / Classification) |
| `SYS_` | System (FileSystem / Dialog / Window / Setting / Environment / MessageBus) |
| `E*_` | Enumerations |

### 7.2 List the Methods of a Class

```shell
easyeda-pro doc api --class-name DMT_Project
```

```json
{
	"ok": true,
	"value": {
		"title": "Document tree / Project management class",
		"methods": [
			{ "name": "createProject", "comment": "Create Project" },
			{ "name": "openProject", "comment": "Open project" },
			{ "name": "getCurrentProjectInfo", "comment": "Get detailed properties of Current project" }
		],
		"callPath": "dmt_Project"
	}
}
```

The `callPath` field is the property name of the class on the `eda` object, so methods of `DMT_Project` are called as `eda.dmt_Project.createProject(...)`.

### 7.3 Read the Full Signature of a Method

```shell
easyeda-pro doc api --class-name DMT_Project --method-name createProject
```

```json
{
	"ok": true,
	"value": {
		"title": "Create Project",
		"params": [
			{ "name": "projectFriendlyName", "type": "string", "description": "Project friendly name", "required": true },
			{ "name": "projectName", "type": "string", "description": "Project name; must be unique; letters a-z, digits and hyphens only; auto-generated when omitted", "required": false },
			{ "name": "teamUuid", "type": "string", "description": "Team UUID; omitted means personal project" },
			{ "name": "folderUuid", "type": "string", "description": "Folder UUID; omitted means the root folder" },
			{ "name": "description", "type": "string", "description": "Project description" },
			{ "name": "collaborationMode", "type": "EDMT_ProjectCollaborationMode", "description": "Collaboration mode" },
			{ "name": "fileFormat", "type": "EDMT_ProjectFileFormat", "description": "Project file format, EPRJ3 by default; only effective in the client's semi-offline / fully-offline mode" }
		],
		"returns": { "type": "string | undefined", "description": "Project UUID, if it is undefined creation fails" },
		"isAsync": true,
		"example": "...(a directly runnable example)..."
	}
}
```

Many methods ship with a directly runnable example, but not all. Check the returned JSON for
an `example` before relying on one; when it is absent, derive the call from the parameter types
instead.

### 7.4 Inspect an Enumeration

```shell
easyeda-pro doc api --class-name EPCB_LayerId
```

```json
{
	"ok": true,
	"value": {
		"name": "EPCB_LayerId",
		"comment": "Layer ID",
		"values": [
			{ "name": "TOP", "value": 1, "description": "Top layer" },
			{ "name": "BOARD_OUTLINE", "value": 11, "description": "Board Outline layer" }
		]
	}
}
```

### 7.5 Query the Design File Format

The design file format reference is queried through the `doc format` subcommand. See section 9.4 for usage.

```shell
easyeda-pro doc format
```

```shell
easyeda-pro doc format --class-name TMSchComponent
```

## 8. Workflow A: Drawing a Schematic with the Extension API

This workflow builds a voltage-divider and filter circuit from scratch with the Source APIs
(section 1.3), then exports the netlist, the BOM, and a screenshot.

Typical flow: **check the CLI -> create/open a project -> draw the schematic -> PCB layout and
routing -> clear DRC -> export Gerber / BOM / pick-and-place -> place the order (or hand the
files off for ordering).** Section 8.1-8.6 cover the schematic, 8.7-8.11 the checks and
schematic exports, 8.12 the PCB, 8.13 the manufacturing exports, and 8.14 ordering.

```text
VCC --+-- R1(1kOhm) --+-- MID -- R2(10kOhm) --+-- GND
      |               |                       |
      |               +-- C1(100nF) ----------+   (C1 in parallel with R2)
      |
      +-- R3(1kOhm) --------------------------+   (R3 shunts VCC to GND)
```

### 8.1 Create a Session

```shell
easyeda-pro open
export S=9aca2242-79bb-4e2b-9d03-754316927f96
```

### 8.2 Create a Project

`DMT_Project.createProject()` creates an empty project and `DMT_Project.openProject()` opens it.
Create the schematic, its page, the PCB and the board explicitly, then wait for the project tree
before reading it back:

```javascript
// step1_create_proj.js
const uuid = await eda.dmt_Project.createProject(
	'MyBoard', // friendly name
	'my-board', // project name (letters / digits / hyphens)
	undefined, // team, empty means personal
	undefined, // folder, empty means root
	'Tutorial sample project', // description
	undefined, // collaboration mode
	EDMT_ProjectFileFormat.EPRJ3 // folder project format
);
await eda.dmt_Project.openProject(uuid);
await eda.dmt_Project.waitForReady();

const schUuid = await eda.dmt_Schematic.createSchematic();
const pageUuid = await eda.dmt_Schematic.createSchematicPage(schUuid);
const pcbUuid = await eda.dmt_Pcb.createPcb();
const boardName = await eda.dmt_Board.createBoard(schUuid, pcbUuid);
await eda.dmt_Project.waitForReady();

return { uuid, board: boardName, schematic: schUuid, page: pageUuid, pcb: pcbUuid };
```
```shell
easyeda-pro invoke --session $S --code-file step1_create_proj.js
```

```json
{
	"ok": true,
	"value": {
		"uuid": "5d3ca5e2...",
		"board": "Board1",
		"schematic": "7a1c9e3b4d82f506",
		"page": "429e4af1f4a665c3",
		"pcb": "509258b8ebfffb42"
	},
	"logs": [],
	"durationMs": 2611
}
```

Saving the documents writes their source files under `projects/MyBoard/`. Read the actual file names from disk.

### 8.3 Search for Devices

`LIB_LibrariesList.getSystemLibraryUuid()` returns the system library UUID, and `LIB_Device.search()` searches for devices in a library:

```javascript
// step2_search.js
const sysLib = await eda.lib_LibrariesList.getSystemLibraryUuid();
const items = await eda.lib_Device.search('0603WAF1001T5E');
return {
	systemLibrary: sysLib,
	first: {
		name: items[0].name,
		uuid: items[0].uuid,
		lcsc: items[0].otherProperty?.supplierId, // see getByLcscIds for exact LCSC lookup
		libraryUuid: items[0].libraryUuid
	}
};
```

```json
{
	"ok": true,
	"value": {
		"systemLibrary": "0819f05c4eef4c71ace90d822a990e87",
		"first": {
			"name": "0603WAF1001T5E",
			"uuid": "18db11499a04403ba8c98e2f7a687fbc",
			"lcsc": "C21190",
			"libraryUuid": "0819f05c4eef4c71ace90d822a990e87"
		}
	},
	"durationMs": 7282
}
```

> In half-offline mode the system library's queries go online and it contains many real devices
> with LCSC numbers, footprints and 3D models. `search()` is fuzzy and can return near matches or
> community pseudo-numbers, so do not assume every hit is an exact part: use `getByLcscIds()` /
> `searchByProperties()` for exact LCSC parts and `batchSearchDevices()` for bulk selection before
> feeding results into placement APIs.

The devices used in this example:

| Device | LCSC part number | Description |
| --- | --- | --- |
| `0603WAF1001T5E` | C21190 | 1kOhm 0603 |
| `0603WAF1002T5E` | C25804 | 10kOhm 0603 |
| `CC0603KRX7R9BB104` | C14663 | 100nF 0603 |

### 8.4 Place Components and Net Flags with Source APIs (Preferred)

Source writes address documents by name, so you do not have to open a page first. Read
`projectId`, `schematicName` and `pageName` from `getCurrentProjectInfo()` (note that
`pageName` is a name, not the page UUID) and pass them to every call. Each `invoke` is a
fresh JavaScript function body, so re-derive this context (or pass ids with `--args`) in
every snippet; variables do not persist between invocations.

```javascript
// step3_place_source.js
const p = await eda.dmt_Project.getCurrentProjectInfo();
const ctx = {
  projectId: p.uuid,
  schematicName: p.data[0].schematic.name,
  pageName: p.data[0].schematic.page[0].name
};
const LIB = '0819f05c4eef4c71ace90d822a990e87';
const R1K = { libraryUuid: LIB, name: '0603WAF1001T5E' };
const R10K = { libraryUuid: LIB, name: '0603WAF1002T5E' };
const C100 = { libraryUuid: LIB, name: 'CC0603KRX7R9BB104' };

const placed = [];
for (const [ref, dev, x, y] of [
  ['R1', R1K, 400, 610],
  ['R2', R10K, 400, 510],
  ['C1', C100, 650, 510],
  ['R3', R1K, 150, 610]
]) {
  const r = await eda.sch_SourcePrimitiveComponent.add({
    ...ctx, ...dev, x, y, designator: ref, rotation: 90, mirror: false
  });
  if (!r.ok) throw new Error(ref + ': ' + JSON.stringify(r.error));
  const id = r.value.primitiveId; // inspect r.value with doc api if the field differs
  const geo = await eda.sch_SourcePin.getGeometry({ ...ctx, primitiveId: id });
  if (!geo.ok) throw new Error(ref + ' pins: ' + JSON.stringify(geo.error));
  placed.push({ ref, id, pins: geo.value }); // these are the points to wire to
}
return placed;
```

`SCH_SourcePin.getGeometry()` gives each pin's connection point together with `side`,
`length`, `direction` and `bodyBBox`. Use those points for wiring; never compute pin
coordinates yourself. `get` on `sch_SourcePrimitiveComponent` is the immediate
verification read for the component itself.

- The `x` / `y` passed to `add` is the device **anchor**, not the body center. Read the
  symbol geometry first with `LIB_Symbol.getGeometry(symbolUuid, libraryUuid, subPartName?)`
  if you need to reason about the body extent, then confirm the result with
  `SCH_SourcePin.getGeometry()`.
- Never pass internal keys (`Symbol`, `Device`, `Footprint`, `Unique ID`, ...) inside
  `properties`; they are rejected. Strip them before sending back a `get` result.

Net flags use the same Source component class:

```javascript
// step4_flags_source.js
const p = await eda.dmt_Project.getCurrentProjectInfo();
const ctx = {
  projectId: p.uuid,
  schematicName: p.data[0].schematic.name,
  pageName: p.data[0].schematic.page[0].name
};
const vcc = await eda.sch_SourcePrimitiveComponent.addNetFlag({
  ...ctx, type: 'Power', net: 'VCC', x: 400, y: 660, rotation: 0, mirror: false
});
const gnd = await eda.sch_SourcePrimitiveComponent.addNetFlag({
  ...ctx, type: 'Ground', net: 'GND', x: 650, y: 410, rotation: 0, mirror: false
});
return { vcc, gnd };
```

> The exact option fields of `addNetFlag` are shown by
> `easyeda-pro doc api --class-name SCH_SourcePrimitiveComponent --method-name addNetFlag`;
> check them against the installed client before copying this snippet.

### 8.5 Draw Wires with Source APIs (Preferred)

`sch_SourcePrimitiveWire.add()` writes the polyline verbatim: it does **not** merge, snap or
rewrite existing wires, so every endpoint must match the pin connection points from
`SCH_SourcePin.getGeometry()` exactly. Segments must be horizontal or vertical. A T
connection requires splitting the existing wire into two segments first; a wire merely
crossing a pin is not connected.

```javascript
// step5_wire_source.js
const p = await eda.dmt_Project.getCurrentProjectInfo();
const ctx = {
  projectId: p.uuid,
  schematicName: p.data[0].schematic.name,
  pageName: p.data[0].schematic.page[0].name
};
// Coordinates below must come from the getGeometry() results of the placement step.
const plan = [
  { tag: 'VCC->R1.1', line: [400, 660, 400, 630], net: 'VCC' },
  { tag: 'R1.2->R2.1', line: [400, 590, 400, 530] },
  { tag: 'C1.1->MID', line: [650, 530, 400, 530] },
  { tag: 'C1.2->GND', line: [650, 490, 650, 410] },
  { tag: 'R2.2->GND', line: [400, 490, 400, 410, 650, 410] },
  { tag: 'R3.1->VCC', line: [150, 630, 150, 660, 400, 660] },
  { tag: 'R3.2->GND', line: [150, 590, 150, 410, 400, 410] }
];
const made = [];
for (const seg of plan) {
  const { tag, ...opts } = seg; const r = await eda.sch_SourcePrimitiveWire.add({ ...ctx, ...opts });
  if (!r.ok) throw new Error(seg.tag + ': ' + JSON.stringify(r.error));
  made.push({ tag: seg.tag, value: r.value });
}
return made;
```

### 8.6 Wait, Verify and Save After Source Writes

`ok:true` above means only "written to Source data". Choose the barrier for what your next
step depends on (see section 1.3):

```javascript
// step6_verify_source.js
const p = await eda.dmt_Project.getCurrentProjectInfo();
const ctx = {
  projectId: p.uuid,
  schematicName: p.data[0].schematic.name,
  pageName: p.data[0].schematic.page[0].name
};
let ready = await eda.sch_SourceDocument.waitForPersistReady({
  projectId: ctx.projectId, timeoutMs: 60000
});
if (!ready.ok && ready.error && ready.error.code === 'PERSIST_TIMEOUT') {
  ready = await eda.sch_SourceDocument.waitForPersistReady({
    projectId: ctx.projectId, timeoutMs: 120000
  });
}
if (!ready.ok) throw new Error('persist failed: ' + JSON.stringify(ready.error));
// { notApplicable: true } from a cloud project counts as success.

// Immediate verification reads Source data, not the asynchronously refreshed canvas.
// Pass a primitiveId captured from the add step through __CLI__.args (--args '{"primitiveId":"..."}').
const id = __CLI__.args && __CLI__.args.primitiveId;
const c = id ? await eda.sch_SourcePrimitiveComponent.get({ ...ctx, primitiveId: id }) : undefined;
const g = id ? await eda.sch_SourcePin.getGeometry({ ...ctx, primitiveId: id }) : undefined;
// Before DRC / netlist / region queries, wait for the canvas rebuild:
await eda.sch_Document.waitForAllDocsConsistent();
return { persist: ready, component: c, pinCount: g && g.value && g.value.length };
```

Netlist, DRC and region queries typically refresh in about one second; if a snapshot is
stale, wait and retry rather than treating it as a failed write.

### 8.7 Run a DRC Check

`SCH_Drc.check()` runs the design rule check. Its parameters are:

| Parameter | Description |
| --- | --- |
| `strict` | Strict mode; currently always pass `true` |
| `userInterface` | Whether to open the bottom DRC panel; pass `false` in scripts |
| `includeVerboseError` | Pass `true` to get an array of violation details, `false` to get only a pass/fail boolean |

```javascript
// step6b_drc.js
await eda.sch_Document.save();
await eda.sch_Document.waitForAllDocsConsistent(); // canvas rebuilt before DRC reads it

const verbose = await eda.sch_Drc.check(true, false, true); // array of violation details
const passed = await eda.sch_Drc.check(true, false, false); // pass/fail boolean
return {
	violationCount: verbose.length,
	passed,
	violations: verbose.map((v) => v.rule + '(' + v.type + '):' + v.primitives.map((p) => p.name).join('|'))
};
```

```json
{
	"ok": true,
	"value": {
		"violationCount": 0,
		"passed": true,
		"violations": []
	}
}
```

> After `save()`, the canvas must be rebuilt before `SCH_Drc.check()` reads it, so use
> `SCH_Document.waitForAllDocsConsistent()` (and `DMT_EditorControl.waitForDocumentReady(tabId)`
> for the page). If Source writes need the disk file flushed first, use
> `SCH_SourceDocument.waitForPersistReady()`; the two barriers are independent.

### 8.8 Export the Netlist

`SCH_ManufactureData.getNetlistFile()` exports a netlist file:

```javascript
// step7_netlist.js
const f = await eda.sch_ManufactureData.getNetlistFile('MyBoard_NET', 'Protel2');
const txt = await f.text();
return { name: f.name, size: f.size, nets: txt.split('\n').slice(-24).join('\n') };
```

```json
{
	"ok": true,
	"value": {
		"name": "MyBoard_NET.net",
		"size": 4206,
		"nets": "(\nGND \nR2-2 0603WAF1002T5E-2 Input   \nC1-2 CC0603KRX7R9BB104-2 Passive \nR3-2 0603WAF1001T5E-2 Input   \n)\n(\n$1N2 \nR2-1 ...\n)\n(\nVCC \nR3-1 ...\nR1-1 ...\n)"
	}
}
```

The exported netlist matches the design intent exactly, so connections can be asserted programmatically.

### 8.9 Export the BOM

`SCH_ManufactureData.getBomFile()` exports the BOM in `csv` or `xlsx` format:

```javascript
// step8_bom.js
const DIR = 'C:/Users/username/Documents/EasyEDA-Pro/projects/MyBoard/';

// CSV (text, can be read back and verified directly)
const csv = await eda.sch_ManufactureData.getBomFile('BOM', 'csv');
const csvText = await csv.text();
await eda.sys_FileSystem.saveFileToFileSystem(DIR + 'BOM.csv', new Blob([csvText], { type: 'text/csv' }), undefined);

// XLSX (binary, written straight to disk)
const xlsx = await eda.sch_ManufactureData.getBomFile('BOM', 'xlsx');
const saved = await eda.sys_FileSystem.saveFileToFileSystem(DIR + 'BOM.xlsx', xlsx, undefined);

return { csvText, xlsxSize: xlsx.size, saved };
```

```json
{
	"ok": true,
	"value": {
		"csvText": "No.\tQuantity\tComment\tDesignator\tFootprint\tValue\tManufacturer Part\tManufacturer\tSupplier Part\tSupplier\n1\t1\t100nF\tC1\tC0603\t100nF\tCC0603KRX7R9BB104\tYAGEO\tC14663\tLCSC\n2\t2\t1kOhm\tR1,R3\tR0603\t1kOhm\t0603WAF1001T5E\tUNI-ROYAL\tC21190\tLCSC\n3\t1\t10kOhm\tR2\tR0603\t10kOhm\t0603WAF1002T5E\tUNI-ROYAL\tC25804\tLCSC\n",
		"xlsxSize": 6893,
		"saved": true
	}
}
```

Identical part numbers, R1 and R3 here, are merged into a single row with a quantity of 2.

### 8.10 Export a Screenshot

`DMT_EditorControl.getCurrentRenderedAreaImage()` returns an image of the currently rendered area:

```javascript
// step9_shot.js
const pageUuid = (await eda.dmt_Project.getCurrentProjectInfo()).data[0].schematic.page[0].uuid;
const tabId = await eda.dmt_EditorControl.openDocument(pageUuid);
await eda.dmt_EditorControl.zoomToAllPrimitives();
await eda.dmt_EditorControl.waitForDocumentReady(tabId);

const blob = await eda.dmt_EditorControl.getCurrentRenderedAreaImage(tabId);
await eda.sys_FileSystem.saveFileToFileSystem('C:/Users/username/Documents/EasyEDA-Pro/projects/MyBoard/sch.png', blob, undefined);
return { saved: true, size: blob.size };
```

To export the whole page instead, use `SCH_ManufactureData.getPngFile()` and specify a resolution:

```javascript
const png = await eda.sch_ManufactureData.getPngFile('MySchematic', { width: 1400 });
await eda.sys_FileSystem.saveFileToFileSystem(DIR + png.name, png, undefined);
```

### 8.11 Save Documents

Schematic and PCB documents are saved through their respective `Document` classes:

```javascript
await eda.sch_Document.save(); // schematic
await eda.pcb_Document.save(); // PCB
```

`.eprj3` is a folder project format that stays in two-way sync with the editor: once the editor saves, the `.esch2` / `.epcb2` files on disk are updated immediately. Conversely, if the files on disk are modified directly, the editor re-reads them shortly afterwards.

### 8.12 Design the PCB

The PCB side follows a similar flow: draw the board outline, import changes from the schematic, place the components, then autoroute.

Component placement is your job: compute the coordinates yourself (a grid inside the outline, or groups by functional block) and place or move parts with the document-layer APIs (`PCB_PrimitiveComponent.create()` / `modify()`). Choose schematic component coordinates and wire vertices the same way (`SCH_SourcePrimitiveComponent.add` / `SCH_SourcePrimitiveWire.add`); wire endpoints must match pin coordinates exactly.

```javascript
// step10_pcb.js
const pcbUuid = (await eda.dmt_Project.getCurrentProjectInfo()).data[0].pcb.uuid;

// 1. Open the PCB
const pcbTabId = await eda.dmt_EditorControl.openDocument(pcbUuid);
await eda.dmt_EditorControl.waitForDocumentReady(pcbTabId);

// 2. Draw the board outline: EPCB_LayerId.BOARD_OUTLINE = 11
//    Using a polyline primitive with explicit vertices is the least error-prone option
const poly = eda.pcb_MathPolygon.createPolygon([40, -340, 'L', 400, -340, 400, -120, 40, -120, 40, -340]);
const outline = await eda.pcb_PrimitivePolyline.create('', 11, poly, 10, false);

// 3. Import changes from the schematic (the GUI equivalent of "Design - Import Changes")
//    force=true skips the confirmation dialog and waits for the import to finish;
//    it only works when the PCB is associated with a schematic under the same Board.
await eda.pcb_Document.importChanges(undefined, true);


// 4. Autoroute: the job model starts the work and returns immediately
async function runAutoJob(start) {
  const { jobId } = await start();
  for (;;) {
    const status = await eda.pcb_Document.getAutoJobStatus(jobId);
    if (!status)
      throw new Error(`auto job ${jobId} not found`);
    if (status.state === 'completed' || status.state === 'failed' || status.state === 'canceled')
      return { jobId, status, snapshot: await eda.pcb_Document.getAutoJobLog(jobId) };
    await new Promise((resolve, reject) => {
      if (!eda.sys_Timer.setTimeoutTimer(`poll-${jobId}`, 1000, resolve))
        reject(new Error('failed to schedule the next poll'));
    });
  }
}

const route = await runAutoJob(() => eda.pcb_Document.startAutoRouting({ optimization: 2 }));
if (route.status.state !== 'completed')
  return { outline: outline.getState_PrimitiveId(), route };

// 5. Zoom to the board outline and take a screenshot
await eda.pcb_Document.zoomToBoardOutline();
const img = await eda.dmt_EditorControl.getCurrentRenderedAreaImage(pcbTabId);
await eda.sys_FileSystem.saveFileToFileSystem(DIR + 'pcb.png', img);

await eda.pcb_Document.save();
return { outline: outline.getState_PrimitiveId(), route, imgSize: img.size };
```

```json
{
	"ok": true,
	"value": {
		"outline": "24275a39b9fc526f",
		"route": {
			"jobId": "6b2f9a71",
			"status": { "jobId": "6b2f9a71", "state": "completed", "progress": 100, "partial": false },
			"snapshot": { "logs": [], "result": null, "progress": null }
		},
		"imgSize": 124914
	}
}
```

A timeout, failure, or `cancelAutoJob()` discards the computed geometry; only `state: 'completed'`
commits it. The job model returns `{ jobId }` immediately, `getAutoJobStatus(jobId)` reports
`state` (`queued` / `running` / `completed` / `canceled` / `failed`) plus `progress`, `error` and
`partial`, and `getAutoJobLog(jobId)` returns `{ logs, result, progress }`.

- For batch edits use command groups (`pcb_Document.beginCommandGroup` /
  `commitCommandGroup` / `rollbackCommandGroup`), so a failed batch can be undone as a unit.
- Read the current state first (`getAll(...)`), then modify incrementally; do not assume an
  empty board.

After routing, `PCB_Drc.check()` confirms connectivity. When it fails, `pcb_Drc.checkDetailed()`
returns the violation details:

```javascript
const passed = await eda.pcb_Drc.check(true, false, false); // true means everything passed
const detail = passed ? null : await eda.pcb_Drc.checkDetailed();
```

`SCH_Document.waitForAllDocsConsistent()` is available only while the schematic editor is
active. When the PCB editor is active it returns `ok:false` with `timeout:false` and zero
duration, meaning "unavailable", not "timed out"; re-read with the PCB read APIs if a snapshot
looks stale.

Many more capabilities live in classes such as `DMT_Board`, `PCB_Drc`, and `PCB_ManufactureData`: net classes, differential pairs, equal-length groups, copper pours, Gerber, coordinate files, IPC-2581, ODB++, and interactive BOM export. Browse them one by one with `doc api`.

### 8.13 Export Gerber, BOM and Pick-and-Place

Export methods return `File` / `Blob` objects. Save them under an allowed project root with
`SYS_FileSystem` (section 6.7):

```javascript
// step11_export.js
const dir = 'C:/Users/username/Documents/EasyEDA-Pro/projects/MyBoard/outputs/';
const gerber = await eda.pcb_ManufactureData.getGerberFile('MyBoard-Gerber');
const bom = await eda.pcb_ManufactureData.getBomFile('MyBoard-BOM', 'xlsx');
const pnp = await eda.pcb_ManufactureData.getPickAndPlaceFile('MyBoard-PnP', 'csv');

// uri ending with '/' is a directory; no force argument -- returns a boolean
const results = [
  await eda.sys_FileSystem.saveFileToFileSystem(dir, gerber),
  await eda.sys_FileSystem.saveFileToFileSystem(dir, bom),
  await eda.sys_FileSystem.saveFileToFileSystem(dir, pnp)
];
return { results, files: await eda.sys_FileSystem.listFilesOfFileSystem(dir) };
```

The same classes cover `get3DFile` (STEP), `getPdfFile`, `getNetlistFile`,
`getInteractiveBomFile`, and the `sch_ManufactureData` equivalents for schematic-side exports.
Verify exact method names with `doc api --class-name PCB_ManufactureData`.

Re-exporting into a directory that already holds files of the same names fails: `saveFileToFileSystem`
does not overwrite, so it returns `false`. Delete the old files with `deleteFileInFileSystem(uri)` first,
or export into a fresh directory; check each returned boolean instead of assuming success.

### 8.14 Place Orders

Ordering is built into `pcb_ManufactureData` and `sch_ManufactureData`. The result-oriented APIs
run silently: no dialogs, DRC check skipped, confirmation auto-passed, order data
generated. They return the order page URL, or `undefined` when the current board does not meet
the order conditions. The editor does not open the page -- open it with `sys_Window.open`.

| Order | API |
| --- | --- |
| PCB fabrication | `await eda.pcb_ManufactureData.getPcbOrderUrl()` |
| BOM / components | `await eda.pcb_ManufactureData.getComponentsOrderUrl()` or `await eda.sch_ManufactureData.getComponentsOrderUrl()` |
| SMT assembly | `await eda.pcb_ManufactureData.getSmtComponentsOrderUrl()` or `await eda.sch_ManufactureData.getSmtComponentsOrderUrl()` |
| Layout service | `await eda.pcb_ManufactureData.getLayoutOrderUrl()` |
| 3D shell | `await eda.pcb_ManufactureData.get3DShellOrderUrl()` |

- BOM ordering is the component-order flow: it standardizes the bill of materials, then
  generates the order. The same methods exist on `sch_ManufactureData` (schematic side) and
  `pcb_ManufactureData` (PCB side); call whichever matches the open editor.
  `getSmtComponentsOrderUrl()` is the SMT variant of the same flow.

```javascript
const url = await eda.pcb_ManufactureData.getPcbOrderUrl();
if (!url)
  throw new Error('order check not passed');
eda.sys_Window.open(url, '_blank'); // synchronous, no return value
return url;
```

```javascript
// BOM ordering, from the schematic side
const bomUrl = await eda.sch_ManufactureData.getComponentsOrderUrl();
if (!bomUrl)
  throw new Error('BOM check not passed');
eda.sys_Window.open(bomUrl, '_blank');
return bomUrl;
```

- These APIs are silent, but they generate **real order data** for the current board. Confirm
  with the user before opening the order page; otherwise return the URL and let the user decide.
- Do not use the `place*Order` APIs: they are interactive, beta, and their parameters are
  reserved for later development.
- When no account action should be taken, exporting Gerber / BOM / pick-and-place (section 8.13)
  and handing the files to the user remains a valid alternative.
- Verify the exact method list with `doc api --class-name PCB_ManufactureData`; this area is
  beta and may change.

### 8.15 Workflow A Checklist

1. Use `invoke` with `--code-file` for large sources; the CLI already has all permissions.
2. Use forward slashes in paths, and confirm the target is inside `APP_PROJECT_DIR` before writing.
3. Place components with `sch_SourcePrimitiveComponent.add()` and read pins with `sch_SourcePin.getGeometry()` (section 8.4).
4. Wire with `sch_SourcePrimitiveWire.add()`; endpoints must match the pin geometry exactly because Source writes do not snap or merge (section 8.5).
5. Verify immediately with Source `get` / `getGeometry`; `ok:true` alone means only "written to Source data".
6. Use the right barrier: `waitForPersistReady({ projectId })` for disk, `waitForAllDocsConsistent()` for canvas / DRC / netlist, `waitForReady()` for the project tree, and `waitForDocumentReady(tabId)` for a tab. Retry netlist / DRC / region queries after about one second instead of treating a stale snapshot as a failed write.
7. When there are many components, invoke in batches of 20 to 25 and leave headroom in the timeout.
8. Persist the key return value of every step as JSON evidence.
9. On completion, call `save()` and verify the artifacts on disk.
10. Export Gerber / BOM / pick-and-place (section 8.13). If ordering is requested, return the order URL instead of opening it unless the user explicitly confirmed (section 8.14).
11. Close the session with `session close --destroy` when finished, but never close a session the user opened.

## 9. Workflow B: Generating Project Files Directly

Instead of driving the editor through the extension API, `.eprj3` project files can be written directly. The two approaches can be mixed: create the project skeleton with the API, then generate content with files.

### 9.1 Project File Structure

`.eprj3` is a folder-based project format: one directory plus a number of JSON / plain-text files. It is friendly to Git and to scripts.

```
MyBoard/
+-- MyBoard.eprj3                 # Project index and metadata (the only file created with the project)
+-- sch/                          # Schematics, one folder per schematic
|   `-- <schematic name>/
|       +-- <page name>.esch2      # Page source
|       +-- <schematic name>.ecfg  # Design rules and configuration of that schematic
|       `-- <schematic name>.evar  # Assembly variants
+-- pcb/
|   `-- <PCB name>.epcb2          # PCB source
`-- panel/
    `-- <panel name>.epan2        # Panel source
```

The file name is the document name.

> `createProject()` creates only `MyBoard.eprj3`; the rest of this tree appears after you
> explicitly create schematics/pages, PCB and panel with the API. Read generated names from disk.

### 9.2 Record Format

`.esch2`, `.epcb2`, and `.epan2` share one record format. Each file consists of multiple lines, one JSON record per line:

```
{"type":"<type>","ticket":<logical clock>,"id":"<id>"}||{<payload>}|
```

- The shell and the payload are separated by `||`.
- The line must end with `|` plus a line feed (`LF`, not `CRLF`).
- `type` determines the meaning of the record.
- `id` is normally a random 16-character lowercase hexadecimal string, but keyed, singleton,
  composite and panel id forms also occur (see `TElementId` and its related types below). Do not
  validate ids by length or charset alone.

Common types:

| File | Types |
| --- | --- |
| Schematic | `DOCHEAD` `META` `COMPONENT` `ATTR` `WIRE` `LINE` `TEXT` |
| PCB | `DOCHEAD` `META` `COMPONENT` `ATTR` `PAD_NET` `NET` `POLY` `LINE` `LAYER` `RULE` |

### 9.3 Multi-Document Structure

An `.esch2` file does not correspond to a single page. It is a sequence of documents, each starting with a `DOCHEAD`:

```
DOCHEAD  docType=SYMBOL    uuid=<sheet symbol>        <- the sheet (Drawing-Symbol_A4)
DOCHEAD  docType=SYMBOL    uuid=<device symbol 1>     <- the 1kOhm resistor symbol
DOCHEAD  docType=SYMBOL    uuid=<device symbol 2>
DOCHEAD  docType=FOOTPRINT uuid=<footprint 1>         <- R0603
DOCHEAD  docType=DEVICE    uuid=<device 1>            <- contains only DOCHEAD and META
...
DOCHEAD  docType=BLOB      uuid=BLOB
DOCHEAD  docType=SCH_PAGE  uuid=<page uuid>           <- the actual page content
```

The device library (symbols, footprints, devices) is embedded in the same file. `.eprj3` has no separate project library; every device is an independent document inside the file.

Keep the write order identical to the order the editor itself emits: `SYMBOL` -> `FOOTPRINT` -> `DEVICE` -> `BLOB` -> `SCH_PAGE`.

### 9.4 Query the Format Reference

`doc format` returns the field definitions of the various design-file records:

```shell
easyeda-pro doc format
easyeda-pro doc format --class-name TMSchComponent
easyeda-pro doc format --class-name TSchAttr
easyeda-pro doc format --class-name TWire
easyeda-pro doc format --class-name TSchLine
```

```json
{
	"ok": true,
	"value": {
		"name": "TMSchComponent",
		"comment": "Component (line format of the COMPONENT primitive)",
		"fields": [
			{ "name": "partId", "type": "TPartId", "required": true },
			{ "name": "x", "type": "number", "required": true },
			{ "name": "y", "type": "number", "required": true },
			{ "name": "rotation", "type": "number", "required": true },
			{ "name": "isMirror", "type": "boolean", "required": true },
			{
				"name": "attrs",
				"type": "{ DeviceName: string; Devices: string; FootprintName: string; Footprints: string; SymbolName: string; Symbols: string }",
				"required": true
			},
			{ "name": "zIndex", "type": "null | number", "required": true }
		]
	}
}
```

> The field list above is a shortened illustration. Read the live
> `doc format --class-name TMSchComponent` output before generating records.

> The field descriptions of `doc format` are detailed. Read them field by field before writing a file; that is far more reliable than reverse-engineering from a real sample.

Common type mapping:

| What you want to write | Type |
| --- | --- |
| Schematic component instance | `TMSchComponent` |
| Schematic attributes (designator / value / net name, ...) | `TSchAttr` |
| Schematic wire group / single segment | `TWire` / `TSchLine` |
| PCB component instance | `TMPcbComponent` |
| PCB attributes | `TPcbAttr` |
| PCB pad-to-net mapping | `TPadNetWire` |
| PCB trace / board outline polyline | `TPcbLine` / `TPcbPoly` + `TPcbBoard` |
| The various forms of primitive id | `TElementId` / `TSingletonElementId` / `TKeyedElementId` / `TCompositeElementId` |
| PART id | `TPartId` |

### 9.5 Writing Page Content

The example below writes the voltage-divider circuit directly into `P1.esch2`.

#### 9.5.1 Create the Project Skeleton with the API

Create and open the project through the API first, so the directory structure is correct and no index file has to be written by hand:

```shell
easyeda-pro open
easyeda-pro invoke --session $S --code-file step1_create_proj.js
```

Step 1 creates the project skeleton (schematic, page, PCB and board). Open and save the page
with `place_and_save.js` in section 9.5.2; the resulting `.esch2` contains the schematic documents
and an empty `SCH_PAGE` document. Read the file from disk before reusing library documents.
#### 9.5.2 Collect Library Documents

A symbol document contains a whole set of graphical definitions (`PART` `PIN` `LINE` `POLY` `ATTR`), which is not practical to write by hand. It must come from an actual editor export.

The recommended approach: place the components once through the API and save, then read the `.esch2` file from disk and take the `SYMBOL` `FOOTPRINT` `DEVICE` document sections verbatim for reuse.

```shell
# Place components through the API and save
easyeda-pro invoke --session $S --code-file place_and_save.js
# The file is updated immediately after saving and can be read straight from disk
```

#### 9.5.3 Write the SCH_PAGE Document Section

Only business records are written into the `SCH_PAGE` document section: component instances, attributes, and wires.

> The Python fragments below are illustrative excerpts, **not complete records**. The current
> `doc format` output marks many fields `required: true` (for example `TMSchComponent.zIndex`,
> `TSchAttr.key` / `value` / `rotation`, and all of `TSchLine`'s coordinate fields). Fill in every
> required field from `doc format --class-name <type>` and validate the result with
> `easyeda-pro format validate --file <path>` before opening it in the editor.

```python
# COMPONENT: partId points at the id of the PART row in the SYMBOL document
#            the ATTR "Symbol" points at the SYMBOL document uuid, "Device" at the DEVICE document uuid
comp = {
    "type": "COMPONENT", "ticket": tk, "id": cid,
    "body": {
        "partId": "0603WAF1001T5E.1",           # id of the PART row in the symbol document
        "x": 400, "y": 610,
        "rotation": 270,                         # file angle = (360 - API angle) % 360
        "isMirror": False,
        # TMSchComponent.attrs has exactly six keys, each a JSON string on disk;
        # pinClass / differentialPairClass are NOT part of it.
        "attrs": {"DeviceName": "0603WAF1001T5E", "Devices": "[]",
                  "FootprintName": "R0603", "Footprints": "[]",
                  "SymbolName": "0603WAF1001T5E", "Symbols": "[]"},
        "zIndex": 4, "yAxisDirection": "up"
    }
}

# ATTR: one key-value pair per record, parentId points back at the component
def attr(cid, key, value, x=None, y=None, z=0):
    return {"type": "ATTR", "ticket": tk, "id": new_id(), "body": {
        "x": x, "y": y, "rotation": 0, "color": None, "fontFamily": None,
        "fontSize": None, "fontWeight": None, "italic": None, "underline": None,
        "align": None, "value": value, "keyVisible": None, "valueVisible": None,
        "key": key, "fillColor": None, "parentId": cid, "zIndex": z,
        "yAxisDirection": "up"}}

attrs = [
    attr(cid, "Symbol", "c828663d1111a8cf"),          # -> SYMBOL document uuid
    attr(cid, "Device", "e16440afb3ce936d"),          # -> DEVICE document uuid
    attr(cid, "Designator", "R1", x=410, y=610, z=2),
    attr(cid, "Name", "={Value}", x=410, y=600, z=30),
    attr(cid, "Manufacturer", "UNI-ROYAL"),
    attr(cid, "Manufacturer Part", "0603WAF1001T5E"),
    attr(cid, "Supplier", "LCSC"),
    attr(cid, "Supplier Part", "C21190"),
    attr(cid, "Value", "1kOhm"),
    # remaining attributes omitted
]

# WIRE (wire group) + LINE (single segment)
wire = {"type": "WIRE", "ticket": tk, "id": wid, "body": {"zIndex": 10}}
line = {"type": "LINE", "ticket": tk, "id": new_id(), "body": {
    "fillColor": None, "fillStyle": None, "strokeColor": None, "strokeStyle": None,
    "strokeWidth": None, "startX": 400, "startY": 630, "endX": 400, "endY": 660,
    "lineGroup": wid, "yAxisDirection": "up"}}
```

Three rules apply when writing:

1. `partId` must be the id of the `PART` row in the `SYMBOL` document it references (of the form `0603WAF1001T5E.1`).
2. `id` is unique within the document. Ordinary primitives use a random 16-character lowercase hexadecimal id; keyed, singleton, composite and panel id forms also exist (see section 9.4) and must not be validated by length or charset.
3. `ticket` is unique within the document, and a component's `ticket` must be smaller than the `ticket` of its own attributes.

#### 9.5.4 Validate Reference Integrity

> Prefer the built-in validator:
>
> ```shell
> easyeda-pro format validate --file path/to/P1.esch2
> ```
>
> It checks the complete record stream (structure, JSON, document headers, required fields,
> cross-atom references and grouping), reports each problem with its record, file line, field
> and a fix hint, and sets `value.ok:false` (top-level `ok` stays `true`) when any ERROR remains. `--lenient` downgrades missing
> required fields to warnings for legacy editor files; `--no-schema` skips per-atom field checks;
> `--max-problems <n>` caps returned problems. The custom checks below are still useful as a
> pre-write gate.

Run a static validation before writing to disk:

```python
# every COMPONENT partId must exist as a PART row in some SYMBOL document
part_ids = {rec.id for doc in docs if doc.docType == 'SYMBOL'
            for rec in doc.recs if rec.type == 'PART'}
doc_uuids = {d.uuid for d in docs}

for c in components:
    assert c.partId in part_ids or c.partId.startswith('pid'), c
    a = attrs_of(c)
    assert a['Symbol'] in doc_uuids
    assert a['Device'] in doc_uuids

# wires: every segment must be orthogonal and lineGroup must point at an existing WIRE
for l in lines:
    assert l.startX == l.endX or l.startY == l.endY
    assert l.lineGroup in wire_ids
```

#### 9.5.5 Write and Re-verify

Write the generated content into `build/P1.esch2`, copy it into the project directory, wait for the editor to reload, then verify:

```shell
cp build/P1.esch2 "C:/Users/username/Documents/EasyEDA-Pro/projects/MyBoard/sch/Schematic1/P1.esch2"
```

```javascript
// Verification script: object counts + DRC + screenshot
const comps = (await eda.sch_PrimitiveComponent.getAll()).map((c) => c.getState_Designator() || c.getState_ComponentType());
const wires = await eda.sch_PrimitiveWire.getAllPrimitiveId();
const drc = await eda.sch_Drc.check(true, false, false);
await eda.sch_ManufactureData.getPngFile('check', { width: 1400 }); // also export an image
return { comps, wireCount: wires.length, drcPassed: drc };
```

```json
{
	"ok": true,
	"value": {
		"comps": ["sheet", "netflag", "netflag", "R2", "R3", "C1", "R1"],
		"wireCount": 3,
		"drcPassed": true
	}
}
```

The write is only considered complete when the object counts match expectations, the DRC passes, and the screenshot looks correct.

> Always re-verify object counts after writing a file by hand. If the count is wrong, write the file again; the editor reloads it completely.

### 9.6 Writing PCB Files

Compared with `.esch2`, `.epcb2` adds one layer: the pad-to-net mapping.

```
SYMBOL x N        <- device symbols (for rendering)
FOOTPRINT x N     <- footprints (pads are defined here)
DEVICE x N        <- devices
PCB               <- the board document
   +- board template records: LAYER(60) / LAYER_PHYS / RULE / PREFERENCE / PRIMITIVE / PANELIZE / D3_ATTRIBUTE ...
   `- business records: NET / COMPONENT / ATTR / PAD_NET / POLY (board outline) / LINE (trace)
```

Business records are written like this:

```python
# NET: one record per net
{"type": "NET", "id": '["NET","VCC"]', "body": {"netType": None, "specialColor": None,
  "retLine": True, "differentialName": None, "isPositiveNet": False, "equalLengthGroupName": None}}

# COMPONENT: component instance (angles follow the PCB convention)
{"type": "COMPONENT", "id": cid, "body": {
  "partitionId": "", "groupId": 0, "layerId": 1,            # layerId 1 = top layer
  "x": 307.15, "y": -222.71, "angle": 270,
  "attrs": {"Reuse Block": "", "Group ID": "", "Channel ID": "$1I5", "Unique ID": "gge1",
           "DeviceName": '{"name":"0603WAF1001T5E","source":"","uuid":"<DEVICE uuid>"}'},
  "locked": False, "zIndex": -1, "pinSwap": False,
  "pinSwapInfo": {cid + "e7": {"pinClass": "", "differentialPairClass": ""},
                  cid + "e8": {"pinClass": "", "differentialPairClass": ""}},
  "footprintPrimitives": True}}

# ATTR: composite id = component id + local id
{"type": "ATTR", "id": cid + "e15", "body": {"parentId": cid, "layerId": 3, "key": "Footprint",
  "value": "<FOOTPRINT uuid>"}}
{"type": "ATTR", "id": cid + "e16", "body": {"parentId": cid, "layerId": 3, "key": "Designator",
  "value": "R1", "x": 341.16, "y": -165.18, "angle": 270}}

# PAD_NET: pad-to-net mapping (the id is an array literal)
{"type": "PAD_NET", "id": '["PAD_NET","<cid>","2","e7"]',
 "body": {"partitionId": "", "padNet": "VCC", "padLen": None, "propagationDelay": None, "attrsMap": {}}}

# POLY: board outline (layerId = 11 = BOARD_OUTLINE)
{"type": "POLY", "id": pid, "body": {"partitionId": "", "groupId": 0, "netName": "",
  "layerId": 11, "width": 10, "path": [40, -340, "L", 400, -340, 400, -120, 40, -120, 40, -340],
  "locked": False, "zIndex": -1, "polyType": "NORMAL"}}

# LINE: trace
{"type": "LINE", "id": lid, "body": {"partitionId": "", "groupId": 0, "netName": "VCC",
  "layerId": 1, "startX": 307.15, "startY": -193.05, "endX": 339.49, "endY": -225.39,
  "width": 10, "locked": False, "zIndex": -1}}
```

The relationships between the various ids:

- The `PAD_NET` id is `["PAD_NET", <component id>, <pad number>, <pad local id>]`. The last field must match the id of the corresponding `PAD` row in the `FOOTPRINT` document.
- A `pinSwapInfo` key is `<component id><pad local id>`.
- An `ATTR` id is `<component id><local id>`, where the local id reuses the editor's naming such as `e0` `e15` `e16`.
- The board outline `POLY` uses `layerId: 11`.

Recommendations for writing PCB files:

1. Reuse board template records (`LAYER` `RULE` `PREFERENCE` `PRIMITIVE`, ...) exactly as the editor generates them; do not write them by hand.
2. Collect library documents (`SYMBOL` `FOOTPRINT` `DEVICE`) from an editor export.
3. Write business records (`NET` `COMPONENT` `ATTR` `PAD_NET` `POLY` `LINE`) by hand, and validate reference integrity.
4. After writing, verify the component count, trace count, `PCB_Net.getAllNetsName()`, the PCB DRC, and a rendered screenshot.

Besides geometric rules, `PCB_Drc.check()` also compares the schematic netlist with the PCB netlist. As long as the components and pad nets on the PCB match the schematic, the comparison passes.

### 9.7 Workflow B Checklist

1. Create the project skeleton through the API (`createProject()` + `openProject()`) to avoid writing the index file by hand.
2. Collect library documents from an editor export, and write business records by hand.
3. Read the relevant types field by field with `doc format` before writing the file.
4. Follow the three writing rules: `partId` points at the `PART` row, `id` is unique within the document (ordinary primitives use 16-character hexadecimal; other id forms exist), `ticket` is unique within the document.
5. Terminate lines with `|` plus `LF`, and separate the shell from the payload with `||`.
6. Run `easyeda-pro format validate --file <path>` before writing to disk or opening the file in the editor: it checks reference integrity, orthogonality, and id / ticket uniqueness along with structure and required fields.
7. After writing, wait for editor readiness with `waitForAllDocsConsistent()` / `waitForDocumentReady(tabId)` before verifying object counts, DRC and the screenshot; use the wait APIs instead of a fixed sleep. If the count is wrong, write the file again.
8. The two-way sync of `.eprj3` is immediate: once the editor saves, the disk files are updated at once, and they can be read back as the reference answer for a diff.

## 10. Choosing Between the Two Approaches

| | Operating through the extension API | Writing `.eprj3` files directly |
| --- | --- | --- |
| Learning curve | Low | Medium (the format reference must be read first) |
| Best suited for | Interactive operation, validation, exports, automated testing | Bulk project generation, code review, Git management, and AI generating projects directly |
| Library documents | Built into the editor, searchable directly | Must be collected from an export |
| Version control | Changes are made through the editor; the same `.eprj3` plain-text files end up on disk, but bulk edits are harder to review | Generated files are plain text and diff line by line |

The two approaches can be mixed. The recommended flow:

```text
create project (API) -> collect library documents (API + read disk) -> generate business records (script / program) -> write to disk
      |
      v
   wait for reload
      |
      v
   verify (API: DRC / netlist / BOM / screenshot)
```

## 11. Cheat Sheet

### 11.1 Commands

| Purpose | Command |
| --- | --- |
| Overview | `easyeda-pro --help` |
| Fuzzy-search commands | `easyeda-pro --search <keyword>` |
| Usage of a command | `easyeda-pro <command> --help` |
| Probe the endpoint | `easyeda-pro doctor` |
| Open a window | `easyeda-pro open [--path <project>] [--headless <bool>]` |
| List sessions | `easyeda-pro session list` |
| Close a session | `easyeda-pro session close --session <id> --destroy` |
| Force-kill a stuck session | `easyeda-pro session abort --session <id>` |
| List extensions in a session | `easyeda-pro functions --session <id>` |
| Query / switch run mode | `easyeda-pro mode query` / `easyeda-pro mode switch --target half_offline\|offline` |
| List classes | `easyeda-pro doc api` |
| Find classes/methods by keyword | `easyeda-pro doc api --search <keyword>` |
| List methods | `easyeda-pro doc api --class-name <class>` |
| Read a method | `easyeda-pro doc api --class-name <class> --method-name <method>` |
| Inspect an enum | `easyeda-pro doc api --class-name <EEnum>` |
| Query external API | `easyeda-pro doc external --session <id> [--class-name <group>]` |
| Inspect a format | `easyeda-pro doc format [--class-name <type>]` / `--search <keyword>` |
| Validate generated eprj3 source | `easyeda-pro format validate --file <path> [--lenient] [--no-schema]` |
| Execute JS | `easyeda-pro invoke --session <id> --code "..." [--code-file <path>] [--args '<json>'] [--timeout <ms>]` |
| Run as MCP | `easyeda-pro --mcp stdio` / `easyeda-pro --mcp http --port 3030 --host 127.0.0.1 --token <t> --cors <origin>` |

### 11.2 Frequently Used APIs

| Domain | Class | Frequently used methods |
| --- | --- | --- |
| Project | `DMT_Project` | `createProject` `openProject` `getCurrentProjectInfo` `waitForReady` (project tree) |
| Board / drawing | `DMT_Board` `DMT_Schematic` `DMT_Pcb` | `createBoard` `createSchematic` `getAllBoardsInfo` |
| Editor | `DMT_EditorControl` | `openDocument` `waitForDocumentReady` (tab) `zoomToAllPrimitives` `getCurrentRenderedAreaImage` |
| Device library | `LIB_LibrariesList` `LIB_Device` | `getSystemLibraryUuid` `search` |
| Schematic Source (preferred) | `SCH_SourcePrimitiveComponent` (`sch_SourcePrimitiveComponent`) | `add` `addNetFlag` `update` `updateAttribute` `replace` `remove` `removeNetFlag` `get` |
| | `SCH_SourcePrimitiveWire` (`sch_SourcePrimitiveWire`) | `add` `remove` `removePinWires` |
| | `SCH_SourcePrimitiveAttribute` (`sch_SourcePrimitiveAttribute`) | `addNetLabel` `updateNetLabel` `removeNetLabel` |
| | `SCH_SourcePin` (`sch_SourcePin`) | `getGeometry` `setNoConnect` |
| | `SCH_SourcePrimitiveArc` / `...Circle` / `...Polygon` / `...Rectangle` / `...Text` | Add / remove primitives |
| Source document / disk flush | `SCH_SourceDocument` (`sch_SourceDocument`) | `getPersistState` `waitForPersistReady({ projectId, docIds?, timeoutMs? })` `getFunctionGroups` `transformFunctionGroup` `removeFunctionGroup` |
| Canvas waits | `SCH_Document` | `waitForAllDocsConsistent` (canvas rebuild) `save` `getElementsInRegion` - `getPrimitiveAtPoint` / `getPrimitivesInRegion` are `@alpha` and not in help (public versions are on `PCB_Document`) |
| Schematic checks / exports | `SCH_Drc` `SCH_ManufactureData` | `check` `getNetlistFile` `getBomFile` `getPngFile` |
| PCB / DMT Source (@alpha) | `PCB_SourcePrimitiveComponent` `DMT_SourceProject` `DMT_SourceSchematic` `DMT_SourcePcb` `DMT_SourceBoard` `SCH_SourceDrc` | Methods are `@alpha` and absent from `doc api` help; verify with the installed client |
| PCB primitives | `PCB_PrimitiveComponent` `PCB_PrimitiveLine` `PCB_PrimitivePolyline` | `create` and others |
| PCB documents | `PCB_Document` | `save` `importChanges` `startAutoRouting` `getAutoJobStatus` `getAutoJobLog` `cancelAutoJob` `zoomToBoardOutline` |
| PCB checks / exports | `PCB_Drc` `PCB_ManufactureData` `PCB_Net` | `check` `checkDetailed` `getGerberFile` `getBomFile` `getPickAndPlaceFile` `get3DFile` `getAllNetsName` |
| Ordering | `PCB_ManufactureData` / `SCH_ManufactureData` | `getPcbOrderUrl` `getComponentsOrderUrl` `getSmtComponentsOrderUrl` `getLayoutOrderUrl` `get3DShellOrderUrl` |
| Files | `SYS_FileSystem` | `saveFileToFileSystem` `readFileFromFileSystem` `listFilesOfFileSystem` `deleteFileInFileSystem` `getProjectsPaths` `getEdaPath` `getLibrariesPaths` |
| Environment | `SYS_Environment` | `isClient` `getEditorCurrentVersion` `getUserInfo` |

`PCB_SourceDocument` is not present in the `eda` help namespace; the other classes in the
PCB/DMT Source row are `@alpha` with no help-dispatched methods.

### 11.3 Coordinate Systems and Units

| Domain | Convention |
| --- | --- |
| Schematic | Unit is 10mil; the origin is at the bottom-left corner of the sheet with Y pointing up; A4 is 1170 x 825 |
| PCB | Unit is mil; `layerId` `1` is the top layer and `11` is the board outline layer |
| Angles | The API uses counter-clockwise as positive; in schematic files `COMPONENT.rotation` is `(360 - API angle) % 360`, while on the PCB side `COMPONENT.angle` follows the API angle |

## 12. Full Script Example

The script below chains Workflow A into a complete, runnable example (schematic to netlist, BOM and screenshot); PCB work is covered separately.

```bash
#!/usr/bin/env bash
set -e
L="easyeda-pro"

# 1. Create a session
S=$($L open | python -c "import sys,json;print(json.load(sys.stdin)['value']['sessionId'])")
echo "session = $S"

# 2. Create a project
$L invoke --session $S --code-file step1_create_proj.js

# 3. Place components and net flags with Source APIs, read pin geometry, draw wires
$L invoke --session $S --code-file step3_place_source.js
$L invoke --session $S --code-file step4_flags_source.js
$L invoke --session $S --code-file step5_wire_source.js

# 4. Flush Source data, verify with Source reads, wait for the canvas rebuild
$L invoke --session $S --code-file step6_verify_source.js
$L invoke --session $S --code "await eda.sch_Document.save(); return true;"
$L invoke --session $S --code "const r = await eda.sch_Document.waitForAllDocsConsistent({ timeoutMs: 60000 }); if (!r || !r.ok) throw new Error('docs not consistent'); return r.ok;"

# 5. Run the DRC, then export the netlist, the BOM, and a screenshot
$L invoke --session $S --code-file step6b_drc.js
$L invoke --session $S --code-file step7_netlist.js
$L invoke --session $S --code-file step8_bom.js
$L invoke --session $S --code-file step9_shot.js

# 6. Close the session
$L session close --session $S --destroy
```

## 13. Troubleshooting and Shell Notes

| Symptom | Action |
| --- | --- |
| Command not found | Use the absolute executable path, or add the install directory to `PATH` |
| `doctor` returns `connected:false` or times out | No editor is running; open the client, or create a session with `open` |
| `doctor` returns `versionMatch:false` | Restart the editor; upgrade the client if it persists |
| `invoke` returns `ok:true` but the expected result is missing | `ok` only means the code ran. Inspect `value`, check the session ID, and confirm a project / document is open |
| A file write is rejected or invisible | The path is outside the allowed roots. Query `SYS_FileSystem.getProjectsPaths()` and write under `projects/<project>/` |
| `invoke` times out | Raise `--timeout` (maximum `86400000` ms) and split large operations into smaller calls. The code keeps running after the CLI gives up |
| `--code` fails at spawn with `ENAMETOOLONG` | The source exceeds the OS command-line limit; pass it with `--code-file` |
| File-format fields do not match an example | Docs and examples may be stale; re-query `doc format --class-name <type>` on the installed client |
| Help output differs from this document | Trust the local `--help`, which prints the installed product and version |

Shell notes:

- Prefer bash. In Git Bash the executable works directly and stdout is captured normally.
- PowerShell does **not** capture this program's stdout: `$x = & easyeda-pro --help` and
  `& easyeda-pro --help > out.txt` both produce nothing. Use bash, or pipe through
  `| Out-String` / `Start-Process -Wait -RedirectStandardOutput`.
- Quote paths that contain spaces.
