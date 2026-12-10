// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
// neo.mjs 14.1 refuses on Neo.create() a class field named like a config of the class
// (Base#assertFieldsShadowNoConfig): GO.modules.GroupRights' `module` field broke the module permissions dialog.
import assert from 'node:assert/strict';
import {readdirSync, readFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const root = dirname(dirname(fileURLToPath(import.meta.url))),
      www  = join(root, '..', '..'),
      // main: main thread code; importing it here breaks other tests of this process (PdfViewer, submitOnEnter)
      skip = new Set(['node_modules', 'dist', 'resources', 'e2e', 'tests', 'test', 'main', 'addon']);

/** every .mjs below dir that registers a class */
function classFiles(dir) {
    return readdirSync(dir, {withFileTypes: true}).flatMap(e => {
        const path = join(dir, e.name);
        if (e.isDirectory()) return skip.has(e.name) ? [] : classFiles(path);
        return e.name.endsWith('.mjs') && readFileSync(path, 'utf8').includes('Neo.setupClass(') ? [path] : []
    })
}

/** views/neo folders of the modules in this checkout */
function moduleViews(dir, depth = 0) {
    return readdirSync(dir, {withFileTypes: true}).flatMap(e => {
        if (!(e.isDirectory() || e.isSymbolicLink()) || e.name === 'node_modules' || e.name.startsWith('.')) return [];
        const path = join(dir, e.name);
        if (e.name === 'neo' && dir.endsWith('views')) return [path];
        return depth < 4 ? moduleViews(path, depth + 1) : []
    })
}

const files = [join(root, 'src'), join(root, 'apps'), ...moduleViews(join(www, 'go', 'modules')), ...moduleViews(join(www, 'modules'))]
    .flatMap(classFiles);

// every class a file registers, not only its default export (Neo.setupClass returns the class)
const classes = [], setupClass = Neo.setupClass;
Neo.setupClass = cls => (classes.push(cls), setupClass.call(Neo, cls));

describe('class fields', () => {
    after(() => Neo.setupClass = setupClass);

    it('no GO class has a field named like one of its configs', async function() {
        this.timeout(60000);
        const failed = [], unloadable = [];

        for (const file of files) {
            // a singleton is created on import: a shadowing field of one throws here
            // a file another test imported already is cached: setupClass does not run again, take its exports
            const exports = await import(pathToFileURL(file).href).catch(e => (unloadable.push(`${file}: ${e.message.split('\n')[0]}`), {}));
            Object.values(exports).forEach(cls => typeof cls === 'function' && !classes.includes(cls) && classes.push(cls))
        }

        // and every class registered under GO.* (Neo.setupClass puts it there), also one of a cached file it does not export
        (function walk(ns, seen = new Set()) {
            if (!ns || typeof ns !== 'object' && typeof ns !== 'function' || seen.has(ns)) return;
            seen.add(ns);
            typeof ns === 'function' && ns.config && !classes.includes(ns) && classes.push(ns);
            Object.keys(ns).forEach(key => /^[A-Za-z]/.test(key) && walk(ns[key], seen))
        })(Neo.ns('GO'));

        const own = classes.filter(cls => cls.config && !String(cls.config.className).startsWith('Neo.'));
        own.forEach(cls => {
            try {
                new cls().assertFieldsShadowNoConfig()
            } catch (e) {
                failed.push(e.message.split('\n')[0])
            }
        });

        assert.ok(own.length > 100, 'found the classes');
        assert.deepEqual(unloadable, []);
        assert.deepEqual(failed, [])
    })
});
