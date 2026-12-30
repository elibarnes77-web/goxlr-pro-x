'use strict';

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { OfficialAppLink } = require('../src/goxlr/official-app');
const { applyPatch } = require('../src/goxlr/json-patch');
const { createMeterSmoother } = require('../src/audio/meter-smooth');
const { OFFICIAL_CANNOT } = require('../src/goxlr/official-limits');
const WebSocket = require('ws');

describe('official app link', () => {
  let link;
  before(async () => {
    link = new OfficialAppLink({ port: 0 });
    const started = await link.start();
    assert.equal(started.ok, true);
  });
  after(() => link.stop());

  it('accepts the official app query and sends profile and routing actions', async () => {
    const received = [];
    const ws = new WebSocket(`ws://127.0.0.1:${link.port}/?GOXLRApp`);
    await new Promise((resolve, reject) => {
      ws.on('open', resolve);
      ws.on('error', reject);
    });
    ws.on('message', (raw) => received.push(JSON.parse(String(raw))));
    await new Promise((resolve) => setTimeout(resolve, 50));
    ws.send(JSON.stringify({
      action: 'com.tchelicon.goxlr.profilechange',
      event: 'sendToPropertyInspector',
      payload: { Profiles: ['Default', 'Night'] },
    }));
    await new Promise((resolve) => setTimeout(resolve, 50));
    assert.equal(link.connected, true);
    assert.deepEqual(link.profiles, ['Default', 'Night']);
    assert.equal(link.loadProfile('Night'), true);
    assert.equal(link.setRoute('Music', 'Headphones', true), true);
    await new Promise((resolve) => setTimeout(resolve, 50));
    const profile = received.find((msg) => msg.event === 'keyUp' && msg.payload && msg.payload.settings && msg.payload.settings.SelectedProfile === 'Night');
    const route = received.find((msg) => msg.payload && msg.payload.settings && msg.payload.settings.RoutingAction === 'Turn On');
    assert.ok(profile, 'expected a profile keyUp');
    assert.equal(route.payload.settings.RoutingInput, 'Music');
    assert.equal(route.payload.settings.RoutingOutput, 'Headphones');
    ws.close();
  });

  it('documents what the official Stream Deck API cannot do', () => {
    assert.ok(OFFICIAL_CANNOT.some((line) => /fader volumes/i.test(line)));
    assert.ok(OFFICIAL_CANNOT.some((line) => /sampler/i.test(line)));
  });
});

describe('utility patches and meter smoothing', () => {
  it('applies a root status patch', () => {
    const status = { mixers: { A: { levels: { volumes: { Mic: 10 } } } } };
    applyPatch(status, [{ op: 'replace', path: '', value: { mixers: { A: { levels: { volumes: { Mic: 40 } } } } } }]);
    assert.equal(status.mixers.A.levels.volumes.Mic, 40);
  });

  it('smooths a meter and holds the peak', () => {
    const meter = createMeterSmoother({ holdMs: 400 });
    const first = meter.step('Mic', 1, 1000);
    assert.ok(first.level > 0.4);
    const held = meter.step('Mic', 0, 1100);
    assert.ok(held.peak > 0.9);
  });
});
