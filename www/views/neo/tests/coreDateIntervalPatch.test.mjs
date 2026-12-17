// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
// GOUI DateTime / DateInterval / ObjectUtil.patch / CollapseButton counterparts in neo core (member diff, section GOUI)
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: client}                                                   = await import('../src/jmap/Client.mjs'),
      {addDuration, diffDays, diffDuration, parseDate, parseDuration}     = await import('../src/DateUtil.mjs'),
      {dayNames, monthName, userFormat}                                   = await import('../src/Format.mjs'),
      {applyPatch}                                                        = await import('../src/util/Object.mjs'),
      {default: Component}                                                = await import('../node_modules/neo.mjs/src/component/Base.mjs'),
      {default: CollapseButton}                                           = await import('../src/button/CollapseButton.mjs');

describe('GO DateUtil.parseDate (GOUI DateTime.createFromFormat)', () => {
    it('reads JMAP dates and local date-times as wall time', () => {
        assert.deepEqual(parseDate('2026-10-16'), new Date(2026, 9, 16));
        assert.deepEqual(parseDate('2026-10-16T09:30:15'), new Date(2026, 9, 16, 9, 30, 15));
        assert.deepEqual(parseDate('2026-10-16 09:30'), new Date(2026, 9, 16, 9, 30));
        assert.deepEqual(parseDate('2026-10-16T09:30:00Z'), new Date(2026, 9, 16, 9, 30), 'Z is ignored');
        assert.equal(parseDate('16-10-2026'), null);
        assert.equal(parseDate(null), null)
    });

    it('copies a Date', () => {
        const d = new Date(2026, 0, 1);
        assert.notEqual(parseDate(d), d);
        assert.deepEqual(parseDate(d), d)
    })
});

describe('GO DateUtil durations (GOUI DateInterval, DateTime.add / diff)', () => {
    it('parseDuration reads ISO 8601, weeks as days', () => {
        assert.deepEqual(parseDuration('-P1W2DT1H30M5S'), {invert: true, years: 0, months: 0, days: 9, hours: 1, minutes: 30, seconds: 5});
        assert.deepEqual(parseDuration('P1Y2M'), {invert: false, years: 1, months: 2, days: 0, hours: 0, minutes: 0, seconds: 0});
        assert.equal(parseDuration('1H'), null);
        assert.equal(parseDuration(null), null)
    });

    it('addDuration adds by wall clock fields', () => {
        const start = new Date(2026, 0, 31, 10, 0);
        assert.deepEqual(addDuration(start, 'PT1H30M'), new Date(2026, 0, 31, 11, 30));
        assert.deepEqual(addDuration(start, '-P1D'), new Date(2026, 0, 30, 10, 0));
        assert.deepEqual(addDuration(start, parseDuration('P1W')), new Date(2026, 1, 7, 10, 0));
        assert.deepEqual(addDuration(start, 'bogus'), start);
        assert.deepEqual(start, new Date(2026, 0, 31, 10, 0), 'the argument is not changed')
    });

    it('diffDuration gives days plus time, inverted when b is earlier', () => {
        const a = new Date(2026, 2, 1, 22, 0);
        assert.equal(diffDuration(a, new Date(2026, 2, 3, 0, 0)), 'P1DT2H');
        assert.equal(diffDuration(a, new Date(2026, 2, 2, 22, 0)), 'P1D');
        assert.equal(diffDuration(a, new Date(2026, 2, 1, 23, 30, 10)), 'PT1H30M10S');
        assert.equal(diffDuration(new Date(2026, 2, 2, 22, 0), a), '-P1D');
        assert.equal(diffDuration(a, a), 'PT0S')
    });

    it('add and diff round-trip', () => {
        const a = new Date(2026, 9, 24, 8, 15), b = new Date(2026, 10, 2, 17, 45);
        assert.deepEqual(addDuration(a, diffDuration(a, b)), b)
    });

    it('diffDays counts calendar days', () => {
        assert.equal(diffDays(new Date(2026, 2, 28, 23, 0), new Date(2026, 2, 30, 1, 0)), 2);
        assert.equal(diffDays(new Date(2026, 2, 30), new Date(2026, 2, 28)), -2)
    })
});

describe('GO Format day and month names (GOUI DateTime.dayNames / monthNames)', () => {
    it('starts the week at the given or the user\'s first weekday', () => {
        assert.deepEqual(dayNames(false, 0).slice(0, 2), ['Sunday', 'Monday']);
        assert.deepEqual(dayNames(false, 1).slice(0, 2), ['Monday', 'Tuesday']);
        assert.equal(dayNames(false, 1)[6], 'Sunday');
        assert.equal(dayNames(true, 1)[0], 'Mo');

        const prev = userFormat.firstWeekday;
        userFormat.firstWeekday = 0;
        try {
            assert.equal(dayNames()[0], 'Sunday')
        } finally {
            userFormat.firstWeekday = prev
        }
    });

    it('names months 0-11', () => {
        assert.equal(monthName(0), 'January');
        assert.equal(monthName(11), 'December')
    })
});

describe('GO util/Object.applyPatch (GOUI ObjectUtil.patch)', () => {
    it('sets, creates and removes by JSON pointer keys', () => {
        const doc = {title: 'a', participants: {u1: {participationStatus: 'needs-action', name: 'U'}}};

        assert.equal(applyPatch(doc, {
            'participants/u1/participationStatus': 'accepted',
            'participants/u2/name'               : 'New',
            'locations/l~11/name'                : 'Room',
            'title'                              : null
        }), doc);
        assert.deepEqual(doc, {
            participants: {u1: {participationStatus: 'accepted', name: 'U'}, u2: {name: 'New'}},
            locations   : {'l/1': {name: 'Room'}}
        });
        assert.equal(applyPatch(doc, null), doc)
    });

    it('decodes ~1 before ~0 (RFC 6901)', () => {
        assert.deepEqual(applyPatch({}, {'a~0b': 1, 'c~01': 2, 'd~1e': 3}), {'a~b': 1, 'c~1': 2, 'd/e': 3})
    });

    it('never writes to the prototype', () => {
        applyPatch({}, {'__proto__/polluted': true, 'a/constructor/prototype/polluted': true});
        assert.equal({}.polluted, undefined)
    })
});

describe('GO.button.CollapseButton (GOUI collapsebtn)', () => {
    let getAddon, stored, prev;

    before(() => {
        const app = Neo.ns('Neo.worker.App', true);
        getAddon     = app.getAddon;
        app.getAddon = async () => ({
            readLocalStorageItem  : async ({key}) => ({value: stored[key] ?? null}),
            updateLocalStorageItem: async ({key, value}) => stored[key] = value
        });
        prev = [client.session, client.user];
        client.session = client.user = null
    });

    after(() => {
        Neo.worker.App.getAddon = getAddon;
        [client.session, client.user] = prev
    });

    beforeEach(() => stored = {});

    const settle = () => new Promise(resolve => setTimeout(resolve, 0));

    it('toggles the hidden of a target given as a function, with icon and aria-expanded', async () => {
        const target = Neo.create(Component, {}),
              button = Neo.create(CollapseButton, {target: () => target});

        await settle();
        assert.equal(button.icon, 'expand_less');

        button.onClick({});
        assert.equal(target.hidden, true);
        assert.equal(button.icon, 'expand_more');
        assert.equal(button.vdom['aria-expanded'], 'false');

        button.onClick({});
        assert.equal(target.hidden, false);
        assert.equal(button.icon, 'expand_less');
        button.destroy();
        target.destroy()
    });

    it('saves the state on a click and restores it on construction', async () => {
        const target = Neo.create(Component, {}),
              button = Neo.create(CollapseButton, {target, stateId: 'c'});

        await settle();
        assert.equal(target.hidden, false, 'nothing stored: stays expanded');
        button.onClick({});
        await settle();
        assert.deepEqual(JSON.parse(stored['state-c']), {collapsed: true});
        button.destroy();
        target.destroy();

        const target2 = Neo.create(Component, {}),
              button2 = Neo.create(CollapseButton, {target: target2, stateId: 'c'});

        await settle();
        assert.equal(target2.hidden, true);
        assert.equal(button2.icon, 'expand_more');
        button2.destroy();
        target2.destroy()
    });

    it('a stored null, a missing or a destroyed target change nothing', async () => {
        stored['state-c'] = 'null';

        let target = null;
        const button = Neo.create(CollapseButton, {target: () => target, stateId: 'c'});

        await settle();
        button.onClick({});
        await settle();
        assert.equal(button.icon, 'expand_less', 'no target yet: the look stays');
        assert.equal(stored['state-c'], 'null', 'and nothing is saved');

        target = Neo.create(Component, {});
        target.destroy();
        button.onClick({});
        assert.equal(button.icon, 'expand_less');
        button.destroy()
    });

    it('a click before the state is read wins', async () => {
        stored['state-c'] = JSON.stringify({collapsed: true});

        const target = Neo.create(Component, {}),
              button = Neo.create(CollapseButton, {target, stateId: 'c'});

        button.onClick({});
        button.onClick({});
        await settle();
        assert.equal(target.hidden, false);
        button.destroy();
        target.destroy()
    })
});
