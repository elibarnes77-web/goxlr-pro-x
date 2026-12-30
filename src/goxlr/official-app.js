'use strict';

const http = require('http');
const { WebSocketServer } = require('ws');
const {
  OFFICIAL_PORT,
  PROFILE_ACTION,
  ROUTING_ACTION,
  LEGACY_PROFILE_ACTION,
  INPUT_TO_OFFICIAL,
  OUTPUT_TO_OFFICIAL,
  INPUT_FROM_OFFICIAL,
  OUTPUT_FROM_OFFICIAL,
} = require('./official-limits');

function parseMessage(raw) {
  const text = Buffer.isBuffer(raw) ? raw.toString('utf8') : String(raw);
  return JSON.parse(text);
}

/**
 * Server side of the official GoXLR app's Stream Deck link.
 * The official app connects to ws://127.0.0.1:6805/?GOXLRApp.
 */
class OfficialAppLink {
  constructor(options = {}) {
    this.port = options.port == null ? OFFICIAL_PORT : options.port;
    this.host = options.host || '127.0.0.1';
    this.log = options.log || (() => {});
    this.onChange = options.onChange || (() => {});
    this.server = null;
    this.wss = null;
    this.socket = null;
    this.connected = false;
    this.profiles = [];
    this.activeProfile = null;
    this.routes = {};
    this.listenError = null;
  }

  start() {
    if (this.server) return Promise.resolve({ ok: true, port: this.port });
    this.server = http.createServer((_req, res) => {
      res.writeHead(404);
      res.end();
    });
    this.wss = new WebSocketServer({ noServer: true });
    this.server.on('upgrade', (req, socket, head) => {
      const url = new URL(req.url, 'http://127.0.0.1');
      const official = url.searchParams.has('GOXLRApp') || url.search.includes('GOXLRApp');
      if (!official) {
        socket.destroy();
        return;
      }
      this.wss.handleUpgrade(req, socket, head, (ws) => this.accept(ws));
    });
    return new Promise((resolve) => {
      this.server.once('error', (err) => {
        this.listenError = err.message;
        this.log(`official app port ${this.port} unavailable: ${err.message}`);
        resolve({ ok: false, error: err.message });
      });
      this.server.listen(this.port, this.host, () => {
        const address = this.server.address();
        this.port = address.port;
        this.listenError = null;
        this.log(`official app link listening on ${this.port}`);
        resolve({ ok: true, port: this.port });
      });
    });
  }

  accept(ws) {
    if (this.socket && this.socket !== ws) {
      try { this.socket.close(); } catch (err) { /* previous app socket */ }
    }
    this.socket = ws;
    this.connected = true;
    this.log('official app connected');
    this.onChange(this.snapshot());
    ws.on('message', (raw) => this.onMessage(raw));
    ws.on('close', () => {
      if (this.socket === ws) {
        this.socket = null;
        this.connected = false;
        this.log('official app disconnected');
        this.onChange(this.snapshot());
      }
    });
    this.requestProfiles();
    this.announceContexts();
  }

  send(payload) {
    if (!this.socket || this.socket.readyState !== 1) return false;
    this.socket.send(JSON.stringify(payload));
    return true;
  }

  requestProfiles() {
    this.send({
      action: PROFILE_ACTION,
      context: 'prox-profile-inspector',
      event: 'propertyInspectorDidAppear',
    });
  }

  announceContexts() {
    this.send({
      action: PROFILE_ACTION,
      context: 'prox-profile',
      event: 'willAppear',
      device: 'prox',
      payload: { settings: {}, controller: 'Keypad' },
    });
    this.send({
      action: ROUTING_ACTION,
      context: 'prox-routing',
      event: 'willAppear',
      device: 'prox',
      payload: { settings: {}, controller: 'Keypad' },
    });
  }

  onMessage(raw) {
    let msg;
    try {
      msg = parseMessage(raw);
    } catch (err) {
      this.log(`official app message was not JSON: ${err.message}`);
      return;
    }
    const action = msg.action || '';
    const event = msg.event || '';
    const payload = msg.payload || {};
    if (action === PROFILE_ACTION || action === LEGACY_PROFILE_ACTION) {
      const profiles = payload.Profiles || payload.profiles || (payload.settings && payload.settings.Profiles);
      if (Array.isArray(profiles)) {
        this.profiles = profiles.map(String);
        this.log(`official app profiles ${this.profiles.join(', ')}`);
      }
      if (event === 'setState' && payload.state != null && this.profiles[payload.state]) {
        this.activeProfile = this.profiles[payload.state];
      }
      const selected = payload.settings && (payload.settings.SelectedProfile || payload.settings.selectedProfile);
      if (selected) this.activeProfile = String(selected);
    }
    if (action === ROUTING_ACTION && event === 'setState') {
      const settings = payload.settings || {};
      const input = INPUT_FROM_OFFICIAL[settings.RoutingInput] || settings.RoutingInput;
      const output = OUTPUT_FROM_OFFICIAL[settings.RoutingOutput] || settings.RoutingOutput;
      if (input && output) {
        if (!this.routes[input]) this.routes[input] = {};
        this.routes[input][output] = Number(payload.state) === 0 || payload.state === '0';
      }
    }
    this.onChange(this.snapshot());
  }

  loadProfile(name) {
    const ok = this.send({
      action: PROFILE_ACTION,
      context: 'prox-profile',
      event: 'keyUp',
      payload: { settings: { SelectedProfile: String(name) } },
    });
    if (ok) {
      this.activeProfile = String(name);
      this.log(`official app load profile ${name}`);
    }
    return ok;
  }

  setRoute(input, output, mode) {
    const routingInput = INPUT_TO_OFFICIAL[input];
    const routingOutput = OUTPUT_TO_OFFICIAL[output];
    if (!routingInput || !routingOutput) return false;
    const action = mode === true ? 'Turn On' : mode === false ? 'Turn Off' : 'Toggle';
    const ok = this.send({
      action: ROUTING_ACTION,
      context: 'prox-routing',
      event: 'keyUp',
      payload: {
        settings: {
          RoutingAction: action,
          RoutingInput: routingInput,
          RoutingOutput: routingOutput,
        },
      },
    });
    if (ok) this.log(`official app routing ${routingInput} ${routingOutput} ${action}`);
    return ok;
  }

  snapshot() {
    return {
      connected: this.connected,
      profiles: this.profiles.slice(),
      activeProfile: this.activeProfile,
      routes: JSON.parse(JSON.stringify(this.routes)),
      port: this.port,
      listenError: this.listenError,
    };
  }

  stop() {
    if (this.socket) this.socket.close();
    if (this.wss) this.wss.close();
    if (this.server) this.server.close();
    this.socket = null;
    this.server = null;
    this.wss = null;
    this.connected = false;
  }
}

module.exports = { OfficialAppLink, parseMessage };
