// The demo: a storefront on the sample checkout service, with a Claude panel that runs the
// three flag use cases against the service's code and asks for approval in the browser.
//
//   npm run demo        then open http://localhost:4400
//
// Claude works in demo/.workspace, a throwaway clone of this repository, never in your checkout.
import { query } from '@anthropic-ai/claude-agent-sdk';
import { execFileSync, fork } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.dirname(here);

// .env wins over variables already in the shell, the same as `source .env`. Node's own --env-file
// keeps an existing variable, so a stale UNLEASH_PAT in the shell would silently be used instead.
const envFile = path.join(repo, '.env');
if (fs.existsSync(envFile)) Object.assign(process.env, parseEnv(fs.readFileSync(envFile, 'utf8')));
const workspace = path.join(here, '.workspace');
const PORT = Number(process.env.DEMO_PORT ?? 4400);
const APP_PORT = PORT + 1;
const token = randomBytes(16).toString('hex');

// ---------------------------------------------------------------- workspace

const git = (args, cwd = workspace) => execFileSync('git', args, { cwd, encoding: 'utf8' });

function createWorkspace() {
  fs.rmSync(workspace, { recursive: true, force: true });
  execFileSync('git', ['clone', '--quiet', repo, workspace]);
  // The skills compare against the base branch, so the clone's base branch is the code as cloned.
  git(['checkout', '--quiet', '-B', 'main']);
  git(['checkout', '--quiet', '-b', 'demo']);
  fs.symlinkSync(path.join(repo, 'node_modules'), path.join(workspace, 'node_modules'));
}

// A copy from before the application moved into app/ is of no use: start from a fresh one.
if (!fs.existsSync(path.join(workspace, '.git')) || !fs.existsSync(path.join(workspace, 'app'))) createWorkspace();
if (!fs.existsSync(path.join(workspace, 'app'))) {
  // The working copy is a clone, so it only has what is committed.
  console.error('\nThe demo works on a clone of this repository, and the last commit has no app/ folder.\nCommit your changes, then run "npm run demo" again.\n');
  process.exit(1);
}

// ---------------------------------------------------------------- the app under test

let appProcess = null;
let app = { running: false, flags: [], liveFromUnleash: false, error: '' };
let preview = {};
let restartTimer = null;

let unleashStates = {};

const appState = () => ({ type: 'app', ...app, preview, unleash: unleashStates, url: `http://localhost:${APP_PORT}/` });

/** Where each flag in the code is on in Unleash, so the page can show the real state next to the preview. */
async function refreshUnleashStates() {
  const base = (process.env.UNLEASH_BASE_URL ?? '').replace(/\/$/, '');
  if (!base || !process.env.UNLEASH_PAT) return;
  const project = process.env.UNLEASH_PROJECT || 'default';
  const next = {};
  await Promise.all(
    app.flags.map(async (flag) => {
      try {
        const res = await fetch(`${base}/api/admin/projects/${encodeURIComponent(project)}/features/${encodeURIComponent(flag)}`, { headers: { Authorization: process.env.UNLEASH_PAT } });
        if (res.status === 404) return (next[flag] = { exists: false, on: [] });
        if (!res.ok) return;
        const feature = await res.json();
        next[flag] = { exists: true, archived: Boolean(feature.archived), on: (feature.environments ?? []).filter((e) => e.enabled).map((e) => e.name) };
      } catch {
        // Unleash unreachable: the page shows the state as unknown.
      }
    }),
  );
  unleashStates = next;
  emit(appState());
}

function startApp() {
  app = { ...app, running: false };
  const child = fork(path.join(here, 'app-runner.mjs'), [workspace, String(APP_PORT)], {
    execArgv: ['--import', 'tsx'],
    cwd: repo,
    stdio: ['ignore', 'ignore', 'pipe', 'ipc'],
  });
  let stderr = '';
  child.stderr.on('data', (chunk) => (stderr = (stderr + chunk).slice(-2000)));
  child.on('message', (message) => {
    if (!message?.ready || appProcess !== child) return;
    app = { running: true, flags: message.flags, liveFromUnleash: message.liveFromUnleash, error: '' };
    for (const flag of Object.keys(preview)) if (!app.flags.includes(flag)) delete preview[flag];
    child.send({ preview });
    emit(appState());
    refreshUnleashStates();
  });
  child.on('exit', () => {
    if (appProcess !== child) return;
    // Mid-edit the code may not load. The next file change starts it again.
    app = { ...app, running: false, error: stderr.split('\n').find((l) => /Error/.test(l)) ?? '' };
    emit(appState());
  });
  appProcess = child;
}

function restartApp() {
  clearTimeout(restartTimer);
  restartTimer = setTimeout(() => {
    const old = appProcess;
    appProcess = null;
    if (old && old.exitCode === null) {
      old.once('exit', startApp);
      old.kill('SIGTERM');
    } else {
      startApp();
    }
  }, 400);
}

// The service's code and the shop's page are both the application: a change to either reloads it.
let watchers = [];
function watchWorkspace() {
  for (const watcher of watchers) watcher.close();
  watchers = [fs.watch(path.join(workspace, 'app'), { recursive: true }, restartApp)];
}

startApp();
watchWorkspace();

// ---------------------------------------------------------------- the skills Claude can run

/** The skills in the workspace, read from their files, so the panel shows exactly what Claude will follow. */
function skills() {
  const dir = path.join(workspace, '.claude', 'skills');
  return fs
    .readdirSync(dir)
    .filter((name) => fs.existsSync(path.join(dir, name, 'SKILL.md')))
    .map((name) => {
      const source = fs.readFileSync(path.join(dir, name, 'SKILL.md'), 'utf8');
      const front = /^---\n([\s\S]*?)\n---\n/.exec(source);
      const field = (key) => new RegExp(`^${key}: (.*)$`, 'm').exec(front?.[1] ?? '')?.[1]?.replace(/^"|"$/g, '') ?? '';
      // Every numbered item under "## Steps", numbered as in the file. A "Checkpoint:" item is where a person decides.
      const steps = [...(/\n## Steps\n([\s\S]*?)(\n## |$)/.exec(source)?.[1] ?? '').matchAll(/^(\d+)\. (?:\*\*(.+?)\*\*|Checkpoint: (.+?)[.:](?:\s|$))/gm)].map((m) => ({
        n: Number(m[1]),
        checkpoint: Boolean(m[3]),
        title: (m[2] ?? m[3]).replace(/\*\*|`/g, '').replace(/[.:,]$/, '').replace(/^./, (c) => c.toUpperCase()),
      }));
      // The step the reader replaces with their own is a file beside SKILL.md. Show it with the skill.
      const stepFiles = fs
        .readdirSync(path.join(dir, name))
        .filter((file) => file.endsWith('.md') && file !== 'SKILL.md')
        .map((file) => `\n\n───── ${file} ─────\n\n${fs.readFileSync(path.join(dir, name, file), 'utf8').trim()}`);
      return { name, description: field('description'), hint: field('argument-hint'), steps, source: source.slice(front?.[0].length ?? 0).trim() + stepFiles.join('') };
    });
}

// ---------------------------------------------------------------- events to the browser

const clients = new Set();
let history = [];

function emit(event) {
  if (event.type !== 'app') history.push(event);
  const line = `data: ${JSON.stringify(event)}\n\n`;
  for (const res of clients) res.write(line);
}

// ---------------------------------------------------------------- permissions

const READ_ONLY_UNLEASH = new Set(['search', 'inspect', 'audit', 'evaluate', 'docs']);

// Commands that only read, plus the project's checks. Claude chains these freely, so each part of a
// chain is judged on its own; anything else becomes an approval card.
const READ_ONLY = [
  /^git (diff|status|log|grep|show|ls-files|branch|rev-parse|merge-base)\b/,
  /^(cat|ls|head|tail|wc|grep|rg|sort|uniq|echo|pwd|true)\b/,
  /^sed -n\b/,
  /^find\b(?!.*-(delete|exec|execdir|ok)\b)/,
  /^npm (test|run typecheck)$/,
  /^node scripts\/release-metrics\.mjs\b/,
];

/**
 * Checking that a public web address answers, and with what: status, type and size only, the body thrown away.
 * Without this Claude cannot tell a working image or API address from a dead one.
 */
function urlCheck(command, blanked) {
  if (/https?:\/\/(localhost|127\.|0\.0\.0\.0|10\.|192\.168\.|169\.254\.|\[)/i.test(command) || /\b(http|file|ftp):/i.test(command.replace(/https:/gi, ''))) return false;
  if (!/-o\s+\/dev\/null|\s-[sSLf]*I[sSLf]*(\s|$)|--head\b/.test(blanked)) return false;
  return /^curl(\s+(-[sSLIf]+|-o\s+\/dev\/null|-w\s+QUOTED|--max-time\s+\d+|-m\s+\d+|--head|--location|--silent|--show-error|--fail|QUOTED|https:\/\/[^\s;|&<>]+))+$/.test(blanked.trim());
}

function readOnlyCommand(command) {
  // No command substitution, no writing to files, and nothing that could print a credential.
  if (/`|\$\(|<\(/.test(command) || /(PAT|TOKEN|KEY|SECRET|PASSWORD)/i.test(command)) return false;
  // Quoted text is an argument, not shell syntax, so it is blanked before the chain is split.
  const withoutSafeRedirects = command.replace(/"(?:[^"\\]|\\.)*"|'[^']*'/g, 'QUOTED').replace(/2>&1|2>\s*\/dev\/null/g, '');
  if (/[<>]/.test(withoutSafeRedirects)) return false;
  if (/^curl\b/.test(command.trim())) return urlCheck(command, withoutSafeRedirects);
  return withoutSafeRedirects
    .split(/&&|\|\||;|\|/)
    .map((part) => part.trim())
    .filter(Boolean)
    .every((part) => READ_ONLY.some((pattern) => pattern.test(part)));
}

const pending = new Map();

/** Inside the application's folder in the copy. Nothing else is the application, so changing it would show nothing. */
function inApplication(filePath) {
  const file = path.resolve(workspace, String(filePath ?? ''));
  return file.startsWith(path.join(workspace, 'app') + path.sep);
}

/** What the demo lets Claude do without asking. Everything else becomes an approval card in the browser. */
function allowedWithoutAsking(tool, input) {
  if (['Edit', 'Write', 'NotebookEdit'].includes(tool)) {
    return inApplication(input.file_path);
  }
  if (tool === 'Bash') {
    return readOnlyCommand(String(input.command ?? '').trim());
  }
  const unleash = /^mcp__unleash__(.+)$/.exec(tool)?.[1];
  if (unleash) {
    if (READ_ONLY_UNLEASH.has(unleash)) return true;
    // Creating a flag (always off) and marking one completed change nothing for users. Archiving does.
    if (unleash === 'manage_flag') return (input.operations ?? []).every((op) => ['define', 'complete'].includes(op?.action));
    return false;
  }
  // Looking something up on the public web reads, it does not change anything.
  return ['Read', 'Glob', 'Grep', 'Skill', 'Agent', 'Task', 'TodoWrite', 'WebFetch', 'WebSearch'].includes(tool);
}

function describeApproval(tool, input) {
  if (tool === 'mcp__unleash__release') {
    const flag = input.flag?.name ?? 'a flag';
    const on = input.flag?.state === 'enabled';
    const template = input.audience?.template;
    return {
      title: on ? `Turn on ${flag} in ${input.environment}` : `Turn off ${flag} in ${input.environment}`,
      detail: on ? (template ? `Applies the release template "${template}". The first milestone starts at once.` : input.audience?.milestone ? 'Starts the next milestone of the release plan.' : 'Changes who gets the feature.') : 'Rolls the change back without a deploy.',
    };
  }
  if (tool === 'mcp__unleash__manage_flag') {
    const ops = (input.operations ?? []).map((op) => `${op.action} ${op.flag}`).join(', ');
    return { title: `Unleash: ${ops}`, detail: 'An archived flag reads as off everywhere.' };
  }
  if (tool === 'AskUserQuestion') return null;
  return { title: `Use ${tool}`, detail: JSON.stringify(input).slice(0, 300) };
}

const canUseTool = async (tool, input, { signal }) => {
  if (allowedWithoutAsking(tool, input)) return { behavior: 'allow', updatedInput: input };
  // A shell command that is not read-only is refused outright: file changes go through the edit
  // tools, which stay inside the workspace, and approval cards are kept for flag changes.
  if (['Edit', 'Write', 'NotebookEdit'].includes(tool)) return { behavior: 'deny', message: 'Only the application can be changed here. It is the app/ folder: the service in app/src/, the shop page in app/shop/ and the tests in app/test/.' };
  if (tool === 'Bash') return { behavior: 'deny', message: 'Only read-only commands and the project checks run here. Change files with the Edit and Write tools, one file at a time. To check that a web address works, run one plain command per address: curl -sS -L -o /dev/null -w "%{http_code} %{content_type}" "https://..."' };
  const card = describeApproval(tool, input);
  if (!card) return { behavior: 'deny', message: 'Questions are not supported here. State your assumption and continue, or stop and report.' };

  const id = randomUUID();
  emit({ type: 'approval', id, ...card });
  // The demo workflow runs with no person in the loop: whoever started it agreed to its flag changes.
  // The card is still shown, so every change it makes is on the page.
  if (autonomous && ['mcp__unleash__release', 'mcp__unleash__manage_flag'].includes(tool)) {
    emit({ type: 'approval_done', id, allowed: true, auto: true });
    return { behavior: 'allow', updatedInput: input };
  }
  const allowed = await new Promise((resolve) => {
    pending.set(id, resolve);
    signal.addEventListener('abort', () => resolve(false), { once: true });
  });
  pending.delete(id);
  emit({ type: 'approval_done', id, allowed });
  return allowed ? { behavior: 'allow', updatedInput: input } : { behavior: 'deny', message: 'The person at the demo denied this. Stop and report what you would have done.' };
};

// ---------------------------------------------------------------- running Claude

let run = null;
let lastSessionId = null;
/** True while the session on the page was started with the demo workflow, which asks nobody. */
let autonomous = false;

const short = (file) => String(file ?? '').replace(workspace + path.sep, '');

function describeTool(name, input) {
  const unleash = /^mcp__unleash__(.+)$/.exec(name)?.[1];
  if (unleash) {
    const subject =
      input.flag?.name ??
      (Array.isArray(input.flag) ? input.flag.join(', ') : undefined) ??
      (input.operations ?? []).map((op) => `${op.action} ${op.flag}`).join(', ') ??
      '';
    const kinds = (input.queries ?? []).map((q) => [q.kind, q.flag ?? q.query].filter(Boolean).join(' ')).join(', ');
    return { kind: 'unleash', label: `Unleash ${unleash.replace('_', ' ')}`, detail: subject || kinds };
  }
  switch (name) {
    case 'Read':
      return { kind: 'read', label: 'Read', detail: short(input.file_path) };
    case 'Edit':
    case 'Write':
      return { kind: 'edit', label: 'Edited', detail: short(input.file_path) };
    case 'Bash':
      return { kind: 'run', label: 'Ran', detail: String(input.command ?? '').slice(0, 120) };
    case 'Grep':
    case 'Glob':
      return { kind: 'read', label: 'Searched', detail: String(input.pattern ?? '') };
    case 'Skill':
      return { kind: 'skill', label: 'Skill', detail: String(input.skill ?? '') };
    case 'Agent':
    case 'Task':
      return { kind: 'skill', label: 'Separate context', detail: String(input.description ?? '') };
    case 'WebFetch':
      return { kind: 'read', label: 'Looked up', detail: String(input.url ?? '').replace(/^https?:\/\//, '') };
    case 'WebSearch':
      return { kind: 'read', label: 'Searched the web', detail: String(input.query ?? '') };
    default:
      return { kind: 'other', label: name, detail: '' };
  }
}

// The panel shows which step of the skill Claude is on. Claude says so itself with a marker,
// which is taken out of the text before it is shown.
const STEP_MARKERS =
  'When you follow the skill the person started and it has a numbered "Steps" section, write a line containing only [[step N]] immediately before you start step N, where N is that step\'s number in that skill, including steps that are checkpoints. Write no marker for the steps of another skill that it runs or reads. Write the marker again whenever you go back to an earlier step. Do not write a marker for a step you skip. Never mention these markers.';
const MARKER = /\[\[step (\d+)\]\]/g;

async function runClaude(prompt, { resume } = {}) {
  const abort = new AbortController();
  run = { abort };
  const started = Date.now();
  const unleashReady = Boolean(process.env.UNLEASH_BASE_URL && process.env.UNLEASH_PAT);

  try {
    const stream = query({
      prompt,
      options: {
        cwd: workspace,
        settingSources: ['project'],
        strictMcpConfig: true,
        mcpServers: unleashReady
          ? { unleash: { type: 'http', url: `${process.env.UNLEASH_BASE_URL.replace(/\/$/, '')}/api/admin/mcp`, headers: { Authorization: `Bearer ${process.env.UNLEASH_PAT}` } } }
          : {},
        canUseTool,
        systemPrompt: { type: 'preset', preset: 'claude_code', append: STEP_MARKERS },
        abortController: abort,
        ...(resume ? { resume } : {}),
        ...(process.env.DEMO_MODEL ? { model: process.env.DEMO_MODEL } : {}),
      },
    });

    for await (const message of stream) {
      if (message.session_id) lastSessionId = message.session_id;
      const nested = Boolean(message.parent_tool_use_id);

      if (message.type === 'assistant') {
        for (const block of message.message.content) {
          if (block.type === 'text' && !nested) {
            for (const [, n] of block.text.matchAll(MARKER)) emit({ type: 'step', n: Number(n), at: Date.now() });
            const text = block.text.replace(MARKER, '').trim();
            if (text) emit({ type: 'text', text });
          }
          if (block.type === 'tool_use' && !['ToolSearch', 'TodoWrite'].includes(block.name)) emit({ type: 'tool', id: block.id, nested, ...describeTool(block.name, block.input ?? {}) });
        }
      } else if (message.type === 'user' && Array.isArray(message.message?.content)) {
        for (const block of message.message.content) {
          if (block.type === 'tool_result') emit({ type: 'tool_done', id: block.tool_use_id, ok: !block.is_error });
        }
      } else if (message.type === 'result') {
        emit({ type: 'result', at: Date.now(), ok: message.subtype === 'success', seconds: Math.round((Date.now() - started) / 1000), changed: changedFiles() });
      }
    }
  } catch (error) {
    emit({ type: abort.signal.aborted ? 'stopped' : 'error', message: String(error?.message ?? error) });
  } finally {
    run = null;
    for (const resolve of pending.values()) resolve(false);
    emit({ type: 'idle' });
    refreshUnleashStates();
  }
}

function changedFiles() {
  try {
    return git(['status', '--porcelain'])
      .split('\n')
      .map((line) => line.slice(3))
      .filter((file) => file && file !== 'node_modules');
  } catch {
    return [];
  }
}

function diff() {
  git(['add', '--intent-to-add', '--', 'app']);
  return git(['diff', '--', 'app']);
}

// ---------------------------------------------------------------- http

const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml' };

async function body(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {};
}

const json = (res, status, value) => {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(value));
};

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  const route = `${req.method} ${url.pathname}`;

  try {
    // Only this page may start runs or approve anything: a page on another site cannot read the token.
    const local = [`localhost:${PORT}`, `127.0.0.1:${PORT}`].includes(req.headers.host ?? '');
    if (!local || (req.method === 'POST' && req.headers['x-demo-token'] !== token)) return json(res, 403, { error: 'Forbidden' });

    if (route === 'GET /api/events') {
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'keep-alive' });
      for (const event of history) res.write(`data: ${JSON.stringify(event)}\n\n`);
      res.write(`data: ${JSON.stringify(appState())}\n\n`);
      res.write(`data: ${JSON.stringify({ type: run ? 'busy' : 'idle' })}\n\n`);
      clients.add(res);
      req.on('close', () => clients.delete(res));
      return;
    }

    if (route === 'GET /api/state') {
      return json(res, 200, { unleash: Boolean(process.env.UNLEASH_BASE_URL && process.env.UNLEASH_PAT), canReply: Boolean(lastSessionId), busy: Boolean(run) });
    }

    if (route === 'GET /api/skills') return json(res, 200, { skills: skills() });

    // One box, as in Claude Code: "/skill-name ..." starts that skill in a new session; anything
    // else is a reply in the session that is open, or a plain request when there is none.
    if (route === 'POST /api/run') {
      const text = String((await body(req)).text ?? '').trim();
      if (!text) return json(res, 400, { error: 'Type a command or a message' });
      if (run) return json(res, 409, { error: 'Claude is already working' });
      const command = /^\/([a-z0-9-]+)\s*([\s\S]*)$/.exec(text);
      if (command && !skills().some((skill) => skill.name === command[1])) return json(res, 400, { error: `There is no skill named /${command[1]}` });
      if (command || !lastSessionId) {
        history = [];
        autonomous = command?.[1] === 'demo-workflow';
        emit({ type: 'start', at: Date.now(), skill: command?.[1] ?? null, text: command ? command[2] : text });
        runClaude(text);
      } else {
        emit({ type: 'reply', text });
        runClaude(text, { resume: lastSessionId });
      }
      return json(res, 202, {});
    }

    if (route === 'POST /api/approve') {
      const { id, allow } = await body(req);
      pending.get(id)?.(Boolean(allow));
      return json(res, 200, {});
    }

    if (route === 'POST /api/stop') {
      run?.abort.abort();
      return json(res, 200, {});
    }

    if (route === 'POST /api/reset') {
      if (run) return json(res, 409, { error: 'Stop Claude first' });
      createWorkspace();
      watchWorkspace();
      restartApp();
      history = [];
      lastSessionId = null;
      preview = {};
      emit({ type: 'reset' });
      return json(res, 200, {});
    }

    if (route === 'GET /api/diff') return json(res, 200, { diff: diff(), changed: changedFiles() });

    if (route === 'POST /api/preview') {
      const { flag, on } = await body(req);
      if (on) preview[flag] = true;
      else delete preview[flag];
      appProcess?.send?.({ preview });
      emit(appState());
      return json(res, 200, {});
    }

    if (req.method === 'GET') {
      const file = path.join(here, 'public', url.pathname === '/' ? 'index.html' : path.normalize(url.pathname));
      if (!file.startsWith(path.join(here, 'public')) || !fs.existsSync(file)) return json(res, 404, { error: 'Not found' });
      let content = fs.readFileSync(file);
      if (file.endsWith('index.html')) content = content.toString('utf8').replace('__DEMO_TOKEN__', token);
      res.writeHead(200, { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store' });
      return res.end(content);
    }

    json(res, 404, { error: 'Not found' });
  } catch (error) {
    json(res, 503, { error: String(error?.message ?? error) });
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`Demo on http://localhost:${PORT}`);
  if (!process.env.UNLEASH_BASE_URL || !process.env.UNLEASH_PAT) console.log('UNLEASH_BASE_URL or UNLEASH_PAT is not set: Claude cannot reach Unleash, so only changes that need no flag will work.');
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    run?.abort.abort();
    appProcess?.kill('SIGTERM');
    process.exit(0);
  });
}
