// version: 2 (2026-12-16)
// Big Blocks - talks to a hub running Pybricks firmware over Web Bluetooth.
// Protocol: https://github.com/pybricks/technical-info/blob/master/pybricks-ble-profile.md
(function (root) {
  const SERVICE = 'c5f50001-8280-46da-89f4-6d8051e4aeef';
  const COMMAND_EVENT = 'c5f50002-8280-46da-89f4-6d8051e4aeef';
  const CAPABILITIES = 'c5f50003-8280-46da-89f4-6d8051e4aeef';
  const DEVICE_INFO = 0x180a;
  const SOFTWARE_REVISION = 0x2a28; // holds the Pybricks protocol version

  const CMD_STOP = 0x00, CMD_START = 0x01, CMD_WRITE_META = 0x03, CMD_WRITE_RAM = 0x04, CMD_WRITE_STDIN = 0x06;
  const EVT_STATUS = 0x00, EVT_STDOUT = 0x01;
  const STATUS_PROGRAM_RUNNING = 1 << 6;
  const FLAG_MULTI_MPY_V6 = 1 << 1;

  const u32 = (n) => {
    const b = new Uint8Array(4);
    new DataView(b.buffer).setUint32(0, n, true);
    return b;
  };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  const Hub = {
    device: null,
    char: null,
    name: '',
    running: false,
    maxWrite: 20,
    maxProgram: 0,
    protocol: null, // [major, minor] or null if unknown
    onRunning: () => {},
    onStdout: () => {},
    onDisconnect: () => {},
    _queue: Promise.resolve(),
    _decoder: new TextDecoder(),

    get supported() { return !!(root.navigator && navigator.bluetooth); },
    get connected() { return !!(this.device && this.device.gatt.connected && this.char); },

    // Must be called from a click or key press (browser rule).
    async connect() {
      const device = await navigator.bluetooth.requestDevice({
        filters: [{ services: [SERVICE] }],
        optionalServices: [SERVICE, DEVICE_INFO],
      });
      device.addEventListener('gattserverdisconnected', () => {
        this.char = null;
        this.running = false;
        this.onDisconnect();
      });
      const server = await device.gatt.connect();
      const service = await server.getPrimaryService(SERVICE);
      const char = await service.getCharacteristic(COMMAND_EVENT);
      char.addEventListener('characteristicvaluechanged', (e) => this._event(e.target.value));
      await char.startNotifications();

      let caps;
      try {
        caps = await (await service.getCharacteristic(CAPABILITIES)).readValue();
      } catch (err) {
        device.gatt.disconnect();
        throw new Error('OLD_FIRMWARE');
      }
      this.maxWrite = caps.getUint16(0, true);
      this.maxProgram = caps.getUint32(6, true);
      if (!(caps.getUint32(2, true) & FLAG_MULTI_MPY_V6)) {
        device.gatt.disconnect();
        throw new Error('OLD_FIRMWARE');
      }

      this.protocol = null;
      try {
        const info = await server.getPrimaryService(DEVICE_INFO);
        const rev = await (await info.getCharacteristic(SOFTWARE_REVISION)).readValue();
        const m = /^(\d+)\.(\d+)/.exec(new TextDecoder().decode(rev));
        if (m) this.protocol = [Number(m[1]), Number(m[2])];
      } catch (err) { /* version unknown: start() tries both forms */ }

      this.device = device;
      this.char = char;
      this.name = device.name || 'hub';
    },

    disconnect() {
      if (this.device && this.device.gatt.connected) this.device.gatt.disconnect();
    },

    // One Bluetooth write at a time.
    _send(bytes) {
      const job = this._queue.then(() => {
        if (!this.char) throw new Error('NOT_CONNECTED');
        return this.char.writeValueWithResponse(bytes);
      });
      this._queue = job.catch(() => {});
      return job;
    },

    _event(view) {
      const kind = view.getUint8(0);
      if (kind === EVT_STATUS && view.byteLength >= 5) {
        const running = !!(view.getUint32(1, true) & STATUS_PROGRAM_RUNNING);
        if (running !== this.running) {
          this.running = running;
          this.onRunning(running);
        }
      } else if (kind === EVT_STDOUT) {
        const bytes = new Uint8Array(view.buffer, view.byteOffset + 1, view.byteLength - 1);
        this.onStdout(this._decoder.decode(bytes, { stream: true }));
      }
    },

    async stop() {
      await this._send(Uint8Array.of(CMD_STOP));
    },

    // Send text to the running program's input (used by the drive view).
    async writeStdin(text) {
      const data = new TextEncoder().encode(text);
      const chunk = this.maxWrite - 1;
      for (let off = 0; off < data.length; off += chunk) {
        const part = data.subarray(off, off + chunk);
        const msg = new Uint8Array(1 + part.length);
        msg[0] = CMD_WRITE_STDIN;
        msg.set(part, 1);
        await this._send(msg);
      }
    },

    async _start() {
      const withSlot = Uint8Array.of(CMD_START, 0);
      const legacy = Uint8Array.of(CMD_START);
      const p = this.protocol;
      if (p && (p[0] > 1 || p[1] >= 4)) return this._send(withSlot);
      if (p) return this._send(legacy);
      try { await this._send(withSlot); } catch (err) { await this._send(legacy); }
    },

    // Download a packed program and start it. progress(0..1) is optional.
    async run(program, progress) {
      if (program.length > this.maxProgram) throw new Error('TOO_BIG');
      if (this.running) {
        await this.stop();
        for (let i = 0; i < 20 && this.running; i++) await sleep(100);
      }
      const chunk = this.maxWrite - 5;
      await this._send(Uint8Array.of(CMD_WRITE_META, 0, 0, 0, 0)); // mark old program invalid
      for (let off = 0; off < program.length; off += chunk) {
        const part = program.subarray(off, off + chunk);
        const msg = new Uint8Array(5 + part.length);
        msg[0] = CMD_WRITE_RAM;
        msg.set(u32(off), 1);
        msg.set(part, 5);
        await this._send(msg);
        if (progress) progress(Math.min(1, (off + chunk) / program.length));
      }
      const meta = new Uint8Array(5);
      meta[0] = CMD_WRITE_META;
      meta.set(u32(program.length), 1);
      await this._send(meta);
      await this._start();
    },
  };

  root.Hub = Hub;
})(window);
