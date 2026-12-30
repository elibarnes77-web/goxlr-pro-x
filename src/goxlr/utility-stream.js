'use strict';

const WebSocket = require('ws');
const { applyPatch } = require('./json-patch');

/**
 * GoXLR Utility websocket. GetStatus once, then apply {"data":{"Patch":[...]}}
 * messages. Those patches are how a physical fader or mute reaches the UI
 * without waiting for the 2 second HTTP poll.
 */
class UtilityStream {
  constructor(options = {}) {
    this.host = options.host || '127.0.0.1';
    this.port = options.port || 14564;
    this.onStatus = options.onStatus || (() => {});
    this.onClose = options.onClose || (() => {});
    this.ws = null;
    this.status = null;
    this.nextId = 1;
    this.pending = new Map();
    this.closed = false;
  }

  get url() {
    return `ws://${this.host}:${this.port}/api/websocket`;
  }

  connect() {
    this.closed = false;
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(this.url);
      this.ws = ws;
      const timer = setTimeout(() => {
        ws.terminate();
        reject(new Error('Utility websocket timed out'));
      }, 2000);
      ws.on('open', () => {
        this.request('GetStatus').then((data) => {
          clearTimeout(timer);
          if (!data || !data.Status) {
            reject(new Error('Utility websocket did not return status'));
            return;
          }
          this.status = data.Status;
          resolve(this.status);
        }).catch((err) => {
          clearTimeout(timer);
          reject(err);
        });
      });
      ws.on('message', (raw) => this.onMessage(raw));
      ws.on('close', () => {
        if (!this.closed) this.onClose();
      });
      ws.on('error', (err) => {
        clearTimeout(timer);
        if (!this.status) reject(err);
      });
    });
  }

  onMessage(raw) {
    let msg;
    try {
      msg = JSON.parse(String(raw));
    } catch (err) {
      return;
    }
    if (msg && msg.id != null && this.pending.has(msg.id)) {
      const pending = this.pending.get(msg.id);
      this.pending.delete(msg.id);
      pending.resolve(msg.data);
      return;
    }
    const patch = msg && msg.data && msg.data.Patch;
    if (Array.isArray(patch) && this.status) {
      applyPatch(this.status, patch);
      this.onStatus(this.status, patch);
    }
  }

  request(data) {
    const id = this.nextId;
    this.nextId += 1;
    return new Promise((resolve, reject) => {
      if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
        reject(new Error('Utility websocket is not open'));
        return;
      }
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error('Utility websocket request timed out'));
      }, 2000);
      this.pending.set(id, {
        resolve: (value) => {
          clearTimeout(timer);
          resolve(value);
        },
      });
      this.ws.send(JSON.stringify({ id, data }));
    });
  }

  close() {
    this.closed = true;
    if (this.ws) this.ws.close();
    this.ws = null;
  }
}

module.exports = { UtilityStream };
