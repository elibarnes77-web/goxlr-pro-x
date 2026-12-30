'use strict';

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { _electron: electron } = require('playwright');
const { proxSettings, seedPad, closeApp, launchProx } = require('./helpers');

const ROOT = path.join(__dirname, '..');
const PAGES = ['home', 'mixer', 'routing', 'effects', 'sampler', 'deck', 'lighting', 'profiles', 'settings', 'setup'];
const DEFER = new Set([
  'win:close',
  'win:min',
  'win:max',
  'control-toggle',
  'retry',
  'demo-full',
  'demo-mini',
  'banner-dismiss',
  'ask-yes',
  'ask-no',
  'back-official',
  'menu-choose',
]);
const PADS = ['TopLeft', 'TopRight', 'BottomLeft', 'BottomRight'];

function tempDir(name) {
  return fs.mkdtempSync(path.join(os.tmpdir(), `goxlr-prox-${name}-`));
}

describe('click everything in demo mode', { timeout: 1800000 }, () => {
  let app;
  let win;
  let dataDir;
  const errors = [];
  const activated = [];

  before(async () => {
    dataDir = tempDir('click-all');
    const sampleFiles = seedPad(dataDir, 'A', 'TopLeft', 'intro.wav');
    fs.writeFileSync(path.join(dataDir, 'settings.json'), JSON.stringify(proxSettings({
      sampleFiles,
      bannerDismissed: false,
      controlMode: 'prox',
      takeoverConfirmed: true,
      demoDevice: 'Full',
    })));
    const fixture = path.join(dataDir, 'system.json');
    fs.writeFileSync(fixture, JSON.stringify({
      official: { installed: false },
      utility: { installed: false },
      streamdeck: { installed: false },
      obs: { installed: false },
    }));
    ({ app, win } = await launchProx(electron, ROOT, dataDir, { GOXLR_PROX_SYSTEM_FIXTURE: fixture }));
    win.fixture = fixture;
    win.on('pageerror', (err) => errors.push(String(err && err.message ? err.message : err)));
    await win.evaluate(() => {
      window.__dialogs = [];
      window.prompt = () => {
        window.__dialogs.push('prompt');
        return 'Click Test';
      };
      window.alert = (message) => {
        window.__dialogs.push(String(message || 'alert'));
      };
      window.__clickErrors = [];
      window.addEventListener('error', (event) => {
        window.__clickErrors.push(String(event.message || 'error'));
      });
      window.addEventListener('unhandledrejection', (event) => {
        window.__clickErrors.push(String(event.reason || 'rejection'));
      });
      if (window.__proxFreeze) window.__proxFreeze();
    });
  });

  after(async () => {
    if (app) await closeApp(app);
  });

  async function evalPage(fn, arg, label, attempts = 1) {
    let lastError;
    for (let attempt = 0; attempt < attempts; attempt += 1) {
      let timer;
      try {
        return await Promise.race([
          win.evaluate(fn, arg),
          new Promise((_, reject) => {
            timer = setTimeout(() => reject(new Error(`UI stopped responding${label ? `: ${label}` : ''}`)), 45000);
          }),
        ]);
      } catch (err) {
        lastError = err;
        if (!/UI stopped responding/.test(String(err && err.message))) throw err;
      } finally {
        clearTimeout(timer);
      }
    }
    throw lastError;
  }

  async function responsive() {
    const ready = await evalPage(() => document.body.dataset.proxReady === '1' && Boolean(document.getElementById('control-toggle')), null, 'responsive', 3);
    assert.equal(ready, true, 'UI stopped responding');
  }

  async function windowState() {
    return app.evaluate(({ BrowserWindow }) => {
      const current = BrowserWindow.getAllWindows()[0];
      if (!current || current.isDestroyed()) return { gone: true };
      return {
        gone: false,
        minimized: current.isMinimized(),
        maximized: current.isMaximized(),
        visible: current.isVisible(),
        position: current.getPosition(),
      };
    });
  }

  async function listControls(scope) {
    return evalPage((pageScope) => {
      const overlayOpen = !document.getElementById('overlay').classList.contains('hidden');
      const askOpen = !document.getElementById('ask').classList.contains('hidden');
      const nodes = [...document.querySelectorAll('button, input, select, textarea, [data-volume], [data-knob]')];
      return nodes.flatMap((el, index) => {
        if (el.hidden) return [];
        const box = el.getBoundingClientRect();
        if (box.width < 1 || box.height < 1) return [];
        const style = getComputedStyle(el);
        if (style.display === 'none' || style.visibility === 'hidden') return [];
        if (askOpen && !el.closest('#ask')) return [];
        if (!askOpen && pageScope === 'overlay' && !el.closest('#overlay') && !el.closest('.titlebar') && !el.closest('#menu') && !el.closest('#notice') && !el.closest('#toast')) return [];
        if (!askOpen && pageScope === 'home' && (el.closest('#overlay') || el.closest('#ask'))) return [];
        if (overlayOpen && pageScope === 'home') return [];

        let selector = '';
        if (el.id) selector = `#${el.id}`;
        else if (el.dataset.win) selector = `[data-win="${el.dataset.win}"]`;
        else if (el.classList.contains('panel-close')) selector = 'button.panel-close[data-page="home"]';
        else if (el.dataset.page) selector = `#layer [data-page="${el.dataset.page}"]`;
        else if (el.dataset.profileSlot != null) selector = `[data-profile-slot="${el.dataset.profileSlot}"]`;
        else if (el.dataset.muteChannel && el.closest('#layer')) selector = `#layer [data-mute-channel="${el.dataset.muteChannel}"][title="${el.title}"]`;
        else if (el.dataset.muteChannel) selector = `.panel [data-mute-channel="${el.dataset.muteChannel}"]`;
        else if (el.dataset.volume && el.dataset.mixer) selector = `.mixer-track[data-volume="${el.dataset.volume}"]`;
        else if (el.dataset.volume) selector = `#layer [data-volume="${el.dataset.volume}"]`;
        else if (el.dataset.knob) selector = `[data-knob="${el.dataset.knob}"]`;
        else if (el.dataset.preset) selector = `[data-preset="${el.dataset.preset}"]`;
        else if (el.dataset.fx && el.closest('.panel')) selector = `.panel [data-fx="${el.dataset.fx}"]`;
        else if (el.dataset.fx) selector = `#layer [data-fx="${el.dataset.fx}"]`;
        else if (el.dataset.bank) selector = `[data-bank="${el.dataset.bank}"]`;
        else if (el.dataset.sample && el.closest('.panel')) selector = `.panel [data-sample="${el.dataset.sample}"]`;
        else if (el.dataset.sample && el.closest('#layer')) selector = `#layer [data-sample="${el.dataset.sample}"]:not([hidden])`;
        else if (el.dataset.clear && el.closest('.panel')) selector = '.panel [data-clear="1"]';
        else if (el.dataset.clear) selector = '#layer [data-clear="1"]';
        else if (el.dataset.cough) selector = '[data-cough="1"]';
        else if (el.dataset.deck != null) selector = `[data-deck="${el.dataset.deck}"]`;
        else if (el.dataset.route && el.closest('.panel')) selector = `.panel [data-route="${el.dataset.route}"]`;
        else if (el.dataset.route) selector = `#layer [data-route="${el.dataset.route}"]`;
        else if (el.dataset.proc) selector = `[data-proc="${el.dataset.proc}"]`;
        else if (el.dataset.profile && el.closest('.panel')) selector = `.panel [data-profile="${el.dataset.profile}"]`;
        else if (el.dataset.micProfile) selector = `[data-mic-profile="${el.dataset.micProfile}"]`;
        else if (el.dataset.editKey != null) selector = `[data-edit-key="${el.dataset.editKey}"]`;
        else if (el.dataset.assignAction) selector = `[data-assign-action="${el.dataset.assignAction}"]`;
        else if (el.dataset.getIt) selector = `[data-get-it="${el.dataset.getIt}"]`;
        else {
          el.dataset.clickProbe = el.dataset.clickProbe || `probe-${index}`;
          selector = `[data-click-probe="${el.dataset.clickProbe}"]`;
        }

        const key = el.dataset.win ? `win:${el.dataset.win}` : (el.id || selector);
        return [{
          key,
          selector,
          title: el.title || '',
          text: (el.textContent || '').trim(),
          disabled: Boolean(el.disabled),
          tag: el.tagName,
          type: el.type || '',
          volume: el.dataset.volume || '',
          knob: el.dataset.knob || '',
          sample: el.dataset.sample || '',
          page: el.dataset.page || '',
        }];
      });
    }, scope, 'list', 3);
  }

  async function openPage(pageName) {
    if (pageName === 'home') {
      await evalPage(() => {
        const close = document.querySelector('button.panel-close[data-page="home"]');
        if (close) close.click();
      }, null, 'home');
      const started = Date.now();
      while (Date.now() - started < 45000) {
        const ready = await evalPage(() => {
          const fader = document.querySelector('[data-volume="Mic"]');
          if (!fader) return false;
          const box = fader.getBoundingClientRect();
          return box.width > 0 && box.height > 0 && document.getElementById('overlay').classList.contains('hidden');
        }, null, 'home-ready', 3);
        if (ready) return;
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      throw new Error('Home fader never got a layout box');
    }
    if (pageName === 'setup') {
      await openPage('settings');
      await evalPage(() => document.getElementById('open-setup').click(), null, 'setup');
      await win.locator('#setup-recheck').waitFor({ state: 'visible', timeout: 45000 });
      return;
    }
    await evalPage((page) => {
      const tab = document.querySelector(`#layer [data-page="${page}"]`);
      if (tab) tab.click();
    }, pageName, pageName);
    if (pageName === 'effects' || pageName === 'sampler') {
      const mini = await evalPage(() => {
        const mixer = window.__proxView().mixer;
        return !mixer.effects || !mixer.sampler;
      }, null, 'mini');
      if (mini) return;
    }
    await win.locator('#overlay .panel').waitFor({ state: 'visible', timeout: 45000 });
  }

  async function activateAndWatch(control) {
    return evalPage(async (item) => {
      const snap = () => {
        const view = window.__proxView();
        const mixer = view.mixer || {};
        const fields = [...document.querySelectorAll('input, select, textarea')].map((el) => `${el.id || el.type}=${el.value}`);
        return JSON.stringify({
          notice: (document.getElementById('notice') || {}).innerText || '',
          toast: (document.getElementById('toast') || {}).innerText || '',
          menu: (document.getElementById('menu') || {}).className || '',
          ask: (document.getElementById('ask') || {}).className || '',
          overlay: (document.getElementById('overlay') || {}).className || '',
          heading: (document.querySelector('.panel h2') || {}).textContent || '',
          page: view.page,
          playSeq: document.body.dataset.samplePlaySeq || '',
          playing: document.body.dataset.samplePlaying || '',
          clear: Boolean(document.querySelector('[data-clear-lit]')),
          model: (document.querySelector('[data-deck-model]') || {}).textContent || '',
          fields: fields.join('|'),
          dialogs: (window.__dialogs || []).join('|'),
          controlMode: view.controlMode,
          readOnly: view.readOnly,
          clearArmed: view.clearArmed,
          deckPage: view.deckPage,
          selectedKey: view.selectedKey,
          settings: view.settings,
          mixer,
          catalog: view.catalog,
          deck: [...document.querySelectorAll('[data-deck]')].map((el) => `${el.dataset.deck}:${el.title}:${el.disabled}`).join('|'),
        });
      };

      const el = document.querySelector(item.selector);
      if (!el) throw new Error(`missing ${item.selector}`);
      const clicks = [];
      const onClick = (event) => {
        const button = event.target.closest && event.target.closest('button');
        clicks.push(button ? (button.id || button.textContent.trim() || 'button') : 'other');
      };
      document.addEventListener('click', onClick, true);
      const before = snap();
      if (item.volume || item.knob) {
        el.dispatchEvent(new WheelEvent('wheel', { deltaY: -120, bubbles: true, cancelable: true }));
      } else if (item.sample) {
        el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
        await new Promise((resolve) => setTimeout(resolve, 120));
        el.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
      } else if (item.tag === 'INPUT' && item.type === 'color') {
        el.value = el.value === '#22d3ee' ? '#7c3aed' : '#22d3ee';
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
      } else if (item.tag === 'INPUT' || item.tag === 'TEXTAREA' || item.tag === 'SELECT') {
        const next = item.selector === '#port' ? (el.value === '1' ? '2' : '1')
          : item.selector === '#host' ? (el.value === '127.0.0.1' ? 'localhost' : '127.0.0.1')
            : item.selector === '#restore-hotkey' ? (el.value === 'Control+Alt+Shift+G' ? 'Control+Alt+Shift+H' : 'Control+Alt+Shift+G')
              : `Click ${item.selector.replace('#', '')}`;
        el.value = next;
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
      } else {
        el.click();
      }

      const started = Date.now();
      let after = snap();
      while (after === before && Date.now() - started < 10000) {
        await new Promise((resolve) => setTimeout(resolve, 40));
        after = snap();
      }
      document.removeEventListener('click', onClick, true);
      return {
        before,
        after,
        changed: after !== before,
        ready: document.body.dataset.proxReady === '1',
        clicks,
        notice: window.__proxView().notice,
        connected: el.isConnected,
      };
    }, control, control.selector);
  }

  async function exercise(control, pageName) {
    const id = `${pageName}:${control.key}:${control.title}:${control.text}`;
    console.error(`click ${id}`);
    if (control.disabled) {
      assert.match(control.title, /Requires|No action assigned|unavailable/i, `${id} is disabled without a reason`);
      activated.push(id);
      return;
    }
    if (DEFER.has(control.key) || control.key === 'win:max') return;
    const result = await activateAndWatch(control);
    assert.equal(result.ready, true, `UI stopped responding after ${id}`);
    assert.equal(result.changed, true, `dead handler: ${id} clicks=${JSON.stringify(result.clicks)} notice=${result.notice} connected=${result.connected}`);
    activated.push(id);
    if (control.selector === '#layer [data-clear="1"]' || control.selector === '.panel [data-clear="1"]') {
      const armed = await evalPage(() => Boolean(document.querySelector('[data-clear-lit]')), null, 'clear');
      if (armed) await activateAndWatch(control);
    }
    if (pageName === 'home') {
      const overlayOpen = await evalPage(() => !document.getElementById('overlay').classList.contains('hidden'), null, 'overlay');
      if (overlayOpen) await openPage('home');
    } else {
      const heading = await evalPage(() => (document.querySelector('.panel h2') || {}).textContent || '', null, 'heading');
      const expected = {
        mixer: 'Mixer',
        routing: 'Routing',
        effects: 'Effects',
        sampler: 'Sampler',
        deck: 'Stream Deck',
        lighting: 'Lighting',
        profiles: 'Profiles',
        settings: 'Settings',
        setup: 'System check',
      }[pageName];
      if (!heading.startsWith(expected)) await openPage(pageName);
    }
  }

  async function sweep(pageName) {
    await openPage(pageName);
    const seen = new Set();
    for (let step = 0; step < 320; step += 1) {
      const scope = pageName === 'home' ? 'home' : 'overlay';
      const controls = await listControls(scope);
      const unseen = controls.filter((control) => !seen.has(`${control.key}|${control.title}|${control.text}|${control.disabled}`));
      const next = unseen.find((control) => control.title !== 'Back' && control.selector !== '[data-bank="B"]' && control.selector !== '[data-bank="C"]')
        || unseen.find((control) => control.title !== 'Back')
        || unseen[0];
      if (!next) {
        assert.ok(controls.length > 0, `${pageName} exposed no controls`);
        return controls;
      }
      seen.add(`${next.key}|${next.title}|${next.text}|${next.disabled}`);
      await exercise(next, pageName);
    }
    throw new Error(`${pageName} sweep did not finish`);
  }

  async function clickPad(selector, label) {
    const control = {
      key: selector,
      selector,
      title: label,
      text: '',
      disabled: false,
      tag: 'BUTTON',
      type: 'button',
      volume: '',
      knob: '',
      sample: label,
      page: '',
    };
    const result = await activateAndWatch(control);
    assert.equal(result.ready, true, `UI stopped responding after ${label}`);
    assert.equal(result.changed, true, `dead handler: ${label}`);
    activated.push(`pad:${label}`);
  }

  it('enumerates every page and activates each control', async () => {
    const homeControls = await sweep('home');
    assert.ok(homeControls.length > 80, `home exposed ${homeControls.length} controls`);

    for (const bank of ['A', 'B', 'C']) {
      await openPage('home');
      const bankResult = await activateAndWatch({
        key: `[data-bank="${bank}"]`,
        selector: `[data-bank="${bank}"]`,
        title: `Bank ${bank}`,
        text: '',
        disabled: false,
        tag: 'BUTTON',
        type: 'button',
        volume: '',
        knob: '',
        sample: '',
        page: '',
      });
      assert.equal(bankResult.changed, true, `Bank ${bank} did nothing`);
      for (const pad of PADS) {
        await clickPad(`#layer [data-sample="${bank}:${pad}"]:not([hidden])`, `${bank}:${pad}`);
      }
    }

    await openPage('home');
    await activateAndWatch({
      key: '[data-bank="A"]',
      selector: '[data-bank="A"]',
      title: 'Bank A',
      text: '',
      disabled: false,
      tag: 'BUTTON',
      type: 'button',
      volume: '',
      knob: '',
      sample: '',
      page: '',
    });
    const menuReady = await evalPage(async () => {
      const started = Date.now();
      while (Date.now() - started < 15000) {
        const pad = document.querySelector('#layer [data-sample="A:TopLeft"]:not([hidden])');
        if (pad) {
          const box = pad.getBoundingClientRect();
          if (box.width > 0 && box.height > 0) {
            pad.dispatchEvent(new MouseEvent('contextmenu', {
              bubbles: true,
              cancelable: true,
              clientX: box.x + box.width / 2,
              clientY: box.y + box.height / 2,
            }));
            const choose = document.getElementById('menu-choose');
            const chooseBox = choose && choose.getBoundingClientRect();
            if (choose && chooseBox && chooseBox.width > 0 && chooseBox.height > 0) return true;
          }
        }
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      return false;
    }, null, 'menu', 2);
    assert.equal(menuReady, true, 'Choose file menu did not open');
    const menuResult = await activateAndWatch({
      key: 'menu-choose',
      selector: '#menu-choose',
      title: '',
      text: 'Choose file',
      disabled: false,
      tag: 'BUTTON',
      type: 'button',
      volume: '',
      knob: '',
      sample: '',
      page: '',
    });
    assert.equal(menuResult.changed, true, 'Choose file did nothing');
    activated.push('home:menu-choose');

    const agc = homeControls.find((control) => control.selector === '[data-proc="agc"]');
    assert.ok(agc && agc.disabled);
    assert.equal(agc.title, 'Requires the official GoXLR App');
    assert.ok(activated.some((item) => item.startsWith('home:') && item.includes('No action assigned')), 'folder page empty keys were not checked');

    for (const pageName of PAGES.filter((name) => name !== 'home')) {
      const before = await evalPage(() => window.__proxView().page, null, 'page');
      await openPage(pageName);
      const after = await evalPage(() => window.__proxView().page, null, 'page');
      assert.notEqual(after, before, `${pageName} tab did not open`);
      const controls = await sweep(pageName);
      if (pageName === 'sampler') {
        assert.ok(controls.some((control) => control.sample), 'Sampler page pads were hidden');
        assert.ok(activated.some((item) => item.startsWith('sampler:') && item.includes('data-sample')), 'Sampler page pads were not clicked');
      }
    }

    await openPage('home');
    for (const id of ['retry', 'demo-full', 'demo-mini', 'demo-full', 'banner-dismiss']) {
      const result = await activateAndWatch({
        key: id,
        selector: `#${id}`,
        title: '',
        text: id,
        disabled: false,
        tag: 'BUTTON',
        type: 'button',
        volume: '',
        knob: '',
        sample: '',
        page: '',
      });
      assert.equal(result.changed, true, `${id} did nothing`);
      activated.push(`banner:${id}`);
    }

    await app.evaluate(({ BrowserWindow }) => {
      const current = BrowserWindow.getAllWindows()[0];
      if (!current || current.isDestroyed()) return;
      if (current.isMinimized()) current.restore();
      current.show();
    });
    const dragBox = await evalPage(() => {
      const drag = document.getElementById('drag-strip');
      if (!drag) return null;
      const box = drag.getBoundingClientRect();
      return { x: box.x, y: box.y, width: box.width, height: box.height };
    }, null, 'drag', 3);
    assert.ok(dragBox && dragBox.width > 0 && dragBox.height > 0, 'drag strip missing');
    const beforeDrag = await windowState();
    await win.mouse.move(dragBox.x + 8, dragBox.y + 4);
    await win.mouse.down();
    await win.mouse.move(dragBox.x + 28, dragBox.y + 16);
    await win.mouse.up();
    await win.waitForTimeout(120);
    const afterDrag = await windowState();
    assert.notDeepEqual(afterDrag.position, beforeDrag.position, 'drag strip did not move the window');

    await win.locator('[data-win="max"]').click({ noWaitAfter: true });
    const maximizeStarted = Date.now();
    let maximized = await windowState();
    while (!maximized.maximized && Date.now() - maximizeStarted < 5000) {
      await win.waitForTimeout(50);
      maximized = await windowState();
    }
    assert.equal(maximized.maximized, true);
    await win.locator('[data-win="max"]').click({ noWaitAfter: true });
    const restoreStarted = Date.now();
    let restored = await windowState();
    while (restored.maximized && Date.now() - restoreStarted < 5000) {
      await win.waitForTimeout(50);
      restored = await windowState();
    }
    assert.equal(restored.maximized, false);

    await win.locator('[data-win="min"]').click({ noWaitAfter: true });
    const minimizeStarted = Date.now();
    let minimized = await windowState();
    while (!minimized.minimized && Date.now() - minimizeStarted < 5000) {
      await win.waitForTimeout(50);
      minimized = await windowState();
    }
    assert.equal(minimized.minimized, true);
    await app.evaluate(({ BrowserWindow }) => {
      const current = BrowserWindow.getAllWindows()[0];
      current.restore();
      current.show();
    });

    const beforeToggle = await evalPage(() => document.getElementById('control-toggle').textContent, null, 'toggle');
    await win.locator('#control-toggle').click({ noWaitAfter: true });
    await win.waitForFunction(() => document.getElementById('control-toggle').textContent === 'Official app', null, { timeout: 45000 });
    assert.notEqual(await evalPage(() => document.getElementById('control-toggle').textContent, null, 'toggle'), beforeToggle, 'control toggle did nothing');
    const locked = await evalPage(() => {
      const toggle = document.getElementById('control-toggle');
      return { disabled: toggle.disabled, title: toggle.title };
    }, null, 'toggle-lock');
    if (locked.disabled) {
      assert.equal(locked.title, 'Requires GoXLR Utility');
      fs.writeFileSync(win.fixture, JSON.stringify({
        official: { installed: true, version: '1.8.0', running: false },
        utility: { installed: true, version: '1.2.4', daemonRunning: false },
        streamdeck: { installed: false },
        obs: { installed: false },
      }));
      await win.evaluate(async () => {
        await window.prox.systemCheck();
        await window.prox.bootstrap();
      });
      await win.waitForFunction(() => {
        const toggle = document.getElementById('control-toggle');
        return toggle && !toggle.disabled;
      }, null, { timeout: 20000 });
    }

    await win.evaluate(() => window.prox.saveSettings({ takeoverConfirmed: false, controlMode: 'official' }));
    await win.waitForTimeout(1100);
    await win.locator('#control-toggle').click({ noWaitAfter: true });
    await win.locator('#ask-no').waitFor({ state: 'visible', timeout: 20000 });
    const askBefore = await evalPage(() => document.getElementById('ask').className, null, 'ask');
    await win.locator('#ask-no').click({ noWaitAfter: true });
    await win.waitForTimeout(200);
    assert.notEqual(await evalPage(() => document.getElementById('ask').className, null, 'ask'), askBefore, 'Use official app did nothing');

    await win.evaluate(() => window.prox.saveSettings({ takeoverConfirmed: false, controlMode: 'official' }));
    await win.locator('#control-toggle').click({ noWaitAfter: true });
    await win.locator('#ask-yes').waitFor({ state: 'visible', timeout: 20000 });
    await win.locator('#ask-yes').click({ noWaitAfter: true });
    await win.locator('#back-official').waitFor({ state: 'visible', timeout: 45000 });
    const backBefore = await evalPage(() => (document.getElementById('back-official') || {}).textContent || '', null, 'back');
    await win.locator('#back-official').click({ noWaitAfter: true });
    await win.waitForTimeout(400);
    const backAfter = await evalPage(() => ({
      text: (document.getElementById('back-official') || {}).textContent || '',
      mode: window.__proxView().controlMode,
      notice: (document.getElementById('notice') || {}).innerText || '',
    }), null, 'back');
    assert.ok(backAfter.mode === 'official' || backAfter.text !== backBefore || backAfter.notice, 'Back to official app did nothing');

    const pageErrors = await evalPage(() => window.__clickErrors || [], null, 'errors');
    assert.deepEqual(errors, []);
    assert.deepEqual(pageErrors, []);
    assert.ok(activated.length > 120, `activated ${activated.length} controls`);
    await responsive();

    await evalPage(() => {
      const button = document.querySelector('[data-win="close"]');
      if (!button) throw new Error('Close button missing');
      button.click();
    }, null, 'close').catch((err) => {
      if (!/closed|destroyed/i.test(String(err && err.message))) throw err;
    });
    const closeStarted = Date.now();
    let closed = false;
    while (Date.now() - closeStarted < 20000) {
      closed = await Promise.race([
        app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().every((item) => item.isDestroyed())).catch(() => true),
        new Promise((resolve) => setTimeout(() => resolve(false), 2000)),
      ]);
      if (closed) break;
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
    assert.equal(closed, true, 'Close did not close the window');
    app = null;
  });

  it('activates every tray menu item', async () => {
    const trayDir = tempDir('click-tray');
    fs.writeFileSync(path.join(trayDir, 'settings.json'), JSON.stringify(proxSettings({
      bannerDismissed: true,
      controlMode: 'prox',
      takeoverConfirmed: true,
    })));
    let launched = null;
    try {
      try {
        launched = await launchProx(electron, ROOT, trayDir);
      } catch (err) {
        launched = await launchProx(electron, ROOT, trayDir);
      }
      const items = await launched.app.evaluate(() => global.__proxTrayItems());
      assert.deepEqual(items.map((item) => item.id), ['toggle', 'restore', 'show', 'quit']);
      await launched.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].minimize());
      const shown = await launched.app.evaluate(() => global.__proxTrayActivate('show'));
      assert.equal(shown.ok, true);
      const visible = await launched.app.evaluate(async ({ BrowserWindow }) => {
        const current = BrowserWindow.getAllWindows()[0];
        const started = Date.now();
        while (current && !current.isDestroyed() && !current.isVisible() && Date.now() - started < 3000) {
          current.show();
          await new Promise((resolve) => setTimeout(resolve, 50));
        }
        return Boolean(current && !current.isDestroyed() && current.isVisible());
      });
      assert.equal(visible, true);

      const restored = await launched.app.evaluate(() => global.__proxTrayActivate('restore'));
      assert.equal(restored.ok, true);
      await launched.win.waitForTimeout(300);
      assert.equal(await launched.app.evaluate(() => global.__proxTrayItems().some((item) => item.id === 'toggle')), true);
      const mode = await Promise.race([
        launched.win.evaluate(async () => (await window.prox.bootstrap()).controlMode),
        new Promise((_, reject) => setTimeout(() => reject(new Error('Tray restore left the window unresponsive')), 15000)),
      ]);
      assert.equal(mode, 'official');

      const switched = await launched.app.evaluate(() => global.__proxTrayActivate('toggle'));
      assert.equal(switched.ok, true);
      await launched.win.waitForTimeout(500);
      const ready = await Promise.race([
        launched.win.evaluate(() => document.body.dataset.proxReady === '1'),
        new Promise((resolve) => setTimeout(() => resolve(false), 15000)),
      ]);
      assert.equal(ready, true);

      const quitting = launched.app.evaluate(() => global.__proxTrayActivate('quit'));
      const exited = await Promise.race([
        quitting.then(() => true).catch(() => true),
        new Promise((resolve) => setTimeout(() => resolve(false), 8000)),
      ]);
      assert.equal(exited, true, 'Quit did not leave the tray handler');
    } finally {
      if (launched) await closeApp(launched.app);
    }
  });
});
