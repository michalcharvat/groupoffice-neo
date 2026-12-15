// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: SignatureField, isSigned, signatureImage} = await import('../src/form/SignatureField.mjs');
const {default: SignatureDialog} = await import('../src/form/SignatureDialog.mjs');
const {scaleStrokes} = await import('../src/main/addon/signatureStrokes.mjs');

const PNG    = 'data:image/png;base64,iVBORw0KGgo=',
      STROKE = [{penColor: 'black', points: [{x: 1, y: 2, time: 1, pressure: .5}]}],
      tick   = () => new Promise(resolve => setTimeout(resolve, 0));

describe('signature helpers', () => {
    it('scaleStrokes scales x and y on their own, line widths and times with x', () => {
        const [stroke] = scaleStrokes([{penColor: 'black', dotSize: 2, minWidth: 1, maxWidth: 3,
            points: [{x: 10, y: 20, time: 1, pressure: .5}]}], 2, .5);

        assert.deepEqual(stroke, {penColor: 'black', dotSize: 4, minWidth: 2, maxWidth: 6, points: [{x: 20, y: 10, time: 2, pressure: .5}]});
        // a pad's own default widths (undefined) stay
        assert.equal(scaleStrokes([{points: []}], 2, 2)[0].minWidth, undefined)
    });

    it('signatureImage takes a PNG data URL only', () => {
        assert.equal(signatureImage({image: PNG}), PNG);
        assert.equal(signatureImage({image: 'data:image/svg+xml;base64,PHN2Zz4='}), null);
        assert.equal(signatureImage({image: 'javascript:alert(1)'}), null);
        assert.equal(signatureImage({image: PNG + '"onerror="x'}), null);
        assert.equal(signatureImage(null), null)
    });

    it('isSigned: strokes or an image', () => {
        assert.equal(isSigned({image: null, data: STROKE}), true);
        assert.equal(isSigned({image: PNG, data: []}), true);
        assert.equal(isSigned({image: null, data: []}), false);
        assert.equal(isSigned(null), false);
        assert.equal(isSigned('x'), false)
    });
});

/**
 * A fake main thread addon that records its calls
 */
function fakeAddon() {
    const calls = [],
          rec   = name => async args => {calls.push([name, args]); return true};

    return {calls, createInstance: rec('createInstance'), setValue: rec('setValue'), setReadOnly: rec('setReadOnly'), clear: rec('clear'), destroyInstance: rec('destroyInstance'), setOptions: rec('setOptions')}
}

describe('GO.form.SignatureField', () => {
    let addon, importAddon, fields = [];

    beforeEach(() => {
        addon = fakeAddon();
        Neo.ns('GO.main.addon', true).SignaturePad = addon;
        importAddon = Neo.Main.importAddon;
        Neo.Main.importAddon = async () => {}
    });

    afterEach(() => {
        Neo.Main.importAddon = importAddon;
        fields.forEach(f => f.isDestroyed || f.destroy());
        fields = []
    });

    function create(config) {
        const field = Neo.create(SignatureField, {appName: 'test', windowId: 1, name: 'sig', ...config});
        fields.push(field);
        return field
    }

    async function mounted(config) {
        const field = create(config);
        field.mounted = true;
        await tick();
        return field
    }

    it('creates the pad with the value, the image and the core library', async () => {
        const value = {image: PNG, data: []},
              field = await mounted({value}),
              [name, args] = addon.calls[0];

        assert.equal(name, 'createInstance');
        assert.deepEqual(args.value, value);
        assert.equal(args.image, PNG);
        assert.match(args.libraryUrl, /views\/neo\/lib\/signature_pad\/signature_pad\.min\.js/);
        assert.equal(args.id, field.id)
    });

    it('a stroke from the pad becomes the value, fires a user change and is not sent back', async () => {
        const field   = await mounted({}),
              token   = addon.calls[0][1].token,
              changes = [];

        field.on('userChange', data => changes.push(data.value));
        addon.calls.length = 0;
        field.onSignatureChange({id: field.id, token, value: {image: PNG, data: STROKE}});

        assert.deepEqual(field.value, {image: PNG, data: STROKE});
        assert.deepEqual(changes, [{image: PNG, data: STROKE}]);
        assert.equal(addon.calls.some(([n]) => n === 'setValue'), false);
        assert.equal(field.isEmpty(), false)
    });

    it('a value set from code is drawn on the pad', async () => {
        const field = await mounted({});

        field.value = {image: null, data: STROKE};
        assert.deepEqual(addon.calls.at(-1), ['setValue', {id: field.id, value: {image: null, data: STROKE}, image: null, windowId: 1}])
    });

    it('ignores strokes while read only, of another field and of an older pad', async () => {
        const field = await mounted({readOnly: true}),
              token = addon.calls[0][1].token;

        field.onSignatureChange({id: field.id, token, value: {image: PNG, data: STROKE}});
        field.readOnly = false;
        field.onSignatureChange({id: 'other', token, value: {image: PNG, data: STROKE}});
        field.onSignatureChange({id: field.id, token: token - 1, value: {image: PNG, data: STROKE}});
        assert.equal(field.value, null)
    });

    it('Clear removes a signature as a change; clearing an empty pad is none', async () => {
        const field   = await mounted({value: {image: PNG, data: STROKE}}),
              changes = [];

        field.on('userChange', data => changes.push(data.value));
        field.clear();
        assert.equal(field.value, null);
        assert.deepEqual(changes, [null]);
        assert.equal(addon.calls.filter(([n]) => n === 'clear').length, 1);

        field.clear();
        assert.equal(changes.length, 1)
    });

    it('a required field needs a signature', () => {
        const field = create({required: true});

        assert.equal(field.validate(), false);
        field.value = {image: null, data: STROKE};
        assert.equal(field.validate(), true)
    });

    it('a pad created after the field was unmounted is removed with its own token', async () => {
        let release;
        Neo.Main.importAddon = () => new Promise(resolve => release = resolve);

        const field = create({});
        field.mounted = true;
        await tick();
        field.mounted = false;
        release();
        await tick();

        assert.equal(addon.calls.some(([n]) => n === 'createInstance'), false)
    });

    it('without a size or pen colour the pad keeps its defaults', async () => {
        const field = await mounted({}),
              args  = addon.calls[0][1];

        assert.equal(args.penColor, null);
        assert.equal(args.imageWidth, null);
        assert.equal(args.imageHeight, null);
        assert.equal(field.style.maxWidth ?? null, null);
        assert.deepEqual(field.areaNode.style, {})
    });

    it('a size shapes the pad and fixes the PNG size, with the pen colour and the background', async () => {
        const field = await mounted({padWidth: 600, padHeight: 200, penColor: '#1a237e', padBackground: '#fff'}),
              args  = addon.calls[0][1];

        assert.equal(args.penColor, '#1a237e');
        assert.equal(args.imageWidth, 600);
        assert.equal(args.imageHeight, 200);
        assert.equal(field.style.maxWidth, '600px');
        assert.equal(field.vdom.style.maxWidth, '600px');
        assert.deepEqual(field.areaNode.style, {aspectRatio: '600 / 200', height: 'auto', backgroundColor: '#fff'})
    });

    it("without a size the caller's own max width stays", async () => {
        const field = await mounted({style: {maxWidth: '250px'}});

        assert.equal(field.style.maxWidth, '250px');
        field.padWidth  = 600;
        field.padHeight = 200;
        assert.equal(field.style.maxWidth, '600px');
        field.padHeight = null;
        assert.equal(field.style.maxWidth, '250px')
    });

    it('one side alone sets no size', async () => {
        const field = await mounted({padWidth: 600}),
              args  = addon.calls[0][1];

        assert.equal(args.imageWidth, null);
        assert.equal(field.style.maxWidth ?? null, null)
    });

    it('changing the colour or the size reaches the pad; removing the size restores the default', async () => {
        const field = await mounted({padWidth: 600, padHeight: 200});

        addon.calls.length = 0;
        field.penColor = 'red';
        assert.deepEqual(addon.calls.at(-1), ['setOptions', {id: field.id, penColor: 'red', imageWidth: 600, imageHeight: 200, windowId: 1}]);

        field.padHeight = null;
        assert.deepEqual(addon.calls.at(-1), ['setOptions', {id: field.id, penColor: 'red', imageWidth: null, imageHeight: null, windowId: 1}]);
        assert.equal(field.style.maxWidth, null);
        assert.equal(field.vdom.style.maxWidth ?? null, null);
        assert.deepEqual(field.areaNode.style, {})
    });

    it('options changed while the pad is being created are sent after it', async () => {
        let release;
        const createInstance = addon.createInstance;
        addon.createInstance = args => new Promise(resolve => release = () => resolve(createInstance(args)));

        const field = create({});
        field.mounted = true;
        await tick();
        field.penColor = 'green';
        assert.equal(addon.calls.some(([n]) => n === 'setOptions'), false);
        release();
        await tick();

        assert.equal(addon.calls[0][1].penColor, null);
        assert.deepEqual(addon.calls.at(-1), ['setOptions', {id: field.id, penColor: 'green', imageWidth: null, imageHeight: null, windowId: 1}])
    });

    it('unmount removes the pad of this mount only', async () => {
        const field = await mounted({}),
              token = addon.calls[0][1].token;

        field.mounted = false;
        assert.deepEqual(addon.calls.at(-1), ['destroyInstance', {id: field.id, token, windowId: 1}])
    });
});

describe('GO.form.SignatureDialog', () => {
    const create = Neo.create;
    let dialogs, importAddon;

    beforeEach(() => {
        dialogs = [];
        Neo.ns('GO.main.addon', true).SignaturePad = fakeAddon();
        importAddon = Neo.Main.importAddon;
        Neo.Main.importAddon = async () => {};
        Neo.create = (...args) => {
            const c = create.apply(Neo, args);
            c?.className === 'GO.form.SignatureDialog' && dialogs.push(c);
            return c
        }
    });

    afterEach(() => {
        Neo.create = create;
        Neo.Main.importAddon = importAddon
    });

    const confirm = () => {
        const button = dialogs.at(-1).down({ntype: 'button', text: 'Confirm'});
        button.handler.call(button)
    };

    it('names the signer in the title and starts without the mask, with the given signature', () => {
        SignatureDialog.sign({appName: 'test', name: 'J. Smith', value: {image: PNG, data: STROKE}});

        const dialog = dialogs.at(-1),
              field  = dialog.getReference('signature');

        assert.equal(dialog.title, 'Provide Signature for J. Smith');
        assert.equal(field.masked, false);
        assert.deepEqual(field.value, {image: PNG, data: STROKE});
        dialog.close()
    });

    it('Confirm resolves the drawn signature', async () => {
        const p = SignatureDialog.sign({appName: 'test'});

        assert.equal(dialogs.at(-1).title, 'Provide Signature');
        dialogs.at(-1).getReference('signature').value = {image: PNG, data: STROKE};
        confirm();
        assert.deepEqual(await p, {image: PNG, data: STROKE})
    });

    it('Confirm on an empty pad resolves an empty signature, closing resolves null', async () => {
        let p = SignatureDialog.sign({appName: 'test', value: {image: PNG, data: STROKE}});

        dialogs.at(-1).getReference('signature').clear();
        confirm();
        assert.deepEqual(await p, {image: null, data: []});

        p = SignatureDialog.sign({appName: 'test'});
        dialogs.at(-1).close();
        assert.equal(await p, null)
    });

    it('Confirm passes no image but a PNG data URL', async () => {
        const p = SignatureDialog.sign({appName: 'test', value: {image: 'https://example.org/x.png', data: []}});

        confirm();
        assert.deepEqual(await p, {image: null, data: []})
    });

    it('destroying the dialog without closing it resolves null', async () => {
        const p = SignatureDialog.sign({appName: 'test'});

        dialogs.at(-1).destroy();
        assert.equal(await p, null)
    });
});
