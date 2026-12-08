// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
// files "Open with": each handler's own icon (modules/files/views/neo/fileHandlers.mjs)
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: ModuleRegistry} = await import('../src/ModuleRegistry.mjs'),
      {DEFAULT_ICON, handlerIcon, runHandler} = await import('../../../modules/files/views/neo/fileHandlers.mjs');

describe('files handler icons (classic getIconCls())', () => {
    const calls = [];

    before(() => ModuleRegistry.register({package: 'fhtest', name: 'fhtest', fileHandlers: {
        'fhtest\\Plain': ({file}) => calls.push(`plain ${file.id}`),
        'fhtest\\Play' : {icon: 'play_arrow', handler: ({file}) => calls.push(`play ${file.id}`)}
    }}));
    after(() => ModuleRegistry.unregister('fhtest'));

    it('a module handler gives its icon, one without keeps the default', () => {
        assert.equal(handlerIcon({cls: 'fhtest\\Play'}), 'play_arrow');
        assert.equal(handlerIcon({cls: 'fhtest\\Plain'}), DEFAULT_ICON);
        assert.equal(handlerIcon({cls: 'unknown\\Handler'}), DEFAULT_ICON);
        assert.equal(handlerIcon(null), DEFAULT_ICON)
    });

    it('built-in handlers have their own icons', () => {
        assert.equal(handlerIcon({cls: 'GO\\Files\\Filehandler\\Download'}), 'download');
        assert.equal(handlerIcon({cls: 'GO\\Files\\Filehandler\\ImageViewer'}), 'image')
    });

    it('runs both registration forms', () => {
        runHandler({cls: 'fhtest\\Plain'}, {id: 1}, {});
        runHandler({cls: 'fhtest\\Play'}, {id: 2}, {});
        assert.deepEqual(calls, ['plain 1', 'play 2'])
    });
});
