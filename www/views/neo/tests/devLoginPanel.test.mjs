// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
// community/dev: the login step of its dummy secondary authenticator (DummyLoginPanel). An e2e test would need the
// authenticator registered on the server (dev Module.php has it commented out) and the App worker's auth.php calls
// cannot be intercepted, so the client half is tested here: the step is found by its id and asks for the code.
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: ModuleRegistry} = await import('../src/ModuleRegistry.mjs');

await import('../../../go/modules/community/dev/views/neo/Index.mjs');

describe('community/dev dummy login step', () => {
    it('is the login panel of the authenticator "dummy", not named "dev" (the neo playground)', async () => {
        const loader = ModuleRegistry.getLoginPanel('dummy');

        assert.equal(typeof loader, 'function');
        assert.equal((await loader()).default.prototype.className, 'GO.community.dev.view.DummyLoginPanel');
        assert.equal(ModuleRegistry.get('community-dev')?.capability, 'go:community:dev')
    });

    it('explains the code and asks for it in a required field named "code" (the authenticator\'s data)', async () => {
        const {default: DummyLoginPanel} = await ModuleRegistry.getLoginPanel('dummy')(),
              [text, code] = DummyLoginPanel.prototype.createFields();

        assert.equal(text.text, "Enter 'dummy' to pass.");
        assert.equal(code.name, 'code');
        assert.equal(code.required, true);
        assert.equal(code.autoComplete, 'off')
    });
});
