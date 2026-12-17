// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: CsvMappingDialog} = await import('../src/import/CsvMappingDialog.mjs'),
      {default: TextPrompt}       = await import('../src/view/TextPrompt.mjs'),
      {default: client}           = await import('../src/jmap/Client.mjs');

const proto = CsvMappingDialog.prototype;

/**
 * A dialog with a chosen profile 7 "Old", as setProfile() leaves it
 */
function dialog() {
    const refs = {
        profile      : {value: '7', getSubmitValue() {return this.value}},
        copyProfile  : {disabled: false},
        deleteProfile: {disabled: false},
        saveName     : {value: 'Old'},
        updateBy     : {getSubmitValue: () => 'none'},
        mapping      : {getMapping: () => ({name: {csvIndex: 0}})},
        importButton : {disabled: false}
    };

    return {
        refs, appName: 'test', profileRequest: 0, entity: 'Contact', blobId: 'b1', fileName: 'f.csv', values: {},
        getReference: name => refs[name],
        setProfile  : proto.setProfile,
        setStatus() {}, fire() {}, close() {}
    }
}

describe('GO.import.CsvMappingDialog Copy as…', () => {
    const ask = TextPrompt.ask, call = client.call, get = client.get;

    afterEach(() => {
        TextPrompt.ask = ask;
        client.call    = call;
        client.get     = get
    });

    it('asks a name, then the import saves a new profile (no mappingId) under it', async () => {
        const me = dialog();
        let asked, sent;

        TextPrompt.ask = async config => (asked = config, 'Copy');
        client.call    = async (method, params) => (sent = {method, params}, {});

        await proto.copyProfile.call(me);

        assert.equal(asked.title, 'Copy profile as');
        assert.equal(asked.value, 'Old');
        assert.equal(me.refs.profile.value, null);
        assert.equal(me.refs.copyProfile.disabled, true);
        assert.equal(me.refs.deleteProfile.disabled, true);
        assert.equal(me.refs.saveName.value, 'Copy');

        await proto.doImport.call(me);

        assert.equal(sent.method, 'Contact/import');
        assert.equal(sent.params.mappingId, null);
        assert.equal(sent.params.saveName, 'Copy')
    });

    it('a profile answer arriving after Copy as… does not bring the chosen profile back', async () => {
        const me = dialog();
        let answer, name;

        // profile 8 picked, its mapping still on the way
        client.call    = () => new Promise(resolve => answer = resolve);
        const loading  = proto.loadProfile.call(me, '8');
        assert.equal(me.refs.copyProfile.disabled, true, 'not copied before its mapping is here');

        TextPrompt.ask = async () => 'Copy';
        await proto.copyProfile.call(me);
        answer({columnMapping: {}});
        await loading;

        assert.equal(me.refs.profile.value, null);
        assert.equal(me.refs.saveName.value, 'Copy');

        // the name of a chosen profile still on the way
        client.get = () => new Promise(resolve => name = resolve);
        const naming = proto.setProfile.call(me, '7');
        await proto.copyProfile.call(me);
        name([{id: '7', name: 'Old'}]);
        await naming;

        assert.equal(me.refs.profile.value, null);
        assert.equal(me.refs.saveName.value, 'Copy')
    });

    it('cancelled: the chosen profile stays', async () => {
        const me = dialog();

        TextPrompt.ask = async () => null;
        await proto.copyProfile.call(me);

        assert.equal(me.refs.profile.value, '7');
        assert.equal(me.refs.saveName.value, 'Old')
    });
});
