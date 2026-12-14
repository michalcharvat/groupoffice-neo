// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';
import Store from '../node_modules/neo.mjs/src/data/Store.mjs';
import {setDataAndFireLoad} from '../src/data/setData.mjs';

setup({appConfig: {name: 'test'}});

const {default: TableTitle} = await import('../src/component/TableTitle.mjs');

const newStore = () => Neo.create(Store, {keyProperty: 'id', model: {fields: [{name: 'id', type: 'Number'}]}});

describe('GO.component.TableTitle', () => {
    it('shows the total of its store after each load, also 0, and lets go of it', () => {
        const store = newStore(),
              other = newStore(),
              title = Neo.create(TableTitle, {title: 'Tasks', store});

        assert.equal(title.subtitle, '', 'nothing before the first load');
        setDataAndFireLoad(store, [{id: 1}, {id: 2}]);
        assert.equal(title.subtitle, '2 items');
        setDataAndFireLoad(store, []);
        assert.equal(title.subtitle, '0 items', 'GOUI shows 0 too');

        // the count of the old store goes; the unloaded new one counts after its load
        title.store = other;
        assert.equal(title.subtitle, '');
        title.subtitle = 'kept';
        ['load', 'loadMore', 'filter'].forEach(name => store.fire(name, {}));
        assert.equal(title.subtitle, 'kept', 'the old store is unbound');
        setDataAndFireLoad(other, [{id: 1}]);
        assert.equal(title.subtitle, '1 items');

        // a destroyed title leaves no listener on its store
        // neo keeps the handlers under a private symbol
        const events    = () => Object.getOwnPropertySymbols(other).map(key => other[key]).find(map => map?.load) || {},
              listening = () => ['load', 'loadMore', 'filter'].reduce((n, name) => n + (events()[name]?.filter(cfg => cfg.scope === title).length || 0), 0),
              before    = listening();
        title.destroy();
        assert.equal(before, 3);
        assert.equal(listening(), 0);
        store.destroy();
        other.destroy()
    });

    it('countEntityText: a word after the number or a function', () => {
        const title = Neo.create(TableTitle, {countEntityText: 'tasks'});

        assert.equal(title.getCountText(3), '3 tasks');
        title.countEntityText = count => count === 1 ? '1 task' : `${count} tasks`;
        assert.equal(title.getCountText(1), '1 task');
        title.destroy()
    });
});
