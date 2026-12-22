// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
// The notification area's sources (coverage card C12): GO.alerts NotificationCenter (go.Notifier), core alerts
// (go.Alerts) and legacy popup reminders (GO.Checker). The panel itself: e2e/notifications.spec.mjs.
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: client}             = await import('../src/jmap/Client.mjs'),
      {default: ModuleRegistry}     = await import('../src/ModuleRegistry.mjs'),
      {default: notificationCenter} = await import('../src/alerts/NotificationCenter.mjs'),
      {default: alerts, htmlToText} = await import('../src/alerts/Alerts.mjs'),
      {default: reminders}          = await import('../src/alerts/Reminders.mjs'),
      {snoozeTimes}                 = await import('../src/alerts/NotificationPanel.mjs');

const tick = () => new Promise(resolve => setTimeout(resolve));

function clearCenter() {
    notificationCenter.messages.forEach(m => notificationCenter.remove(m.id))
}

/**
 * The main thread addon of a GO window (WS/Notifications), recorded
 */
function fakeAddon() {
    const calls = {notify: [], playSound: [], close: []},
          main  = Neo.Main,
          go    = globalThis.GO,
          had   = !!go?.main?.addon && 'Notifications' in go.main.addon,
          own   = had ? go.main.addon.Notifications : undefined;

    Neo.Main = {...main, importAddon: async () => {}};
    Neo.ns('GO.main.addon', true).Notifications = {
        notify   : args => calls.notify.push(args),
        playSound: args => calls.playSound.push(args),
        close    : args => calls.close.push(args),
        permission: async () => 'default',
        requestPermission: async () => 'granted'
    };
    notificationCenter.attach('win1');

    calls.restore = () => {
        notificationCenter.detach('win1');
        Neo.Main = main;
        if (!go) {
            delete globalThis.GO
        } else if (had) {
            GO.main.addon.Notifications = own
        } else {
            delete GO.main.addon.Notifications
        }
    };
    return calls
}

describe('GO NotificationCenter', () => {
    let warn;

    beforeEach(() => {
        warn = console.warn;
        console.warn = () => {};
        clearCenter()
    });

    afterEach(() => {
        clearCenter();
        console.warn = warn
    });

    it('lists the messages newest first, replaces one with the same id and tells the views', () => {
        const seen = [],
              off  = notificationCenter.onChange(({messages}) => seen.push(messages.map(m => m.id)));

        notificationCenter.add({id: 'a', title: 'old', time: '2026-01-01T10:00:00Z', notify: false});
        notificationCenter.add({id: 'b', title: 'new', time: '2026-01-02T10:00:00Z', notify: false});
        notificationCenter.add({id: 'a', title: 'old again', time: '2026-01-01T10:00:00Z', notify: false});
        off();

        assert.deepEqual(notificationCenter.messages.map(m => m.id), ['b', 'a']);
        assert.equal(notificationCenter.count, 2);
        assert.equal(notificationCenter.get('a').title, 'old again');
        assert.equal(notificationCenter.get('nope'), null);
        assert.deepEqual(seen, [['a'], ['b', 'a'], ['b', 'a']])
    });

    it('a listener that throws does not stop the others', () => {
        const error = console.error;
        let called = false;

        console.error = () => {};
        const off1 = notificationCenter.onChange(() => { throw new Error('boom') }),
              off2 = notificationCenter.onChange(() => called = true);

        try {
            notificationCenter.add({id: 'x', notify: false})
        } finally {
            off1(); off2();
            console.error = error
        }
        assert.equal(called, true)
    });

    it('sync() removes only the messages of its source that are gone', () => {
        ['src-1', 'src-2', 'other-1'].forEach(id => notificationCenter.add({id, notify: false}));

        notificationCenter.sync('src-', new Set(['src-2']));
        assert.deepEqual(notificationCenter.messages.map(m => m.id).sort(), ['other-1', 'src-2'])
    });

    it('dismiss() removes the message on the server; a refusal puts it back', async () => {
        let dismissed = 0;

        notificationCenter.add({id: 'ok', notify: false, onDismiss: async () => dismissed++});
        notificationCenter.add({id: 'fails', notify: false, onDismiss: async () => { throw new Error('denied') }});

        await notificationCenter.dismiss('ok');
        await notificationCenter.dismiss('fails');
        await notificationCenter.dismiss('unknown');

        assert.equal(dismissed, 1);
        assert.equal(notificationCenter.get('ok'), null);
        assert.ok(notificationCenter.get('fails'), 'back in the list')
    });

    it('"Dismiss all" keeps the persistent messages', async () => {
        const gone = [];

        notificationCenter.add({id: 'p', persistent: true, notify: false, onDismiss: async () => gone.push('p')});
        notificationCenter.add({id: 'n', notify: false, onDismiss: async () => gone.push('n')});

        await notificationCenter.dismissAll();
        assert.deepEqual(gone, ['n']);
        assert.deepEqual(notificationCenter.messages.map(m => m.id), ['p'])
    });

    it('snooze() hands the seconds to the source and notifies again when it comes back; a refusal restores it', async () => {
        const addon = fakeAddon();

        try {
            let snoozed = null;

            notificationCenter.add({id: 's', title: 'Snooze me', snooze: async seconds => snoozed = seconds});
            await tick();
            await notificationCenter.snooze('s', 300);
            assert.equal(snoozed, 300);
            assert.equal(notificationCenter.get('s'), null);

            // back from the server later: a second desktop notification
            notificationCenter.add({id: 's', title: 'Snooze me'});
            await tick();
            assert.equal(addon.notify.filter(n => n.tag === 's').length, 2);

            notificationCenter.add({id: 'f', title: 'Refused', snooze: async () => { throw new Error('denied') }});
            await tick();
            await assert.rejects(notificationCenter.snooze('f', 300), /denied/);
            assert.ok(notificationCenter.get('f'), 'back in the list');
            await tick();
            assert.equal(addon.notify.filter(n => n.tag === 'f').length, 1, 'not notified twice');

            // a message without snooze is left alone
            notificationCenter.add({id: 'plain', notify: false});
            await notificationCenter.snooze('plain', 300);
            assert.ok(notificationCenter.get('plain'))
        } finally {
            addon.restore()
        }
    });

    it('notifies on the desktop once per id, with a sound unless the user muted it, and closes it on remove', async () => {
        const addon = fakeAddon(),
              user  = client.user;

        try {
            client.user = {id: 1, mute_sound: false, mute_reminder_sound: false};
            notificationCenter.add({id: 'd1', title: 'Meeting', text: 'Today 10:00', route: 'calendar/event/5'});
            notificationCenter.add({id: 'd1', title: 'Meeting', text: 'Today 10:00'});
            await tick();

            assert.equal(addon.notify.length, 1);
            assert.deepEqual({...addon.notify[0], icon: undefined},
                {title: 'Meeting', body: 'Today 10:00', tag: 'd1', icon: undefined, route: 'calendar/event/5', windowId: 'win1'});
            assert.match(addon.playSound[0].url, /resources\/sounds\/dialog-question\.mp3$/);

            // the desktop handler reads the user after the addon import: one setting at a time
            const sounds = async (user, message) => {
                const before = addon.playSound.length;

                client.user = user;
                notificationCenter.add(message);
                await tick();
                return addon.playSound.length - before
            };

            // "Mute reminder sounds" mutes the reminders only, "Mute all sounds" everything, sound: null is silent
            assert.equal(await sounds({id: 1, mute_reminder_sound: true}, {id: 'd2', title: 'Reminder'}), 0);
            assert.equal(await sounds({id: 1, mute_reminder_sound: true}, {id: 'd3', title: 'Other', muteSound: null}), 1);
            assert.equal(await sounds({id: 1, mute_sound: true}, {id: 'd4', title: 'Other', muteSound: null}), 0);
            assert.equal(await sounds({id: 1}, {id: 'd5', title: 'Silent', sound: null}), 0);
            assert.equal(addon.notify.length, 5, 'each still on the desktop');

            notificationCenter.remove('d1');
            await tick();
            assert.deepEqual(addon.close.map(c => c.tag), ['d1'])
        } finally {
            client.user = user;
            addon.restore()
        }
    });

    it('asks the desktop permission through the notifying window, "unsupported" without one', async () => {
        assert.equal(await notificationCenter.permission(), 'unsupported');

        const addon = fakeAddon();

        try {
            assert.equal(await notificationCenter.permission(), 'default');
            assert.equal(await notificationCenter.requestPermission('win1'), 'granted')
        } finally {
            addon.restore()
        }
    });

    it('offers the ExtJS snooze times, 5 minutes to 7 days', () => {
        const times = snoozeTimes();

        assert.equal(times.length, 15);
        assert.deepEqual(times[0], {seconds: 300, text: '5 Minutes'});
        assert.deepEqual(times[4], {seconds: 3600, text: '1 Hour'});
        assert.deepEqual(times[5], {seconds: 7200, text: '2 Hours'});
        assert.deepEqual(times[8], {seconds: 86400, text: '1 Day'});
        assert.deepEqual(times.at(-1), {seconds: 7 * 86400, text: '7 Days'})
    })
});

describe('GO core alerts (go.Alerts)', () => {
    let saved, entities, alertList, sets, warn;

    const past   = '2026-01-05T09:00:00Z',
          future = new Date(Date.now() + 3600000).toISOString();

    beforeEach(() => {
        saved = {user: client.user, queryGet: client.queryGet, get: client.get, set: client.set, watch: client.watch, warn: console.warn};
        warn = console.warn;
        console.warn = () => {};
        clearCenter();
        sets = [];
        entities = {
            Task     : {5: {id: '5', title: 'Pay the bill'}},
            Comment  : {9: {id: '9', entity: 'Task', entityId: '5'}},
            Principal: {3: {id: '3', name: 'Ann'}}
        };
        alertList = [];
        client.user     = {id: 2};
        client.watch    = () => {};
        client.queryGet = async (entity, {filter}) => {
            assert.equal(entity, 'Alert');
            assert.deepEqual(filter, {userId: 2});
            return {list: alertList.map(a => ({...a}))}
        };
        client.get = async (entity, ids) => ids.map(id => entities[entity]?.[id]).filter(Boolean);
        client.set = async (entity, args) => sets.push([entity, args])
    });

    afterEach(() => {
        alerts.stop();
        ModuleRegistry.unregister('alerttest');
        Object.assign(client, {user: saved.user, queryGet: saved.queryGet, get: saved.get, set: saved.set, watch: saved.watch});
        console.warn = warn;
        clearCenter()
    });

    async function started() {
        alerts.start();
        await alerts.reload()
    }

    it('shows the due alerts of the user with their title, body, progress and route; later ones wait', async () => {
        alertList = [
            {id: '1', entity: 'Task', entityId: '5', triggerAt: past, data: {body: 'Line 1\n<b>bold</b><script>x</script>'}},
            {id: '2', entity: 'Task', entityId: '5', triggerAt: future, data: {}},
            {id: '3', entity: 'Module', entityId: '15', triggerAt: past, data: {title: 'Export finished', progress: 40, persistent: true}}
        ];
        await started();

        const task = notificationCenter.get('core-alert-1'),
              mod  = notificationCenter.get('core-alert-3');

        assert.equal(task.title, 'Pay the bill');
        assert.match(task.html, /^Line 1<br><b>bold<\/b>/);
        assert.doesNotMatch(task.html, /<script/);
        assert.equal(task.text, 'Line 1\nboldx');
        assert.equal(task.progress, null);
        assert.equal(task.persistent, false);
        assert.equal(notificationCenter.get('core-alert-2'), null, 'triggers in an hour');

        assert.equal(mod.title, 'Export finished');
        assert.equal(mod.icon, 'info');
        assert.equal(mod.progress, 40);
        assert.equal(mod.persistent, true)
    });

    it('does not show an expired alert, takes a shown one away when it expires, and deletes neither', async () => {
        const inAnHour = new Date(Date.now() + 3600000).toISOString();

        alertList = [
            {id: '1', entity: 'Task', entityId: '5', triggerAt: past, staleAt: past, data: {}},
            {id: '2', entity: 'Task', entityId: '5', triggerAt: past, staleAt: inAnHour, data: {}},
            {id: '3', entity: 'Task', entityId: '5', triggerAt: past, staleAt: null, data: {}}
        ];
        await started();
        assert.deepEqual(notificationCenter.messages.map(m => m.id).sort(), ['core-alert-2', 'core-alert-3']);

        alertList[1].staleAt = past;
        await alerts.reload();
        assert.deepEqual(notificationCenter.messages.map(m => m.id), ['core-alert-3']);
        assert.deepEqual(sets, [], 'the server deletes expired alerts')
    });

    it('leaves out the alert of a deleted item', async () => {
        alertList = [{id: '4', entity: 'Task', entityId: '404', triggerAt: past}];
        await started();
        assert.equal(notificationCenter.get('core-alert-4'), null)
    });

    it('closing it destroys the alert; Snooze moves triggerAt and keeps staleAt after it', async () => {
        alertList = [{id: '1', entity: 'Task', entityId: '5', triggerAt: past, data: {}}];
        await started();

        await notificationCenter.dismiss('core-alert-1');
        assert.deepEqual(sets.pop(), ['Alert', {destroy: ['1']}]);

        const before = Date.now();

        await alerts.snooze({id: '7', triggerAt: past, staleAt: null}, 600);
        let [, {update: {7: patch}}] = sets.pop();

        assert.deepEqual(Object.keys(patch), ['triggerAt']);
        assert.match(patch.triggerAt, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/);
        assert.ok(Math.abs(Date.parse(patch.triggerAt) - (before + 600000)) < 2000);

        // stale in 30 minutes, snoozed for an hour: stays at least an hour after the new trigger
        await alerts.snooze({id: '8', triggerAt: past, staleAt: new Date(before + 1800000).toISOString()}, 3600);
        [, {update: {8: patch}}] = sets.pop();
        // seconds precision on both: within a second of the old stale - trigger distance
        assert.ok(Math.abs(Date.parse(patch.staleAt) - Date.parse(patch.triggerAt) - (before + 1800000 - Date.parse(past))) < 1000)
    });

    it('a module renderer changes the message or hides it (the ExtJS beforeshow)', async () => {
        ModuleRegistry.register({package: 'pt', name: 'alerttest', alerts: async ({alert, message}) => {
            if (alert.id === '2') {
                return false
            }
            message.html = 'changed';
            return message
        }});
        alertList = [{id: '1', entity: 'Task', entityId: '5', triggerAt: past}, {id: '2', entity: 'Task', entityId: '5', triggerAt: past}];
        await started();

        assert.equal(notificationCenter.get('core-alert-1').html, 'changed');
        assert.equal(notificationCenter.get('core-alert-2'), null)
    });

    it('a mention in a comment says who mentioned the user, with the excerpt; a click opens the commented task', async () => {
        ModuleRegistry.register({package: 'pt', name: 'alerttest', mainView: {}, routes: {Task: id => `task/${id}`, Comment: id => `comment/${id}`}});
        alertList = [{id: '6', entity: 'Comment', entityId: '9', tag: 'mention', createdBy: '3', triggerAt: past, data: {excerpt: '<p>Look &amp; see</p>'}}];
        await started();

        const message = notificationCenter.get('core-alert-6');

        assert.equal(message.title, 'Comment');
        assert.match(message.html, /You were mentioned in a comment by Ann\.<br><br><i>Look &amp; see<\/i>$/);
        assert.match(message.text, /by Ann\.\n\nLook & see$/);
        assert.equal(message.route, 'alerttest/task/5', 'the commented task, not the comment')
    });

    it('a push of Alert loads them again: a destroyed alert leaves the area; stop() clears it', async () => {
        alertList = [{id: '1', entity: 'Task', entityId: '5', triggerAt: past}];
        await started();
        assert.ok(notificationCenter.get('core-alert-1'));

        // the push alone reloads
        alertList = [];
        client.fire('stateChange', {changed: ['Alert']});
        for (let i = 0; i < 50 && notificationCenter.get('core-alert-1'); i++) {
            await tick()
        }
        assert.equal(notificationCenter.get('core-alert-1'), null);

        alertList = [{id: '1', entity: 'Task', entityId: '5', triggerAt: past}];
        await alerts.reload();
        assert.ok(notificationCenter.get('core-alert-1'));
        alerts.stop();
        assert.equal(notificationCenter.get('core-alert-1'), null)
    });

    it('turns an alert body into plain text for the desktop', () => {
        assert.equal(htmlToText('a<br>b<br/>c &lt;d&gt; &quot;e&quot; &#39;f&#39; &amp;nbsp;&nbsp;<i>g</i>'), 'a\nb\nc <d> "e" \'f\' &nbsp; g')
    })
});

describe('GO legacy reminders (GO.Checker)', () => {
    let saved, results, calls;

    beforeEach(() => {
        saved = {user: client.user, legacy: client.legacy};
        clearCenter();
        calls = [];
        results = [];
        client.user   = {id: 2};
        client.legacy = async (route, params) => {
            calls.push([route, params]);
            return route === 'reminder/store' ? {results: results.map(r => ({...r}))} : {success: true}
        }
    });

    afterEach(() => {
        reminders.stop();
        Object.assign(client, saved);
        clearCenter()
    });

    it('shows the due reminders as "<time>: <name>" with their text; gone ones leave', async () => {
        results = [{id: 11, type: 'Reminder', local_time: '10:00', name: 'Call Ann', text: 'about <the> bill', time: 1767600000}];
        reminders.start();
        await reminders.check();

        const message = notificationCenter.get('go-reminder-11');

        assert.equal(message.title, 'Reminder');
        assert.equal(message.html, '10:00: Call Ann<br>about &lt;the&gt; bill');
        assert.equal(message.text, '10:00: Call Ann\nabout <the> bill');
        assert.equal(+message.time, 1767600000000);
        assert.equal(message.route, null);
        assert.equal(message.dismissOnOpen, false, 'opening the item keeps the reminder');

        results = [];
        await reminders.check();
        assert.equal(notificationCenter.get('go-reminder-11'), null)
    });

    it('Snooze and Dismiss go to reminder/snooze and reminder/dismiss', async () => {
        results = [{id: 12, name: 'x'}];
        reminders.start();
        await reminders.check();

        await notificationCenter.snooze('go-reminder-12', 600);
        assert.deepEqual(calls.at(-1), ['reminder/snooze', {reminders: '[12]', snooze_time: 600}]);

        await reminders.check();
        await notificationCenter.dismiss('go-reminder-12');
        assert.deepEqual(calls.at(-1), ['reminder/dismiss', {reminders: '[12]'}])
    });

    it('does not ask the server while the browser is offline or nobody is logged in', async () => {
        const navigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');

        await reminders.check();
        assert.equal(calls.length, 0, 'not started');

        reminders.start();
        await tick();
        calls.length = 0;
        Object.defineProperty(globalThis, 'navigator', {value: {onLine: false}, configurable: true});

        try {
            await reminders.check();
            assert.equal(calls.length, 0)
        } finally {
            navigator ? Object.defineProperty(globalThis, 'navigator', navigator) : delete globalThis.navigator
        }
    })
});
