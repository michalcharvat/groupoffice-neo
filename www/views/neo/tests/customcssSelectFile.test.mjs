// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: client}         = await import('../src/jmap/Client.mjs'),
      {default: ModuleRegistry} = await import('../src/ModuleRegistry.mjs'),
      {default: CustomCssMain}  = await import('../../../modules/customcss/views/neo/view/CustomCssMain.mjs');

// customcss "Select file" (ExtJS GO.files.createSelectFileBrowser()): the files module's picker at the customcss
// folder, the download URL inserted at the cursor of the CSS
describe('GO.customcss.view.CustomCssMain Select file', () => {
    const legacy        = client.legacy,
          getAttributes = Neo.main.DomAccess.getAttributes;
    let picked, pickConfig, selection;

    beforeEach(() => {
        picked     = {id: 4711, name: 'logo.png'};
        pickConfig = null;
        selection  = {selectionStart: 18, selectionEnd: 18};
        client.legacy = async () => ({data: {css: 'a {background:url();}', javascript: '', filesFolderId: 12}});
        Neo.main.DomAccess.getAttributes = async () => selection;
        ModuleRegistry.register({name: 'customcssfilestest', selectFile: async config => (pickConfig = config, picked)})
    });

    afterEach(() => {
        client.legacy = legacy;
        Neo.main.DomAccess.getAttributes = getAttributes;
        ModuleRegistry.unregister('customcssfilestest')
    });

    const view = async () => {
        const main = Neo.create(CustomCssMain, {appName: 'test', windowId: 1});

        // the loaded CSS would overwrite an inserted URL, and the folder is not known yet
        assert.equal(main.getReference('selectFileButton').disabled, true);
        await main.load();
        assert.equal(main.getReference('selectFileButton').disabled, false);
        return main
    };

    it('opens the picker at the customcss folder and inserts the download URL at the cursor', async () => {
        const main  = await view(),
              field = await main.getField('css');

        assert.equal(main.getReference('selectFileButton').hidden, false);
        await main.selectFile();

        assert.equal(pickConfig.folderId, 12);
        // no security_token: the URL is stored in the style sheet
        assert.equal(field.value, 'a {background:url(/index.php?r=files/file/download&id=4711);}');
        main.destroy()
    });

    it('replaces a selection, appends without a known cursor, counts CRLF as the textarea, and leaves the CSS alone when cancelled', async () => {
        const main  = await view(),
              field = await main.getField('css');

        selection = {selectionStart: 2, selectionEnd: 19};
        await main.selectFile();
        assert.equal(field.value, 'a /index.php?r=files/file/download&id=4711;}');

        selection = {};
        field.value = 'x';
        await main.selectFile();
        assert.equal(field.value, 'x/index.php?r=files/file/download&id=4711');

        // the textarea counts CRLF as one character
        field.value = 'a\r\nb';
        selection = {selectionStart: 2, selectionEnd: 2};
        await main.selectFile();
        assert.equal(field.value, 'a\n/index.php?r=files/file/download&id=4711b');

        field.value = 'x/index.php?r=files/file/download&id=4711';
        picked = null;
        await main.selectFile();
        assert.equal(field.value, 'x/index.php?r=files/file/download&id=4711');
        main.destroy()
    });

    it('hides the button without the files module', async () => {
        ModuleRegistry.unregister('customcssfilestest');

        const main = await view();

        assert.equal(main.getReference('selectFileButton').hidden, true);
        main.destroy()
    });
});
