const token = document.querySelector('meta[name="demo-token"]').content;
const $ = (id) => document.getElementById(id);

function h(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value === false || value == null) continue;
    if (key === 'class') node.className = value;
    else if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else node.setAttribute(key, value === true ? '' : value);
  }
  node.append(...children.flat().filter((child) => child != null && child !== false));
  return node;
}

async function post(url, payload = {}) {
  const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', 'x-demo-token': token }, body: JSON.stringify(payload) });
  const data = await res.json().catch(() => ({}));
  // The server makes a new token each time it starts, so a page loaded before a restart is refused.
  if (res.status === 403) throw new Error('The demo server was restarted since this page loaded. Reload the page and try again.');
  if (!res.ok) throw new Error(data.error ?? `Request failed (${res.status})`);
  return data;
}

const label = (key) => key.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[-_]/g, ' ').replace(/^./, (c) => c.toUpperCase());

// ------------------------------------------------------------------ the application, in a frame

// The shop is not part of this page. It is the application itself, served from Claude's copy of the
// code, so whatever Claude builds, page or service, is what shows here.
let flagNames = [];

function showApp({ running, error, flags, preview, unleash, liveFromUnleash, url }) {
  const status = $('app-status');
  status.textContent = running ? 'running Claude\u2019s copy of the code' : error ? 'the code does not load right now' : 'reloading…';
  status.className = `app-status ${running ? 'ok' : 'wait'}`;
  $('stage-url').textContent = url.replace(/^https?:\/\//, '').replace(/\/$/, '');
  if (!running) return;

  flagNames = flags;
  $('flagbar-note').textContent = flags.length
    ? 'Each flag in the code, its real state in Unleash, and a switch to see the shop as if it were on.'
    : 'There are no flags in the code yet.';
  $('flags').replaceChildren(
    ...flags.map((name) => {
      const state = unleash?.[name];
      const real = !state ? 'State in Unleash unknown' : !state.exists ? 'Not in Unleash' : state.archived ? 'Archived in Unleash' : state.on.length ? `On in ${state.on.join(', ')}` : 'Off in every environment';
      const previewing = preview[name] === true;
      const input = h('input', { type: 'checkbox', role: 'switch', checked: previewing, 'aria-label': `Preview ${name} as on` });
      input.addEventListener('change', () => post('/api/preview', { flag: name, on: input.checked }));
      return h(
        'li',
        { class: `flag ${previewing ? 'is-previewing' : ''}` },
        h('div', { class: 'flag-name' }, h('code', {}, name), h('span', { class: `flag-real ${state?.on.length ? 'is-on' : ''}` }, real)),
        h('label', { class: 'flag-preview' }, h('span', {}, previewing ? 'Previewing as on' : 'Preview as on'), h('span', { class: 'switch' }, input, h('span', { class: 'track' }))),
      );
    }),
  );
  const previewed = flags.filter((name) => preview[name] === true);
  $('preview-banner').hidden = previewed.length === 0;
  $('preview-banner').textContent = previewed.length ? `Preview: this shop is shown with ${previewed.join(' and ')} on. Shoppers get what Unleash says${liveFromUnleash ? '' : ', and every flag is off there until you release it'}.` : '';
  renderPicker();

  // Load the shop again: new code, or a flag previewed differently.
  const next = JSON.stringify([url, flags, preview]);
  if (next !== shopKey || !running) $('shop').src = `${url}?t=${Date.now()}`;
  shopKey = next;
}

let shopKey = '';

// ------------------------------------------------------------------ the Claude panel

// What the panel adds to each skill file: a plain name, and examples that show up in this shop.
const GUIDE = {
  'build-behind-a-flag': {
    step: 'Build',
    title: 'Build a change behind a flag',
    examples: () => [
      ['Add a shipping fee', 'Orders with a total under 40 pay a shipping fee of 4.90, returned as a shipping field and included in the total'],
      ['Add a second discount tier', 'Add a second volume discount tier: 20% off any line of ten or more'],
      ['Rename a helper (needs no flag)', 'Rename the round helper in checkout to roundToCents and add a doc comment to it'],
    ],
  },
  'release-a-flag': {
    step: 'Release',
    title: 'Release a flag through the approved template',
    examples: () => flagNames.map((name) => [`Release ${name} in development`, `${name} development. The change is merged and deployed there.`]),
  },
  'validate-a-release': {
    step: 'Validate',
    title: 'Judge a release, then clean up the flag',
    examples: () => flagNames.map((name) => [`Validate ${name}`, `${name} meant to raise order value without raising checkout errors`]),
  },
  'demo-workflow': {
    step: 'Demo: the whole loop',
    title: 'Demo only: build, release, validate and clean up with nobody asked',
    examples: () => [['Add a shipping fee, start to finish', 'Orders with a total under 40 pay a shipping fee of 4.90, returned as a shipping field and included in the total. Goal: raise order value without raising checkout errors']],
  },
  'check-flag-coverage': {
    step: 'Gate',
    title: 'Check that every change is behind a flag',
    examples: () => [['Check the changes Claude has made', '']],
  },
};
const ORDER = Object.keys(GUIDE);

let skills = [];
let busy = false;
let hasSession = false;

const feed = $('feed');
const promptBox = $('prompt');

function fill(text) {
  promptBox.value = text;
  promptBox.focus();
  promptBox.setSelectionRange(text.length, text.length);
  closeMenu();
}

function showSkill(skill) {
  $('skill-title').textContent = `.claude/skills/${skill.name}/SKILL.md`;
  $('skill-source').textContent = skill.source;
  $('skill-dialog').showModal();
}

function renderPicker() {
  $('skill-cards').replaceChildren(
    ...skills.map((skill, index) => {
      const guide = GUIDE[skill.name] ?? { step: '', title: skill.description, examples: () => [] };
      return h(
        'article',
        { class: 'skill' },
        h('div', { class: 'skill-top' }, h('span', { class: 'skill-n' }, String(index + 1)), h('div', {}, h('h3', {}, guide.title), h('code', { class: 'skill-cmd' }, `/${skill.name}`))),
        skill.steps.length ? h('ol', { class: 'skill-steps' }, ...skill.steps.map((step) => h('li', { class: step.checkpoint ? 'is-checkpoint' : '' }, step.checkpoint ? 'A person decides' : step.title))) : null,
        h(
          'div',
          { class: 'skill-examples' },
          ...guide.examples().map(([name, args]) => h('button', { type: 'button', class: 'example', onclick: () => fill(`/${skill.name} ${args}`.trim()) }, h('span', {}, name), h('span', { class: 'example-go' }, 'Use'))),
        ),
        h('button', { type: 'button', class: 'link', onclick: () => showSkill(skill) }, 'Read the skill'),
      );
    }),
  );
}

async function loadSkills() {
  const { skills: found } = await (await fetch('/api/skills')).json();
  skills = found.sort((a, b) => (ORDER.indexOf(a.name) + 99) % 99 - (ORDER.indexOf(b.name) + 99) % 99);
  renderPicker();
}

// --- slash menu

let menuIndex = 0;
const menuMatches = () => {
  const typed = /^\/([a-z0-9-]*)$/.exec(promptBox.value);
  return typed ? skills.filter((skill) => skill.name.includes(typed[1])) : [];
};

function closeMenu() {
  $('slash-menu').hidden = true;
}

function renderMenu() {
  const matches = menuMatches();
  const menu = $('slash-menu');
  menu.hidden = matches.length === 0;
  menuIndex = Math.min(menuIndex, Math.max(matches.length - 1, 0));
  menu.replaceChildren(
    ...matches.map((skill, index) =>
      h('li', { class: index === menuIndex ? 'is-active' : '', onmousedown: (event) => (event.preventDefault(), fill(`/${skill.name} `)) }, h('code', {}, `/${skill.name}`), h('span', {}, GUIDE[skill.name]?.title ?? skill.description)),
    ),
  );
}

promptBox.addEventListener('input', () => ((menuIndex = 0), renderMenu()));
promptBox.addEventListener('blur', closeMenu);
promptBox.addEventListener('keydown', (event) => {
  const matches = $('slash-menu').hidden ? [] : menuMatches();
  if (matches.length && ['ArrowDown', 'ArrowUp'].includes(event.key)) {
    event.preventDefault();
    menuIndex = (menuIndex + (event.key === 'ArrowDown' ? 1 : -1) + matches.length) % matches.length;
    return renderMenu();
  }
  if (matches.length && ['Enter', 'Tab'].includes(event.key)) {
    event.preventDefault();
    return fill(`/${matches[menuIndex].name} `);
  }
  if (event.key === 'Escape') return closeMenu();
  if (event.key === 'Enter' && !event.shiftKey) {
    event.preventDefault();
    $('run-form').requestSubmit();
  }
});

function setBusy(value) {
  busy = value;
  $('busy').hidden = !value;
  $('run').disabled = value;
  $('stop').hidden = !value;
  $('reset').disabled = value;
  setPlaceholder();
}

function setPlaceholder() {
  promptBox.placeholder = busy ? 'Claude is working…' : hasSession && $('picker').hidden ? 'Reply to Claude, or type / to run another skill' : 'Type / to pick a skill';
}

// --- feed

let activity = null; // the open group of tool rows
const toolRows = new Map();

function add(node) {
  showPicker(false);
  feed.append(node);
  feed.scrollTop = feed.scrollHeight;
  return node;
}

function showPicker(show) {
  $('picker').hidden = !show;
  for (const node of feed.children) if (node !== $('picker')) node.hidden = show;
  $('show-skills').hidden = show || feed.children.length < 2;
  $('show-skills').textContent = 'Skills';
  setPlaceholder();
  if (!show) feed.scrollTop = feed.scrollHeight;
}

function clearFeed() {
  stepper = null;
  feed.replaceChildren($('picker'));
  activity = null;
  toolRows.clear();
  $('show-diff').hidden = true;
  showPicker(true);
}

/** Inline `code` and **bold**, built as nodes so model output is never parsed as HTML. */
function inline(text) {
  return text.split(/(`[^`]+`|\*\*[^*]+\*\*)/g).map((part) => {
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) return h('code', {}, part.slice(1, -1));
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) return h('strong', {}, part.slice(2, -2));
    return part;
  });
}

const FIELD = /^([A-Z][A-Z ]{2,}):\s*(.*)$/;
const GOOD = /^(PASS|KEEP)\b/;
const BAD = /^(FAIL|ROLL BACK)\b/;

/** The fixed result form the skills end with becomes a card; everything else is prose. */
function resultCard(block) {
  const rows = [];
  for (const line of block.split('\n')) {
    const field = FIELD.exec(line);
    if (field) rows.push([field[1], field[2]]);
    else if (rows.length && line.trim()) rows.at(-1)[1] += `\n${line.trim()}`;
  }
  if (rows.length < 2) return h('pre', { class: 'code' }, block);
  return h(
    'dl',
    { class: 'result-card' },
    ...rows.flatMap(([key, value]) => [h('dt', {}, label(key.toLowerCase())), h('dd', { class: GOOD.test(value) ? 'good' : BAD.test(value) ? 'bad' : '' }, ...inline(value))]),
  );
}

function prose(text) {
  const out = [];
  const parts = text.split(/```[a-z]*\n([\s\S]*?)```/g);
  parts.forEach((part, index) => {
    if (index % 2 === 1) return out.push(resultCard(part.trim()));
    let list = null;
    for (const raw of part.split('\n')) {
      const line = raw.trim();
      if (!line) {
        list = null;
        continue;
      }
      const bullet = /^([-*]|\d+\.)\s+(.*)$/.exec(line);
      const heading = /^#{1,4}\s+(.*)$/.exec(line);
      if (bullet) {
        if (!list) out.push((list = h('ul', {})));
        list.append(h('li', {}, ...inline(bullet[2])));
      } else {
        list = null;
        out.push(heading ? h('p', { class: 'say-head' }, ...inline(heading[1])) : h('p', {}, ...inline(line)));
      }
    }
  });
  return out;
}

// --- the steps of the running skill

let stepper = null;

const CHECK = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const PERSON = '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="5.2" r="2.6" fill="currentColor"/><path d="M2.8 14c.5-3 2.6-4.4 5.2-4.4s4.7 1.4 5.2 4.4z" fill="currentColor"/></svg>';

/** A vertical track of the skill's steps. Claude reports the step it starts; the track shows where it is. */
function createStepper(skill, startedAt) {
  const steps = skill.steps.map((step) => {
    const dot = h('span', { class: 'step-dot' });
    const time = h('span', { class: 'step-time' });
    const live = h('span', { class: 'step-live' });
    const node = h('li', { class: `step is-todo ${step.checkpoint ? 'is-checkpoint' : ''}` }, dot, h('div', { class: 'step-body' }, h('div', { class: 'step-line' }, h('span', { class: 'step-title' }, step.checkpoint ? 'A person decides' : step.title), time), step.checkpoint ? h('span', { class: 'step-note' }, step.title) : null, live));
    return { ...step, node, dot, time, live, state: 'todo', since: 0 };
  });
  const count = h('span', { class: 'track-count' }, 'Starting');
  const bar = h('span', { class: 'track-bar' }, h('span', {}));
  const node = h(
    'section',
    { class: 'runsteps' },
    h('header', {}, h('code', {}, `/${skill.name}`), count, h('button', { type: 'button', class: 'link', onclick: () => showSkill(skill) }, 'Read the skill')),
    bar,
    h('ol', {}, ...steps.map((step) => step.node)),
  );
  let current = null;

  function set(step, state) {
    step.state = state;
    step.node.className = `step is-${state} ${step.checkpoint ? 'is-checkpoint' : ''}`;
    step.dot.innerHTML = state === 'done' ? CHECK : step.checkpoint ? PERSON : '';
    if (state !== 'current' && state !== 'yours') step.live.textContent = '';
    if (state === 'yours') step.live.textContent = 'Your turn';
  }

  function progress() {
    const reached = steps.filter((step) => ['done', 'skipped', 'yours'].includes(step.state)).length + (current ? 0.5 : 0);
    bar.firstChild.style.width = `${Math.min(100, (reached / steps.length) * 100)}%`;
  }

  function close(step, at) {
    if (step.since && at) step.time.textContent = `${Math.max(1, Math.round((at - step.since) / 1000))} s`;
    set(step, 'done');
  }

  for (const step of steps) set(step, 'todo');

  return {
    node,
    go(n, at) {
      const next = steps.find((step) => step.n === n);
      if (!next || next === current) return;
      if (current) close(current, at);
      // Steps passed over on the way forward were not needed for this change.
      for (const step of steps) if (step.n < n && step.state === 'todo') set(step, 'skipped');
      current = next;
      current.since = at ?? Date.now();
      current.time.textContent = '';
      set(current, 'current');
      count.textContent = `Step ${steps.indexOf(current) + 1} of ${steps.length}`;
      node.classList.remove('is-finished', 'is-failed');
      progress();
    },
    now(text, waiting = false) {
      if (!current) this.go(steps[0].n, startedAt);
      current.live.textContent = text;
      current.node.classList.toggle('is-waiting', waiting);
    },
    resume() {
      const yours = steps.find((step) => step.state === 'yours');
      if (yours) set(yours, 'done');
      node.classList.remove('is-finished');
      count.textContent = 'Continuing';
    },
    finish(ok, at) {
      if (!ok) {
        if (current) set(current, 'failed');
        node.classList.add('is-failed');
        count.textContent = 'Stopped';
        current = null;
        return;
      }
      // The run ends either on a checkpoint or just before one: that is where the person takes over.
      const handover = current?.checkpoint ? current : steps[steps.indexOf(current) + 1]?.checkpoint ? steps[steps.indexOf(current) + 1] : null;
      if (current && current !== handover) close(current, at);
      if (handover) set(handover, 'yours');
      current = null;
      node.classList.add('is-finished');
      count.textContent = handover ? 'Waiting for you' : 'Done';
      progress();
    },
  };
}

const ICON = { read: '◦', edit: '✎', run: '▸', unleash: '⚑', skill: '◆', other: '·' };

const handlers = {
  start({ skill: name, text, at }) {
    clearFeed();
    hasSession = true;
    const skill = skills.find((s) => s.name === name);
    add(h('div', { class: 'ask' }, name ? h('code', { class: 'ask-cmd' }, `/${name}`) : null, text ? h('p', {}, text) : null));
    stepper = skill?.steps.length ? createStepper(skill, at) : null;
    if (stepper) add(stepper.node);
  },
  step({ n, at }) {
    stepper?.go(n, at);
  },
  reply({ text }) {
    activity = null;
    stepper?.resume();
    add(h('div', { class: 'ask' }, h('p', {}, text)));
  },
  text({ text }) {
    activity = null;
    add(h('div', { class: 'say' }, ...prose(text)));
  },
  tool({ id, kind, label: name, detail, nested }) {
    if (!activity) activity = add(h('ul', { class: 'activity' }));
    const row = h('li', { class: `tool tool-${kind} ${nested ? 'nested' : ''} running` }, h('span', { class: 'tool-icon' }, ICON[kind] ?? '·'), h('span', { class: 'tool-label' }, name), h('span', { class: 'tool-detail', title: detail }, detail));
    toolRows.set(id, row);
    activity.append(row);
    if (!nested || kind === 'unleash') stepper?.now(`${name} ${detail}`.trim());
    feed.scrollTop = feed.scrollHeight;
  },
  tool_done({ id, ok }) {
    const row = toolRows.get(id);
    if (!row) return;
    row.classList.remove('running');
    if (!ok) row.classList.add('failed');
  },
  approval({ id, title, detail }) {
    activity = null;
    stepper?.now('Waiting for your approval', true);
    add(
      h(
        'div',
        { class: 'approval', id: `approval-${id}` },
        h('p', { class: 'approval-kicker' }, 'Claude is waiting for you'),
        h('p', { class: 'approval-title' }, title),
        h('p', { class: 'approval-detail' }, detail),
        h(
          'div',
          { class: 'approval-foot' },
          h('button', { type: 'button', class: 'ghost', onclick: () => post('/api/approve', { id, allow: false }) }, 'Deny'),
          h('button', { type: 'button', class: 'primary', onclick: () => post('/api/approve', { id, allow: true }) }, 'Approve'),
        ),
      ),
    );
  },
  approval_done({ id, allowed, auto }) {
    stepper?.now(auto ? 'Approved by the demo workflow' : allowed ? 'Approved' : 'Denied');
    const card = $(`approval-${id}`);
    if (!card) return;
    card.classList.add(allowed ? 'approved' : 'denied');
    card.querySelector('.approval-kicker').textContent = auto ? 'Approved automatically: the demo workflow asks nobody' : allowed ? 'You approved' : 'You denied';
    card.querySelector('.approval-foot').remove();
  },
  result({ ok, seconds, changed, at }) {
    activity = null;
    stepper?.finish(ok, at);
    add(h('p', { class: `done ${ok ? '' : 'done-bad'}` }, ok ? `Finished in ${seconds} s` : `Stopped with an error after ${seconds} s`, changed?.length ? ` · ${changed.length} file${changed.length === 1 ? '' : 's'} changed` : ''));
    $('show-diff').hidden = !changed?.length;
  },
  error({ message }) {
    activity = null;
    stepper?.finish(false);
    add(h('p', { class: 'done done-bad' }, message));
  },
  stopped() {
    activity = null;
    stepper?.finish(false);
    add(h('p', { class: 'done' }, 'Stopped.'));
  },
  reset() {
    hasSession = false;
    clearFeed();
    loadSkills();
  },
  busy: () => setBusy(true),
  idle() {
    setBusy(false);
    for (const row of toolRows.values()) row.classList.remove('running');
  },
  app: (state) => showApp(state),
};

function listen() {
  const source = new EventSource('/api/events');
  let first = true;
  source.onopen = () => {
    // A reconnect replays the run so far.
    if (!first) clearFeed();
    first = false;
  };
  source.onmessage = (message) => {
    const event = JSON.parse(message.data);
    if (['start', 'reply'].includes(event.type)) setBusy(true);
    handlers[event.type]?.(event);
  };
}

// ------------------------------------------------------------------ wiring

$('run-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const text = promptBox.value.trim();
  if (busy || !text) return;
  try {
    await post('/api/run', { text });
    promptBox.value = '';
  } catch (error) {
    handlers.error({ message: error.message });
  }
});

$('stop').addEventListener('click', () => post('/api/stop'));
$('show-skills').addEventListener('click', () => showPicker($('picker').hidden));

$('reset').addEventListener('click', () => $('reset-dialog').showModal());
$('reset-cancel').addEventListener('click', () => $('reset-dialog').close());
$('reset-confirm').addEventListener('click', async () => {
  $('reset-dialog').close();
  try {
    await post('/api/reset');
  } catch (error) {
    handlers.error({ message: error.message });
  }
});

$('show-diff').addEventListener('click', async () => {
  const { diff } = await (await fetch('/api/diff')).json();
  $('diff').replaceChildren(
    ...diff.split('\n').map((line) => h('span', { class: line.startsWith('+') && !line.startsWith('+++') ? 'add' : line.startsWith('-') && !line.startsWith('---') ? 'del' : line.startsWith('@@') || line.startsWith('diff ') ? 'hunk' : '' }, `${line}\n`)),
  );
  $('diff-dialog').showModal();
});
$('close-diff').addEventListener('click', () => $('diff-dialog').close());
$('close-skill').addEventListener('click', () => $('skill-dialog').close());

fetch('/api/state')
  .then((res) => res.json())
  .then(({ unleash, canReply }) => {
    hasSession = canReply;
    if (!unleash) $('picker').prepend(h('p', { class: 'done done-bad' }, 'Unleash is not configured (UNLEASH_BASE_URL and UNLEASH_PAT). Only changes that need no flag will work.'));
  });

loadSkills().then(listen);
