// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
// GO.chart.Chart loads canvasjs.min.js of sf/canvasjs only while that module is installed (core must not request
// another module's files when it is missing).
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});
globalThis.location ??= new URL('http://localhost/views/neo/');

const {default: client} = await import('../src/jmap/Client.mjs');
const {default: Chart}  = await import('../src/chart/Chart.mjs');

describe('GO.chart.Chart without sf/canvasjs', () => {
    let session, importAddon, imported;

    beforeEach(() => {
        session  = client.session;
        imported = [];
        Neo.Main ??= {};
        importAddon = Neo.Main.importAddon;
        // stops the parent createChart() right after it asked for the addon
        Neo.Main.importAddon = async opts => {
            imported.push(opts.name);
            throw new Error('stop')
        }
    });

    afterEach(() => {
        client.session = session;
        Neo.Main.importAddon = importAddon
    });

    const create = () => Neo.create(Chart, {appName: 'test'});

    it('requests nothing and shows a message when sf/canvasjs is not installed', async () => {
        client.session = {installedModules: ['go:community:notes']};
        const chart  = create(),
              logged = [],
              {warn, error} = console;

        console.warn = console.error = (...args) => logged.push(args);

        try {
            await chart.createChart()
        } finally {
            Object.assign(console, {warn, error})
        }

        assert.deepEqual(imported, []);
        assert.deepEqual(logged, []);
        assert.equal(chart.vdom.cn.at(-1).cls[0], 'go-empty');
        chart.destroy()
    });

    it('loads the addon when sf/canvasjs is installed', async () => {
        client.session = {installedModules: ['go:sf:canvasjs']};
        const chart = create();
        // the stubbed addon import fails on purpose
        chart.handleLoadError = () => {};

        await chart.createChart();

        assert.equal(imported.length, 1);
        chart.destroy()
    });
});
