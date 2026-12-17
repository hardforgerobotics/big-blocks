// version: 2.4 (2026-12-16) hover speech waits for the pointer to rest; large pointer
// Big Blocks - page logic: three views (list, blocks, drive), speech, sounds, run/stop.
(function () {
  const $ = (id) => document.getElementById(id);
  const store = {
    get(key, fallback) {
      try { const v = localStorage.getItem('bigblocks.' + key); return v ? JSON.parse(v) : fallback; }
      catch (e) { return fallback; }
    },
    set(key, value) {
      try { localStorage.setItem('bigblocks.' + key, JSON.stringify(value)); } catch (e) { /* ignore */ }
    },
  };

  const cfg = Object.assign({ rate: 1, voice: true, scale: 1.7, view: 'blocks', cursor: 'big' }, BB.DEFAULT_CONFIG, store.get('cfg', {}));
  const saveCfg = () => store.set('cfg', cfg);

  // ---------- speech and sounds ----------
  const caption = $('caption');
  const live = $('live');
  let liveTick = 0;

  // say() shows the text, speaks it with the page voice, and (unless
  // live:false) announces it to a screen reader through the live region.
  // Use live:false for things a screen reader already reads by itself,
  // such as the name of the button that just got focus.
  function say(text, opts) {
    opts = opts || {};
    caption.textContent = text;
    if (opts.live !== false) {
      liveTick ^= 1; // a changing invisible character makes repeats get announced
      live.textContent = text + (liveTick ? ' ' : '');
    }
    if (cfg.voice) voice.speak(text, opts.interrupt !== false);
  }

  // The page voice. Chrome's speech engine can silently get stuck (after a
  // cancel followed at once by a new sentence, after long sentences, or when
  // it is left paused), and then nothing is spoken until the page reloads.
  // So: one sentence at a time from our own queue, a short gap after every
  // cancel, and a watchdog that resets the engine if a sentence never starts
  // or never ends.
  const voice = (() => {
    const synth = window.speechSynthesis;
    let queue = [];
    let current = null;   // { u, text, started, retried }
    let pumpTimer = null;
    let watchdog = null;
    let chosen = null;
    let lastEvent = 'nothing spoken yet';
    const note = (what, item) => { lastEvent = `${what}: "${item.text.slice(0, 40)}"`; };

    function pickVoice() {
      if (!synth) return;
      // Leave the computer's own default voice alone when it is English;
      // only pick one ourselves when the default would read English badly.
      const all = synth.getVoices();
      const def = all.find((v) => v.default);
      if (!all.length || (def && /^en/i.test(def.lang))) { chosen = null; return; }
      const english = all.filter((v) => /^en/i.test(v.lang));
      chosen = english.find((v) => v.localService) || english[0] || null;
    }
    if (synth) {
      pickVoice();
      if (synth.addEventListener) synth.addEventListener('voiceschanged', pickVoice);
    }

    // Chrome's speech can jam for the whole browser; only restarting Chrome clears it.
    let isStuck = false;
    function stuck(yes) {
      if (yes === isStuck) return;
      isStuck = yes;
      const warn = document.getElementById('warn');
      warn.hidden = !yes;
      if (yes) warn.textContent = 'The voice is stuck on this computer. Quit Chrome completely and open it again. Your program is saved.';
    }

    function later(ms) {
      clearTimeout(pumpTimer);
      pumpTimer = setTimeout(pump, ms);
    }

    function finish(item) {
      if (current !== item) return; // an old sentence we already gave up on
      current = null;
      clearTimeout(watchdog);
      later(0);
    }

    function reset() {
      clearTimeout(watchdog);
      current = null;
      try { synth.cancel(); } catch (e) { /* ignore */ }
    }

    function pump() {
      if (!synth || current || !queue.length) return;
      const item = queue.shift();
      const u = new SpeechSynthesisUtterance(item.text);
      u.rate = Number(cfg.rate) || 1;
      u.lang = 'en-US';
      u.onstart = () => { item.started = true; note('started', item); stuck(false); };
      u.onend = () => { note('finished', item); finish(item); };
      u.onerror = (ev) => { note('error ' + (ev && ev.error), item); finish(item); };
      if (chosen) { u.voice = chosen; u.lang = chosen.lang; }
      item.u = u; // keep a reference so Chrome does not drop it mid-sentence
      current = item;
      try { synth.resume(); synth.speak(u); } catch (e) { current = null; return; }

      const limit = 4000 + item.text.length * 150; // generous time to finish
      const check = (waited) => {
        if (current !== item) return;
        if (!item.started && waited >= 4000) {
          // Never started: the engine is stuck. Reset it and try this sentence once more.
          note('never started, engine reset', item);
          reset();
          if (!item.retried) { item.retried = true; item.started = false; queue.unshift(item); }
          else stuck(true); // failed twice: tell the grown-up instead of staying silent
          later(150);
        } else if (waited >= limit) {
          note('never finished, engine reset', item);
          reset(); // started but never finished
          later(150);
        } else {
          watchdog = setTimeout(() => check(waited + 500), 500);
        }
      };
      watchdog = setTimeout(() => check(500), 500);
    }

    return {
      speak(text, interrupt) {
        if (!synth) return;
        const parts = String(text).split(/(?<=[.!?])\s+/); // sentence ends only, so "0.5" stays whole
        const items = parts.map((t) => t.trim()).filter(Boolean).map((t) => ({ text: t }));
        if (interrupt) {
          queue = items;
          if (current || synth.speaking || synth.pending) reset();
          later(80); // Chrome drops a sentence spoken straight after a cancel
        } else {
          queue.push(...items);
          if (!current) later(0);
        }
      },
      stop() { queue = []; if (synth) reset(); },
      // A plain report for grown-ups, shown in SETUP.
      info() {
        if (!synth) return 'This browser has no speech.';
        const all = synth.getVoices();
        const def = all.find((v) => v.default);
        return [
          `Voices installed: ${all.length}`,
          `Default voice: ${def ? def.name + ' (' + def.lang + ')' : 'none'}`,
          `Voice in use: ${chosen ? chosen.name : 'the default'}`,
          `Engine: speaking ${synth.speaking}, waiting ${synth.pending}, paused ${synth.paused}`,
          `Last event: ${lastEvent}`,
          `Page voice switch: ${cfg.voice ? 'on' : 'off'}`,
        ].join('\n');
      },
    };
  })();

  let audio = null;
  function tone(freq, ms, delay) {
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)();
      const t = audio.currentTime + (delay || 0) / 1000;
      const osc = audio.createOscillator();
      const gain = audio.createGain();
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.2, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + ms / 1000);
      osc.connect(gain).connect(audio.destination);
      osc.start(t);
      osc.stop(t + ms / 1000);
    } catch (e) { /* no sound available */ }
  }
  const sounds = {
    pick: () => tone(520, 90),
    snap: () => { tone(520, 80); tone(780, 120, 80); },
    loose: () => tone(300, 200),
    remove: () => { tone(400, 100); tone(220, 200, 100); },
    add: () => tone(780, 120),
    go: () => { tone(523, 100); tone(659, 100, 100); tone(784, 160, 200); },
    done: () => { tone(784, 120); tone(1047, 250, 120); },
    error: () => { tone(200, 250); tone(160, 350, 250); },
  };

  // ---------- workspace (block view; also holds the program for every view) ----------
  const theme = Blockly.Theme.defineTheme('bigbold', {
    name: 'bigbold',
    base: Blockly.Themes.Classic,
    blockStyles: BB.BLOCK_STYLES,
    fontStyle: { family: '"Atkinson Hyperlegible", Verdana, Arial, sans-serif', weight: 'bold', size: 15 },
    componentStyles: {
      workspaceBackgroundColour: '#ffffff',
      flyoutBackgroundColour: '#d9dee7',
      flyoutOpacity: 1,
      scrollbarColour: '#333333',
      scrollbarOpacity: 0.8,
    },
    startHats: true,
  });

  const ws = Blockly.inject('blockly', {
    toolbox: { kind: 'flyoutToolbox', contents: BB.PALETTE.map((p) => ({ kind: 'block', type: p.type })) },
    renderer: 'zelos',
    theme,
    media: 'vendor/media/',
    sounds: false,
    trashcan: true,
    zoom: { controls: false, wheel: false, pinch: true, startScale: cfg.scale, minScale: 1, maxScale: 3.2 },
    move: { scrollbars: true, drag: true, wheel: true },
  });
  const flyoutWs = ws.getFlyout() ? ws.getFlyout().getWorkspace() : null;

  let loading = true;
  function ensureStart() {
    let start = BB.startBlock(ws);
    if (!start) {
      start = ws.newBlock('bb_start');
      start.initSvg();
      start.render();
      start.moveBy(30, 30);
    }
    start.setDeletable(false);
    start.setMovable(false);
  }
  try {
    const saved = store.get('program', null);
    if (saved) Blockly.serialization.workspaces.load(saved, ws);
  } catch (e) { ws.clear(); }
  ensureStart();
  setTimeout(() => { loading = false; }, 0);

  let quiet = false;     // true while the page itself changes blocks
  let quietTimer = null;
  let dragging = false;
  let view = cfg.view;

  // Run a change to the blocks as one undo step, without the drag/delete speech.
  function edit(fn) {
    Blockly.Events.setGroup(true);
    quiet = true;
    try { return fn(); }
    finally {
      Blockly.Events.setGroup(false);
      clearTimeout(quietTimer);
      quietTimer = setTimeout(() => { quiet = false; }, 100);
    }
  }

  function newBlock(type) {
    const block = ws.newBlock(type);
    block.initSvg();
    block.render();
    return block;
  }

  function blockFromElement(el) {
    const g = el && el.closest ? el.closest('g[data-id]') : null;
    if (!g) return null;
    const id = g.getAttribute('data-id');
    const inFlyout = !!el.closest('.blocklyFlyout');
    const block = (inFlyout && flyoutWs ? flyoutWs : ws).getBlockById(id);
    return block ? { block, inFlyout } : null;
  }

  function placeText(block) {
    const step = BB.stepOf(ws, block);
    if (!step) return 'It is not joined to the program. Drag it under the last block.';
    const parent = block.getSurroundParent();
    return `Step ${step}` + (parent ? ', inside repeat.' : '.');
  }

  // Block view: add a block to the end of the program (palette press or number key).
  function addBlock(type) {
    let block;
    edit(() => {
      block = newBlock(type);
      const last = BB.lastInProgram(ws);
      if (last && last.nextConnection) last.nextConnection.connect(block.previousConnection);
    });
    sounds.add();
    say(`Added ${BB.describe(block)}. Step ${BB.stepOf(ws, block)}.`);
  }

  // ---------- block view: spoken feedback for what the child is doing ----------
  let lastHover = null;
  let listTimer = null;

  ws.addChangeListener((e) => {
    if (loading) return;
    const E = Blockly.Events;
    if (!e.isUiEvent) {
      store.set('program', Blockly.serialization.workspaces.save(ws));
      if (view === 'list') { clearTimeout(listTimer); listTimer = setTimeout(() => renderList(), 30); }
    }

    if (e.type === E.BLOCK_DRAG) {
      const block = ws.getBlockById(e.blockId);
      if (e.isStart) {
        dragging = true;
        sounds.pick();
        if (block) say(`Picked up ${BB.nameOf(block.type)}.`);
      } else {
        dragging = false;
        setTimeout(() => {
          const b = ws.getBlockById(e.blockId);
          if (!b) return; // it went in the trash; the delete event speaks
          if (BB.stepOf(ws, b)) sounds.snap(); else sounds.loose();
          say(`Dropped ${BB.nameOf(b.type)}. ${placeText(b)}`);
        }, 30);
      }
    } else if (quiet) {
      return;
    } else if (e.type === E.BLOCK_DELETE) {
      sounds.remove();
      say(`Deleted ${BB.nameOf(e.oldJson ? e.oldJson.type : '')}.`);
    } else if (e.type === E.BLOCK_CHANGE && e.element === 'field') {
      const block = ws.getBlockById(e.blockId);
      if (block) say(`Changed to ${BB.valueText(block.type, e.newValue)}.`);
    } else if (e.type === E.SELECTED && e.newElementId && !dragging) {
      const block = ws.getBlockById(e.newElementId);
      if (block && block.type === 'bb_start') say('Start. Your program begins here.');
      else if (block) say(`${BB.describe(block)}. ${placeText(block)}`);
    }
  });

  // Hover speech waits until the pointer rests on something, so sweeping the
  // mouse across the page does not read out everything on the way.
  const HOVER_MS = 450;
  const hoverTimers = {};
  function hoverSay(kind, text) {
    clearTimeout(hoverTimers[kind]);
    hoverTimers[kind] = text ? setTimeout(() => say(text, { live: false }), HOVER_MS) : null;
  }
  // A press says its own thing, so drop any hover speech that was about to start.
  document.addEventListener('pointerdown', () => { hoverSay('block', null); hoverSay('button', null); }, true);

  // Resting the pointer on any block says what it is.
  const area = $('blockly');
  area.addEventListener('pointerover', (ev) => {
    if (dragging) return;
    const hit = blockFromElement(ev.target);
    const key = hit ? (hit.inFlyout ? 'f:' : 'w:') + hit.block.id : null;
    if (key === lastHover) return;
    lastHover = key;
    if (!hit) hoverSay('block', null);
    else if (hit.inFlyout) hoverSay('block', `${BB.nameOf(hit.block.type)} block. Press to add it.`);
    else if (hit.block.type === 'bb_start') hoverSay('block', 'Start.');
    else hoverSay('block', BB.describe(hit.block) + '.');
  });
  area.addEventListener('pointerleave', () => { lastHover = null; hoverSay('block', null); });

  // A press on a palette block (no drag) adds it to the end of the program.
  let press = null;
  document.addEventListener('pointerdown', (ev) => {
    const hit = blockFromElement(ev.target);
    press = hit && hit.inFlyout ? { type: hit.block.type, x: ev.clientX, y: ev.clientY, t: Date.now() } : null;
  }, true);
  document.addEventListener('pointerup', (ev) => {
    const p = press;
    press = null;
    if (!p) return;
    const moved = Math.hypot(ev.clientX - p.x, ev.clientY - p.y);
    if (moved < 5 && Date.now() - p.t < 800) addBlock(p.type);
  }, true);

  // ---------- list view: the same program as a keyboard-friendly list ----------
  const rowsEl = $('lv-rows');
  const STYLE_CLASS = {
    bb_forward: 'c-move', bb_backward: 'c-move', bb_left: 'c-turn', bb_right: 'c-turn',
    bb_wait: 'c-wait', bb_beep: 'c-sound', bb_repeat: 'c-repeat',
  };
  let cursorKey = null;   // which row is chosen
  let cursorIndex = -1;
  let runningId = null;   // block the robot is doing right now

  $('lv-add').innerHTML = BB.PALETTE.map((p, i) =>
    `<button data-type="${p.type}" class="${STYLE_CLASS[p.type]}" data-say="${p.name}. Press to add."><span class="key" aria-hidden="true">${i + 1}</span>${p.name}</button>`
  ).join('');
  $('lv-add').addEventListener('click', (ev) => {
    const b = ev.target.closest('button[data-type]');
    if (b) listAdd(b.dataset.type);
  });

  function totalSteps(list) { return list.filter((r) => r.kind === 'block').length; }

  function renderList(focus) {
    const list = BB.rows(ws);
    if (!list.length) return;
    let ci = list.findIndex((r) => r.key === cursorKey);
    if (ci < 0) ci = cursorIndex < 0 ? list.length - 1 : Math.min(cursorIndex, list.length - 1);
    cursorKey = list[ci].key;
    cursorIndex = ci;
    const hadFocus = rowsEl.contains(document.activeElement);
    const total = totalSteps(list);
    rowsEl.textContent = '';
    list.forEach((r, i) => {
      const li = document.createElement('li');
      li.setAttribute('role', 'option');
      li.id = 'row-' + i;
      li.dataset.index = i;
      li.tabIndex = i === ci ? 0 : -1;
      li.setAttribute('aria-selected', String(i === ci));
      li.setAttribute('aria-label', BB.rowLabel(r, total));
      li.style.setProperty('--depth', r.depth);
      if (r.kind === 'block') {
        const num = document.createElement('span');
        num.className = 'num';
        num.textContent = r.step;
        li.append(num, BB.describe(r.block));
        if (r.block.id === runningId) li.classList.add('running');
      } else {
        li.className = 'plain';
        li.textContent = r.kind === 'start' ? 'Start' : 'End of repeat';
      }
      rowsEl.appendChild(li);
    });
    if (focus || hadFocus) rowsEl.children[ci].focus();
  }

  function currentRow() {
    const list = BB.rows(ws);
    const i = list.findIndex((r) => r.key === cursorKey);
    return { list, i: i < 0 ? list.length - 1 : i, row: list[i < 0 ? list.length - 1 : i] };
  }

  function moveCursor(to) {
    const list = BB.rows(ws);
    const i = Math.max(0, Math.min(list.length - 1, to));
    cursorKey = list[i].key;
    cursorIndex = i;
    renderList(true);
    // The screen reader reads the focused row itself; the page voice says it too.
    say(BB.rowLabel(list[i], totalSteps(list)), { live: false });
  }

  function whereText(block) {
    const list = BB.rows(ws);
    const row = list.find((r) => r.kind === 'block' && r.block.id === block.id);
    return row ? `Step ${row.step} of ${totalSteps(list)}.${row.depth ? ' Inside repeat.' : ''}` : '';
  }

  function listAdd(type) {
    const { row } = currentRow();
    let block;
    edit(() => {
      block = newBlock(type);
      BB.insertAfter(row, block);
    });
    cursorKey = 'block:' + block.id;
    sounds.add();
    renderList();
    say(`Added ${BB.describe(block)}. ${whereText(block)}`);
  }

  function listOp(op) {
    const { list, i, row } = currentRow();
    if (row.kind !== 'block') {
      sounds.loose();
      say('Choose a step first. Use the Up and Down arrows.');
      return;
    }
    const block = row.block;
    if (op === 'up' || op === 'down') {
      const ok = edit(() => BB.moveBlock(ws, block, op === 'up' ? -1 : 1));
      if (!ok) { sounds.loose(); say(op === 'up' ? 'It is already the first step.' : 'It is already the last step.'); return; }
      sounds.snap();
      renderList();
      say(`Moved ${op === 'up' ? 'earlier' : 'later'}. ${whereText(block)}`);
    } else if (op === 'less' || op === 'more') {
      if (!block.getField('N')) { sounds.loose(); say('This step has no number.'); return; }
      const v = edit(() => BB.changeValue(block, op === 'more' ? 1 : -1));
      if (v === null) { sounds.loose(); say(op === 'more' ? 'That is the biggest.' : 'That is the smallest.'); return; }
      tone(op === 'more' ? 700 : 450, 70);
      renderList();
      say(BB.valueText(block.type, v) + '.');
    } else if (op === 'delete') {
      const name = BB.describe(block);
      cursorKey = list[i - 1].key;
      edit(() => block.dispose(true));
      sounds.remove();
      renderList();
      say(`Deleted ${name}.`);
    }
  }

  $('lv-actions').addEventListener('click', (ev) => {
    const b = ev.target.closest('button[data-op]');
    if (b) listOp(b.dataset.op);
  });
  rowsEl.addEventListener('click', (ev) => {
    const li = ev.target.closest('li');
    if (li) moveCursor(Number(li.dataset.index));
  });
  rowsEl.addEventListener('keydown', (ev) => {
    if (ev.ctrlKey || ev.metaKey) return;
    const k = ev.key;
    const mover = ev.shiftKey || ev.altKey;
    let done = true;
    if (k === 'ArrowDown') mover ? listOp('down') : moveCursor(cursorIndex + 1);
    else if (k === 'ArrowUp') mover ? listOp('up') : moveCursor(cursorIndex - 1);
    else if (k === 'Home') moveCursor(0);
    else if (k === 'End') moveCursor(Infinity);
    else if (k === 'ArrowLeft' || k === '-') listOp('less');
    else if (k === 'ArrowRight' || k === '+' || k === '=') listOp('more');
    else if (k === 'Delete' || k === 'Backspace') listOp('delete');
    else if (k === 'Enter' || k === ' ') {
      const { list, row } = currentRow();
      say(BB.rowLabel(row, totalSteps(list)));
    } else done = false;
    if (done) ev.preventDefault();
  });

  function markRunning(id) {
    runningId = id;
    ws.highlightBlock(id);
    rowsEl.querySelectorAll('li.running').forEach((li) => li.classList.remove('running'));
    if (!id || view !== 'list') return;
    const list = BB.rows(ws);
    const i = list.findIndex((r) => r.kind === 'block' && r.block.id === id);
    if (i >= 0 && rowsEl.children[i]) rowsEl.children[i].classList.add('running');
  }

  // ---------- views ----------
  const VIEW_EL = { list: $('listview'), blocks: $('blockly'), drive: $('driveview') };
  const VIEW_SAY = {
    list: 'List view. Your program is a list of steps.',
    blocks: 'Block view. Press a block on the left to add it.',
    drive: 'Drive view. Press a button to move the robot.',
  };
  function setView(v, announce) {
    view = VIEW_EL[v] ? v : 'blocks';
    cfg.view = view;
    saveCfg();
    Object.keys(VIEW_EL).forEach((k) => VIEW_EL[k].classList.toggle('active', k === view));
    document.querySelectorAll('#views button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.view === view)));
    if (view === 'list') renderList();
    if (view === 'blocks') Blockly.svgResize(ws);
    if (announce) say(VIEW_SAY[view]);
  }
  $('views').addEventListener('click', (ev) => {
    const b = ev.target.closest('button[data-view]');
    if (b) setView(b.dataset.view, true);
  });

  // ---------- keys that work without the mouse ----------
  const DRIVE_KEYS = { ArrowUp: 'f', ArrowDown: 'b', ArrowLeft: 'l', ArrowRight: 'r', b: 'p', B: 'p' };
  document.addEventListener('keydown', (ev) => {
    if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
    const t = ev.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA')) return;
    if ($('settings').open || $('help').open) return;
    if (view === 'drive') {
      const cmd = DRIVE_KEYS[ev.key];
      if (cmd) { ev.preventDefault(); drive(cmd); }
      return;
    }
    const i = Number(ev.key) - 1;
    if (ev.key.length === 1 && Number.isInteger(i) && BB.PALETTE[i]) {
      ev.preventDefault();
      if (view === 'list') listAdd(BB.PALETTE[i].type); else addBlock(BB.PALETTE[i].type);
    }
  });

  // Buttons say what they do on hover and keyboard focus (page voice only:
  // a screen reader already reads the focused button).
  let lastSaid = null;
  const sayButton = (ev) => {
    const b = ev.target.closest ? ev.target.closest('button[data-say]') : null;
    if (ev.type === 'pointerover') {
      if (b === lastSaid) return;
      lastSaid = b;
      hoverSay('button', b ? b.dataset.say : null); // after the pointer rests
      return;
    }
    if (b) say(b.dataset.say, { live: false }); // keyboard focus: say it at once
  };
  document.addEventListener('pointerover', sayButton);
  document.addEventListener('focusin', sayButton);

  // ---------- hub ----------
  const btnConnect = $('btn-connect');
  let steps = [];
  let hadError = false;
  let outBuffer = '';
  let busy = false;
  let hubProgram = null;   // 'program' or 'drive': what we last started on the hub
  let driveActive = false; // the drive program is running and listening
  let drivePending = false;
  let driveTimer = null;
  let driveWait = null;    // { resolve, reject } while waiting for the drive program to start

  function showConnected() {
    btnConnect.textContent = Hub.connected ? 'HUB OK' : 'CONNECT';
    btnConnect.classList.toggle('on', Hub.connected);
    const text = Hub.connected ? 'Hub is connected. Press to disconnect.' : 'Connect to the hub.';
    btnConnect.dataset.say = text;
    btnConnect.setAttribute('aria-label', text);
  }

  function explain(err) {
    const m = String((err && err.message) || err);
    if (m === 'SAID') return null; // already explained out loud
    if (err && err.name === 'NotFoundError') return 'No hub was chosen.';
    if (m === 'OLD_FIRMWARE') return 'This hub needs newer Pybricks firmware. Ask a grown-up.';
    if (m === 'TOO_BIG') return 'The program is too big for the hub.';
    if (m === 'NOT_CONNECTED') return 'The hub is not connected.';
    if (m === 'NOT_READY') return 'The robot did not get ready. Try again.';
    return 'Something went wrong talking to the hub. Try again.';
  }
  function fail(err) {
    console.error(err);
    const text = explain(err);
    if (text) { sounds.error(); say(text); }
    showConnected();
  }

  async function connect() {
    say('Pick your hub from the list, then press Pair.');
    await Hub.connect();
    showConnected();
    sounds.snap();
    say(`Connected to ${Hub.name}.`);
  }

  async function compile(code) {
    $('code').textContent = code;
    const result = await MpyCross.compile('__main__.py', code, undefined, 'vendor/mpy-cross-v6.wasm');
    if (result.status !== 0 || !result.mpy) {
      $('log').textContent += result.err.join('\n') + '\n';
      throw new Error('COMPILE');
    }
    return BB.packProgram(result.mpy);
  }

  function resetRun() {
    hadError = false;
    outBuffer = '';
    $('log').textContent = '';
    driveActive = false;
    drivePending = false;
  }

  Hub.onDisconnect = () => {
    markRunning(null);
    driveActive = false;
    drivePending = false;
    hubProgram = null;
    showConnected();
    sounds.loose();
    say('Hub disconnected.');
  };

  Hub.onRunning = (running) => {
    $('btn-run').classList.toggle('on', running && hubProgram !== 'drive');
    if (running) return;
    markRunning(null);
    const was = hubProgram;
    driveActive = false;
    drivePending = false;
    if (busy) return; // we stopped it ourselves to start something new
    hubProgram = null;
    if (hadError) return;
    if (was === 'drive') say('Drive mode stopped.', { interrupt: false });
    else { sounds.done(); say('Finished.', { interrupt: false }); }
  };

  Hub.onStdout = (text) => {
    outBuffer += text;
    let nl;
    while ((nl = outBuffer.indexOf('\n')) >= 0) {
      const lineText = outBuffer.slice(0, nl).replace(/\r$/, '');
      outBuffer = outBuffer.slice(nl + 1);
      const m = /^@(\d+|done|ready|ok (\w))$/.exec(lineText);
      if (m && m[1] === 'done') {
        markRunning(null);
      } else if (m && m[1] === 'ready') {
        driveActive = true;
        if (driveWait) driveWait.resolve();
      } else if (m && m[2]) {
        drivePending = false;
        clearTimeout(driveTimer);
        say(BB.DRIVE_COMMANDS[m[2]] || 'Done.');
      } else if (m) {
        const block = ws.getBlockById(steps[Number(m[1]) - 1]);
        if (block) { markRunning(block.id); say(BB.describe(block)); }
      } else if (lineText) {
        $('log').textContent += lineText + '\n';
        const noMotor = /ENODEV/.test(lineText);
        if (/Error|Traceback/.test(lineText) && (!hadError || noMotor)) {
          // A traceback prints "Traceback" first and the reason last, so the
          // more helpful motor message replaces the general one when it arrives.
          if (!hadError) sounds.error();
          hadError = true;
          say(noMotor ? 'The robot could not find a motor. Check the cables.'
            : 'The robot had a problem and stopped.');
          if (driveWait) driveWait.reject(new Error('SAID'));
        }
      }
    }
  };

  async function run() {
    if (busy) return;
    const program = BB.generate(ws, cfg);
    $('code').textContent = program.code;
    if (!program.steps.length) { sounds.loose(); say('Your program is empty. Add a block first.'); return; }
    busy = true;
    try {
      if (!Hub.connected) await connect(); // must come first: needs the click
      say('Sending your program.', { interrupt: false });
      const packed = await compile(program.code);
      steps = program.steps;
      resetRun();
      hubProgram = 'program';
      await Hub.run(packed);
      sounds.go();
      say('Running.');
    } catch (err) {
      fail(err);
    } finally {
      busy = false;
    }
  }

  // ---------- drive view ----------
  async function ensureDrive() {
    if (!Hub.connected) await connect();
    if (driveActive) return;
    say('Getting the robot ready.', { interrupt: false });
    const packed = await compile(BB.driveProgram(cfg));
    steps = [];
    resetRun();
    const ready = new Promise((resolve, reject) => {
      driveWait = { resolve, reject };
      setTimeout(() => reject(new Error('NOT_READY')), 8000);
    });
    ready.catch(() => {}); // handled by the await below
    try {
      hubProgram = 'drive';
      await Hub.run(packed);
      await ready;
    } finally {
      driveWait = null;
    }
  }

  async function drive(cmd) {
    if (busy) return;
    if (drivePending) { say('Wait. The robot is still moving.'); return; }
    busy = true;
    try {
      await ensureDrive();
      drivePending = true;
      clearTimeout(driveTimer);
      driveTimer = setTimeout(() => { drivePending = false; }, 12000);
      await Hub.writeStdin(cmd);
      sounds.pick();
    } catch (err) {
      drivePending = false;
      fail(err);
    } finally {
      busy = false;
    }
  }
  $('dv-pad').addEventListener('click', (ev) => {
    const b = ev.target.closest('button[data-cmd]');
    if (b) drive(b.dataset.cmd);
  });

  // ---------- main buttons ----------
  $('btn-run').addEventListener('click', run);
  $('btn-stop').addEventListener('click', async () => {
    if (!Hub.connected) { say('The hub is not connected.'); return; }
    hadError = true; // so "Finished" is not announced after a manual stop
    try { await Hub.stop(); sounds.remove(); say('Stopped.'); }
    catch (err) { fail(err); }
  });
  btnConnect.addEventListener('click', async () => {
    if (Hub.connected) { Hub.disconnect(); return; }
    try { await connect(); } catch (err) { fail(err); }
  });
  $('btn-read').addEventListener('click', () => say(BB.readProgram(ws).join(' ')));

  // ---------- size, voice, help, settings ----------
  function setScale(s) {
    cfg.scale = Math.max(1, Math.min(3.2, Math.round(s * 10) / 10));
    document.documentElement.style.setProperty('--zoom', cfg.scale / 1.7);
    ws.setScale(cfg.scale);
    Blockly.svgResize(ws);
    saveCfg();
  }
  $('btn-bigger').addEventListener('click', () => { setScale(cfg.scale + 0.3); say('Bigger.'); });
  $('btn-smaller').addEventListener('click', () => { setScale(cfg.scale - 0.3); say('Smaller.'); });
  document.documentElement.style.setProperty('--zoom', cfg.scale / 1.7);

  const btnVoice = $('btn-voice');
  function showVoice() { btnVoice.textContent = cfg.voice ? 'VOICE ON' : 'VOICE OFF'; }
  btnVoice.addEventListener('click', () => {
    cfg.voice = !cfg.voice;
    voice.stop(); // also clears a stuck engine when turning the voice back on
    saveCfg();
    showVoice();
    say(cfg.voice ? 'Voice on.' : 'Voice off.');
  });
  showVoice();

  $('btn-help').addEventListener('click', () => $('help').showModal());
  $('btn-help-close').addEventListener('click', () => $('help').close());

  const dialog = $('settings');
  ['cfg-left', 'cfg-right'].forEach((id) => {
    $(id).innerHTML = 'ABCDEF'.split('').map((p) => `<option>${p}</option>`).join('');
  });
  const fields = { 'cfg-left': 'leftPort', 'cfg-right': 'rightPort', 'cfg-wheel': 'wheel', 'cfg-axle': 'axle', 'cfg-rate': 'rate', 'cfg-cursor': 'cursor' };
  const showCursor = () => { document.documentElement.dataset.cursor = cfg.cursor; };
  showCursor();
  $('btn-settings').addEventListener('click', () => {
    Object.keys(fields).forEach((id) => { $(id).value = cfg[fields[id]]; });
    $('cfg-flip').checked = !!cfg.flip;
    $('code').textContent = BB.generate(ws, cfg).code;
    dialog.showModal();
  });
  dialog.addEventListener('change', () => {
    Object.keys(fields).forEach((id) => { if ($(id).value !== '') cfg[fields[id]] = $(id).value; });
    cfg.flip = $('cfg-flip').checked;
    saveCfg();
    showCursor();
    driveActive = false; // new motor settings need a fresh drive program
    $('code').textContent = BB.generate(ws, cfg).code;
  });
  const showVoiceInfo = () => { $('voice-info').textContent = voice.info(); };
  $('btn-settings').addEventListener('click', showVoiceInfo);
  $('btn-voice-test').addEventListener('click', () => {
    voice.stop();
    voice.speak('This is the Big Blocks voice test.', true);
    setTimeout(showVoiceInfo, 600);
    setTimeout(showVoiceInfo, 5500);
  });
  $('btn-close').addEventListener('click', () => dialog.close());
  $('btn-clear').addEventListener('click', () => {
    edit(() => { ws.clear(); ensureStart(); });
    cursorKey = null;
    cursorIndex = -1;
    if (view === 'list') renderList();
    dialog.close();
    say('Program cleared.');
  });

  if (!Hub.supported) {
    $('warn').hidden = false;
    $('warn').textContent = 'This browser cannot talk to the hub. Open this page in Chrome or Edge on a computer.';
  }
  window.addEventListener('resize', () => Blockly.svgResize(ws));
  setView(view, false);
})();
