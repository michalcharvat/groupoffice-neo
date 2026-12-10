// Run from www/views/neo: ../../node_modules/.bin/mocha tests/ --grep calendarDayDecorators
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: client}          = await import('../src/jmap/Client.mjs');
const {default: ModuleRegistry}  = await import('../src/ModuleRegistry.mjs');
const {default: CalendarAdapter} = await import('../../../go/modules/community/calendar/views/neo/CalendarAdapter.mjs');

const module = {package: 'sf', name: 'openweather'},
      BASE   = 'https://go.example/',
      later  = () => {let resolve; const promise = new Promise(r => resolve = r); return {promise, resolve}},
      tick   = () => new Promise(r => setTimeout(r));

/**
 * An adapter without the calendar's providers: one provider whose load the test resolves
 */
function adapter(decorators) {
    const a = new CalendarAdapter();

    a.providers  = {};
    a.decorators = decorators.map(d => ({module, entities: [], ...d}));
    a.renders    = 0;
    a.onLoad     = () => a.renders++;

    return a
}

describe('calendarDayDecorators: CalendarAdapter', () => {
    let a;

    afterEach(() => a?.destroy());

    it('loads the shown range and shows the answer by day, the end exclusive', async () => {
        const ranges = [];

        a = adapter([{id: 'w', load: async range => (ranges.push(range), await tick(), {'2026-12-09': {icon: 'cloud', text: '3°', tooltip: 'Clouds'}})}]);
        await a.goto(new Date(2026, 11, 7), new Date(2026, 11, 14), {decorate: true});
        await tick();

        assert.deepEqual(ranges.map(r => [r.start.getDate(), r.end.getDate()]), [[7, 14]]);
        assert.deepEqual(a.decorations('2026-12-09'), [{id: 'w', icon: 'cloud', iconUrl: null, text: '3°', tooltip: 'Clouds'}]);
        assert.deepEqual(a.decorations('2026-12-10'), []);
        assert.equal(a.renders, 2, 'the providers, then the later decorator answer');
    });

    it('drops an older answer that arrives after a newer one', async () => {
        const first = later();

        a = adapter([{id: 'w', load: ({start}) => start.getDate() === 1 ? first.promise : {'2026-12-09': {text: 'new'}}}]);
        a.goto(new Date(2026, 11, 1), new Date(2026, 11, 8), {decorate: true});
        await a.goto(new Date(2026, 11, 7), new Date(2026, 11, 14), {decorate: true});
        await tick();
        first.resolve({'2026-12-09': {text: 'old'}});
        await tick();

        assert.equal(a.decorations('2026-12-09')[0].text, 'new');
    });

    it('redraws a decorator answer only after the providers loaded the period', async () => {
        const items = later();

        a = adapter([{id: 'w', load: async () => ({'2026-12-09': {text: 'x'}})}]);
        a.providers = {slow: {enabled: true, list: [], load: () => items.promise, *items() {}}};

        const goto = a.goto(new Date(2026, 11, 7), new Date(2026, 11, 14), {decorate: true});
        await tick();
        assert.equal(a.renders, 0, 'no redraw with the previous period\'s items');

        items.resolve([]);
        await goto;
        assert.equal(a.renders, 1);
        assert.equal(a.decorations('2026-12-09')[0].text, 'x');
    });

    it('a failing decorator shows nothing and does not stop the others or the providers', async () => {
        const warn = console.warn;
        console.warn = () => {};

        try {
            a = adapter([
                {id: 'bad',  load: async () => {throw new Error('down')}},
                {id: 'sync', load: () => {throw new Error('sync')}},
                {id: 'junk', load: async () => 'not a map'},
                {id: 'ok',   load: async () => ({'2026-12-09': {text: 'ok'}})}
            ]);
            await a.goto(new Date(2026, 11, 7), new Date(2026, 11, 14), {decorate: true});
            await tick();

            assert.deepEqual(a.decorations('2026-12-09').map(d => d.id), ['ok']);
            assert.ok(a.renders >= 1)
        } finally {
            console.warn = warn
        }
    });

    it('reloads a decorator when one of its entities changes, not on other changes', async () => {
        let loads = 0;

        a = adapter([{id: 'w', entities: ['SfOpenWeatherForecast'], load: async () => (loads++, {})}]);
        await a.goto(new Date(2026, 11, 7), new Date(2026, 11, 14), {decorate: true});
        await tick();

        client.fire('stateChange', {changed: ['Note']});
        await tick();
        assert.equal(loads, 1);

        client.fire('stateChange', {changed: ['SfOpenWeatherForecast']});
        await tick();
        assert.equal(loads, 2);
    });

    it('shows no answer of the previous period while the new one is on the way', async () => {
        const second = later();

        a = adapter([{id: 'w', load: ({start}) => start.getDate() === 7 ? {'2026-12-09': {text: 'week'}} : second.promise}]);
        await a.goto(new Date(2026, 11, 7), new Date(2026, 11, 14), {decorate: true});
        await tick();
        assert.equal(a.decorations('2026-12-09')[0]?.text, 'week');

        await a.goto(new Date(2026, 10, 30), new Date(2027, 0, 4), {decorate: true});
        assert.deepEqual(a.decorations('2026-12-09'), [], 'the week\'s answer in the month');

        second.resolve({'2026-12-09': {text: 'month'}});
        await tick();
        assert.equal(a.decorations('2026-12-09')[0]?.text, 'month');
    });

    it('loads nothing for a view without decorations (year, list, split)', async () => {
        let loads = 0;

        a = adapter([{id: 'w', entities: ['SfOpenWeatherForecast'], load: async () => (loads++, {'2026-12-09': {text: 'x'}})}]);
        await a.goto(new Date(2026, 0, 1), new Date(2027, 0, 1));
        client.fire('stateChange', {changed: ['SfOpenWeatherForecast']});
        await tick();

        assert.equal(loads, 0);
        assert.deepEqual(a.decorations('2026-12-09'), []);
    });

    it('leaves out malformed registrations; push reloads keep working', async () => {
        ModuleRegistry.register({package: 'sf', name: 'e2ebad1', calendarDayDecorators: {id: 'no array'}});
        ModuleRegistry.register({package: 'sf', name: 'e2ebad2', calendarDayDecorators: [null, {id: 'noload'}, {id: 'ok', entities: 'Forecast', load: async () => ({})}]});

        try {
            a = new CalendarAdapter();
            const mine = a.decorators.filter(d => d.module.name.startsWith('e2ebad'));

            assert.deepEqual(mine.map(d => [d.id, d.entities]), [['ok', []]]);

            let reloaded = 0;
            a.providers = {event: {enabled: true, watch: 'CalendarEvent', list: [], load: async () => (reloaded++, []), *items() {}}};
            await a.goto(new Date(2026, 11, 7), new Date(2026, 11, 14), {decorate: true});
            client.fire('stateChange', {changed: ['CalendarEvent', 'Forecast']});
            await tick();
            assert.equal(reloaded, 2)
        } finally {
            ModuleRegistry.unregister('e2ebad1');
            ModuleRegistry.unregister('e2ebad2')
        }
    });

    it('drops an answer that arrives after a switch to a view without decorations', async () => {
        const answer = later();

        a = adapter([{id: 'w', load: () => answer.promise}]);
        await a.goto(new Date(2026, 11, 7), new Date(2026, 11, 14), {decorate: true});
        await a.goto(new Date(2026, 0, 1), new Date(2027, 0, 1));
        const renders = a.renders;

        answer.resolve({'2026-12-09': {text: 'late'}});
        await tick();

        assert.equal(a.renders, renders, 'the year view is not drawn again');
        assert.deepEqual(a.decorations('2026-12-09'), []);
    });

    it('drops an answer that arrives after destroy', async () => {
        const answer = later();

        a = adapter([{id: 'w', load: () => answer.promise}]);
        await a.goto(new Date(2026, 11, 7), new Date(2026, 11, 14), {decorate: true});
        const renders = a.renders;

        a.destroy();
        answer.resolve({'2026-12-09': {text: 'late'}});
        await tick();

        assert.equal(a.renders, renders);
        assert.deepEqual(a.decorations('2026-12-09'), []);
    });
});

describe('calendarDayDecorators: CalendarAdapter.moduleFileUrl', () => {
    const url = u => CalendarAdapter.moduleFileUrl(module, u, BASE);

    it('takes a file in the module\'s own views, relative or absolute', () => {
        assert.equal(url('go/modules/sf/openweather/views/extjs3/themes/default/icons/01d@2x.png'),
            'https://go.example/go/modules/sf/openweather/views/extjs3/themes/default/icons/01d@2x.png');
        assert.equal(url('https://go.example/go/modules/sf/openweather/views/neo/a.svg'), 'https://go.example/go/modules/sf/openweather/views/neo/a.svg');
    });

    it('refuses other origins, other modules, a way out and encoded slashes', () => {
        for (const u of [
            'https://evil.example/go/modules/sf/openweather/views/a.png',
            '//evil.example/go/modules/sf/openweather/views/a.png',
            'go/modules/sf/other/views/a.png',
            'go/modules/sf/openweather/views/../../../../../api/download.php',
            'go/modules/sf/openweather/views/%2e%2e/%2e%2e/x.png',
            'go/modules/sf/openweather/views/a%2F..%2F..%2Fx.png',
            'go/modules/sf/openweather/viewsX/a.png',
            'javascript:alert(1)',
            'data:image/svg+xml,<svg/>',
            '',
            42
        ]) {
            assert.equal(url(u), null, String(u))
        }
    });

    it('takes a file of a module without a package from modules/<folder>/views', () => {
        for (const pkg of ['legacy', null]) {
            const legacy = u => CalendarAdapter.moduleFileUrl({package: pkg, name: 'email'}, u, BASE);

            assert.equal(legacy('modules/email/views/extjs3/a.png'), 'https://go.example/modules/email/views/extjs3/a.png');
            assert.equal(legacy('go/modules/legacy/email/views/a.png'), null);
            assert.equal(legacy('modules/other/views/a.png'), null);
        }
    });
});
