// version: 2 (2026-12-16)
// Big Blocks - block definitions, spoken descriptions and Python generation.
// Shared by the page (global Blockly) and the Node test (require('blockly')).
(function (root) {
  const Blockly = root.Blockly || require('blockly');

  // The blocks kids can use, in palette order. Number keys 1-7 add them.
  const PALETTE = [
    { type: 'bb_forward', name: 'Drive forward' },
    { type: 'bb_backward', name: 'Drive backward' },
    { type: 'bb_left', name: 'Turn left' },
    { type: 'bb_right', name: 'Turn right' },
    { type: 'bb_wait', name: 'Wait' },
    { type: 'bb_beep', name: 'Beep' },
    { type: 'bb_repeat', name: 'Repeat' },
  ];

  const num = (value, min, max, precision) => ({
    type: 'field_number', name: 'N', value, min, max, precision,
  });

  Blockly.defineBlocksWithJsonArray([
    { type: 'bb_start', message0: 'START', nextStatement: null, style: 'bb_start' },
    { type: 'bb_forward', message0: 'drive forward %1 cm', args0: [num(20, 1, 300, 1)],
      previousStatement: null, nextStatement: null, style: 'bb_move' },
    { type: 'bb_backward', message0: 'drive backward %1 cm', args0: [num(20, 1, 300, 1)],
      previousStatement: null, nextStatement: null, style: 'bb_move' },
    { type: 'bb_left', message0: 'turn left %1 degrees', args0: [num(90, 1, 360, 1)],
      previousStatement: null, nextStatement: null, style: 'bb_turn' },
    { type: 'bb_right', message0: 'turn right %1 degrees', args0: [num(90, 1, 360, 1)],
      previousStatement: null, nextStatement: null, style: 'bb_turn' },
    { type: 'bb_wait', message0: 'wait %1 seconds', args0: [num(1, 0.5, 30, 0.5)],
      previousStatement: null, nextStatement: null, style: 'bb_wait' },
    { type: 'bb_beep', message0: 'beep',
      previousStatement: null, nextStatement: null, style: 'bb_sound' },
    { type: 'bb_repeat', message0: 'repeat %1 times', args0: [num(2, 1, 20, 1)],
      message1: '%1', args1: [{ type: 'input_statement', name: 'DO' }],
      previousStatement: null, nextStatement: null, style: 'bb_repeat' },
  ]);

  // Dark fills so the bold white text has strong contrast.
  const BLOCK_STYLES = {
    bb_start: { colourPrimary: '#000000', colourTertiary: '#ffd400', hat: 'cap' },
    bb_move: { colourPrimary: '#0b4fd6', colourTertiary: '#062c7a' },
    bb_turn: { colourPrimary: '#7a1fa2', colourTertiary: '#42105a' },
    bb_wait: { colourPrimary: '#a84300', colourTertiary: '#5c2500' },
    bb_sound: { colourPrimary: '#b3134f', colourTertiary: '#640a2b' },
    bb_repeat: { colourPrimary: '#14692f', colourTertiary: '#0a3a19' },
  };

  const UNITS = {
    bb_forward: ['centimeter', 'centimeters'],
    bb_backward: ['centimeter', 'centimeters'],
    bb_left: ['degree', 'degrees'],
    bb_right: ['degree', 'degrees'],
    bb_wait: ['second', 'seconds'],
    bb_repeat: ['time', 'times'],
  };

  function nameOf(type) {
    if (type === 'bb_start') return 'Start';
    const p = PALETTE.find((x) => x.type === type);
    return p ? p.name : 'Block';
  }

  function valueText(type, value) {
    const u = UNITS[type];
    if (!u) return '';
    return `${value} ${Number(value) === 1 ? u[0] : u[1]}`;
  }

  // What we say for a block, e.g. "Drive forward 20 centimeters".
  function describe(block) {
    const n = block.getField('N') ? block.getFieldValue('N') : null;
    const name = nameOf(block.type);
    return n === null ? name : `${name} ${valueText(block.type, n)}`;
  }

  function startBlock(ws) {
    return ws.getBlocksByType('bb_start', false)[0] || null;
  }

  // Walk the program in running order. visit(block, depth, stepNumber)
  function walk(ws, visit, leave) {
    let step = 0;
    const chain = (block, depth) => {
      for (let b = block; b; b = b.getNextBlock()) {
        step += 1;
        visit(b, depth, step);
        if (b.type === 'bb_repeat') {
          chain(b.getInputTargetBlock('DO'), depth + 1);
          if (leave) leave(b, depth);
        }
      }
    };
    const start = startBlock(ws);
    if (start) chain(start.getNextBlock(), 0);
    return step;
  }

  // Step number of a block (1-based), or 0 if it is not joined to the program.
  function stepOf(ws, block) {
    let found = 0;
    walk(ws, (b, d, step) => { if (b.id === block.id) found = step; });
    return found;
  }

  function lastInProgram(ws) {
    let b = startBlock(ws);
    while (b && b.getNextBlock()) b = b.getNextBlock();
    return b;
  }

  // Sentences for the "Read my program" button.
  function readProgram(ws) {
    const out = [];
    const total = walk(
      ws,
      (b, d, step) => out.push(`Step ${step}. ${describe(b)}.`),
      () => out.push('End of repeat.')
    );
    if (!total) return ['Your program is empty. Add a block to begin.'];
    out.push('End of program.');
    return out;
  }

  const DEFAULT_CONFIG = {
    leftPort: 'A', rightPort: 'B', wheel: 56, axle: 112, flip: false,
  };

  // Returns { code, steps } where steps[n-1] is the block id for step n.
  // The program prints "@n" before each step so the page can follow along.
  function generate(ws, config) {
    const cfg = Object.assign({}, DEFAULT_CONFIG, config || {});
    const steps = [];
    const body = [];
    let drives = false;
    const line = (depth, text) => body.push('    '.repeat(depth) + text);

    walk(ws, (b, depth, step) => {
      steps.push(b.id);
      line(depth, `print("@${step}")`);
      const n = b.getField('N') ? Number(b.getFieldValue('N')) : 0;
      switch (b.type) {
        case 'bb_forward': drives = true; line(depth, `robot.straight(${n * 10})`); break;
        case 'bb_backward': drives = true; line(depth, `robot.straight(${-n * 10})`); break;
        case 'bb_left': drives = true; line(depth, `robot.turn(${-n})`); break;
        case 'bb_right': drives = true; line(depth, `robot.turn(${n})`); break;
        case 'bb_wait': line(depth, `wait(${Math.round(n * 1000)})`); break;
        case 'bb_beep': line(depth, 'hub.speaker.beep(600, 300)'); line(depth, 'wait(100)'); break;
        case 'bb_repeat':
          line(depth, `for _ in range(${n}):`);
          if (!b.getInputTargetBlock('DO')) line(depth + 1, 'pass');
          break;
      }
    });

    const head = [
      'from pybricks.hubs import PrimeHub',
      'from pybricks.pupdevices import Motor',
      'from pybricks.parameters import Port, Direction',
      'from pybricks.robotics import DriveBase',
      'from pybricks.tools import wait',
      '',
      'hub = PrimeHub()',
    ];
    if (drives) {
      // Motors are only set up when a drive block is used, so a beep-only
      // program still runs with nothing plugged in.
      const l = cfg.flip ? '' : ', Direction.COUNTERCLOCKWISE';
      const r = cfg.flip ? ', Direction.COUNTERCLOCKWISE' : '';
      head.push(
        `left = Motor(Port.${cfg.leftPort}${l})`,
        `right = Motor(Port.${cfg.rightPort}${r})`,
        `robot = DriveBase(left, right, wheel_diameter=${Number(cfg.wheel)}, axle_track=${Number(cfg.axle)})`
      );
    }
    const code = head.concat([''], body, ['print("@done")', '']).join('\n');
    return { code, steps };
  }

  // Pybricks "multi-mpy" download format: size, module name, compiled bytes.
  function packProgram(mpy) {
    const name = new TextEncoder().encode('__main__\0');
    const out = new Uint8Array(4 + name.length + mpy.length);
    new DataView(out.buffer).setUint32(0, mpy.length, true);
    out.set(name, 4);
    out.set(mpy, 4 + name.length);
    return out;
  }

  // ---------- list view: the program as rows, edited without dragging ----------
  // Rows are: Start, then every block in reading order, plus an "End of repeat"
  // row after each repeat's contents. A new block always goes after a row, so
  // the Repeat row means "inside, at the top" and End of repeat means "after".
  function rows(ws) {
    const start = startBlock(ws);
    if (!start) return [];
    const out = [{ kind: 'start', block: start, depth: 0, step: 0, key: 'start:' + start.id }];
    walk(
      ws,
      (b, depth, step) => out.push({ kind: 'block', block: b, depth, step, key: 'block:' + b.id }),
      (b, depth) => out.push({ kind: 'end', block: b, depth, step: 0, key: 'end:' + b.id })
    );
    return out;
  }

  function rowLabel(row, total) {
    if (row.kind === 'start') return 'Start. Your program begins here.';
    if (row.kind === 'end') return 'End of repeat.';
    const inside = row.depth > 0 ? ' Inside repeat.' : '';
    return `Step ${row.step} of ${total}. ${describe(row.block)}.${inside}`;
  }

  function rowConnection(row) {
    if (row.kind === 'block' && row.block.type === 'bb_repeat') return row.block.getInput('DO').connection;
    return row.block.nextConnection;
  }

  function insertAfter(row, block) {
    const conn = rowConnection(row);
    const next = conn.targetBlock();
    if (next) next.previousConnection.disconnect();
    conn.connect(block.previousConnection);
    if (next) block.nextConnection.connect(next.previousConnection);
  }

  // Move a block one row earlier (dir -1) or later (dir +1). Moving past a
  // Repeat row or an End of repeat row carries it into or out of the repeat.
  function moveBlock(ws, block, dir) {
    const list = rows(ws);
    const i = list.findIndex((r) => r.kind === 'block' && r.block.id === block.id);
    if (i < 0) return false;
    let j = i;
    if (block.type === 'bb_repeat') j = list.findIndex((r) => r.kind === 'end' && r.block.id === block.id);
    const target = dir < 0 ? list[i - 2] : list[j + 1];
    if (!target) return false;
    block.unplug(true);
    insertAfter(target, block);
    return true;
  }

  const VALUE_STEP = { bb_forward: 5, bb_backward: 5, bb_left: 15, bb_right: 15, bb_wait: 0.5, bb_repeat: 1 };

  // Raise or lower a block's number to the next round value. Returns the new
  // value, or null if the block has no number or is already at its limit.
  function changeValue(block, dir) {
    const field = block.getField('N');
    const step = VALUE_STEP[block.type];
    if (!field || !step) return null;
    const v = Number(field.getValue());
    let next = dir > 0 ? Math.floor(v / step) * step + step : Math.ceil(v / step) * step - step;
    next = Math.max(field.getMin(), Math.min(field.getMax(), next));
    if (next === v) return null;
    field.setValue(next);
    return Number(field.getValue());
  }

  // ---------- drive view: a small program that obeys one-letter commands ----------
  const DRIVE_COMMANDS = {
    f: 'Moved forward.', b: 'Moved backward.', l: 'Turned left.', r: 'Turned right.', p: 'Beep.',
  };

  function driveProgram(config) {
    const cfg = Object.assign({}, DEFAULT_CONFIG, config || {});
    const l = cfg.flip ? '' : ', Direction.COUNTERCLOCKWISE';
    const r = cfg.flip ? ', Direction.COUNTERCLOCKWISE' : '';
    return [
      'from pybricks.hubs import PrimeHub',
      'from pybricks.pupdevices import Motor',
      'from pybricks.parameters import Port, Direction',
      'from pybricks.robotics import DriveBase',
      'from pybricks.tools import wait',
      'from usys import stdin',
      'from uselect import poll',
      '',
      'hub = PrimeHub()',
      `left = Motor(Port.${cfg.leftPort}${l})`,
      `right = Motor(Port.${cfg.rightPort}${r})`,
      `robot = DriveBase(left, right, wheel_diameter=${Number(cfg.wheel)}, axle_track=${Number(cfg.axle)})`,
      'keys = poll()',
      'keys.register(stdin)',
      'print("@ready")',
      'while True:',
      '    while not keys.poll(0):',
      '        wait(10)',
      '    c = stdin.buffer.read(1)',
      '    if c == b"f":',
      '        robot.straight(100)',
      '    elif c == b"b":',
      '        robot.straight(-100)',
      '    elif c == b"l":',
      '        robot.turn(-90)',
      '    elif c == b"r":',
      '        robot.turn(90)',
      '    elif c == b"p":',
      '        hub.speaker.beep(600, 200)',
      '    else:',
      '        continue',
      '    print("@ok " + str(c, "utf-8"))',
      '',
    ].join('\n');
  }

  const BB = {
    PALETTE, BLOCK_STYLES, DEFAULT_CONFIG, DRIVE_COMMANDS,
    nameOf, valueText, describe, startBlock, stepOf, lastInProgram,
    readProgram, generate, packProgram,
    rows, rowLabel, insertAfter, moveBlock, changeValue, driveProgram,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = BB;
  else root.BB = BB;
})(typeof window !== 'undefined' ? window : globalThis);
