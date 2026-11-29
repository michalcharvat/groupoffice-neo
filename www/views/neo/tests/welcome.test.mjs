// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: MainView}      = await import('../apps/go/view/MainView.mjs'),
      {default: client}        = await import('../src/jmap/Client.mjs'),
      {default: ConfirmDialog} = await import('../src/view/ConfirmDialog.mjs');

describe('GO.view.MainView welcome() (MainLayout first run)', () => {
    const orig = {queryGet: client.queryGet, set: client.set, call: client.call, ask: ConfirmDialog.ask, alert: ConfirmDialog.alert},
          user = Object.getOwnPropertyDescriptor(client, 'user');
    let settings, saved, calls, dialogs, answer, view;

    beforeEach(() => {
        saved   = [];
        calls   = [];
        dialogs = [];
        answer  = true;
        client.queryGet = async () => ({list: [{id: '7', settings}]});
        client.set      = async (entity, args) => saved.push([entity, args]);
        client.call     = async method => calls.push(method);
        ConfirmDialog.ask   = async cfg => (dialogs.push(['ask', cfg.title]), answer);
        ConfirmDialog.alert = async cfg => dialogs.push(['alert', cfg.title]);
        Object.defineProperty(client, 'user', {value: {id: '1'}, configurable: true});
        view = {appName: 'test', windowId: 1, opened: 0, openSystemSettings() { this.opened++ }};
    });

    afterEach(() => {
        Object.assign(client, {queryGet: orig.queryGet, set: orig.set, call: orig.call});
        Object.assign(ConfirmDialog, {ask: orig.ask, alert: orig.alert});
        user ? Object.defineProperty(client, 'user', user) : delete client.user;
    });

    it('first time: tells, saves welcomeShown and opens System settings', async () => {
        settings = {welcomeShown: false, demoDataAsked: false};
        await MainView.prototype.welcome.call(view);
        assert.deepEqual(dialogs.map(d => d[0]), ['alert']);
        assert.deepEqual(saved, [['Module', {update: {7: {settings: {welcomeShown: true}}}}]]);
        assert.equal(view.opened, 1);
    });

    it('second time: asks for demo data, saves demoDataAsked and generates on yes', async () => {
        settings = {welcomeShown: true, demoDataAsked: false};
        await MainView.prototype.welcome.call(view);
        assert.deepEqual(dialogs.map(d => d[0]), ['ask']);
        assert.deepEqual(saved, [['Module', {update: {7: {settings: {demoDataAsked: true}}}}]]);
        assert.deepEqual(calls, ['core/System/demo']);
    });

    it('no on the demo question generates nothing', async () => {
        settings = {welcomeShown: true, demoDataAsked: false};
        answer   = false;
        await MainView.prototype.welcome.call(view);
        assert.equal(saved.length, 1);
        assert.deepEqual(calls, []);
    });

    it('two windows at once: only one asks', async () => {
        settings = {welcomeShown: true, demoDataAsked: false};
        await Promise.all([MainView.prototype.welcome.call(view), MainView.prototype.welcome.call(view)]);
        assert.deepEqual(dialogs.map(d => d[0]), ['ask']);
        assert.deepEqual(calls, ['core/System/demo']);
    });

    it('done, or another user than the first administrator: nothing', async () => {
        settings = {welcomeShown: true, demoDataAsked: true};
        await MainView.prototype.welcome.call(view);
        Object.defineProperty(client, 'user', {value: {id: '2'}, configurable: true});
        settings = {welcomeShown: false, demoDataAsked: false};
        await MainView.prototype.welcome.call(view);
        assert.deepEqual([dialogs, saved, calls], [[], [], []]);
    });
});
