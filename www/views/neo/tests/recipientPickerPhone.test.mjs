// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
// GO.view.RecipientPicker on a phone: a tap ticks / unticks (singleSelect picks), the ticks of every tab add together
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: RecipientPicker} = await import('../src/view/RecipientPicker.mjs'),
      {default: client}          = await import('../src/jmap/Client.mjs'),
      P                          = RecipientPicker.prototype;

/**
 * The picker's state without its components: methods of the prototype on a plain object
 */
function picker(config = {}) {
    const addSelected = {text: ''};

    return {
        picked           : {},
        isPhone          : true,
        singleSelect     : false,
        synced           : [],
        getReference     : name => name === 'addSelected' ? addSelected : null,
        syncPicked(key) {this.synced.push(key)},
        updateAddSelected: P.updateAddSelected,
        finish(recipients) {this.finished = recipients},
        addSelected,
        ...config
    }
}

const ann  = {id: 1, name: 'Ann', email: 'ann@example.com', avatarId: null},
      bob  = {id: 7, name: 'Bob', emailAddresses: [{email: 'bob@example.com'}], isOrganization: false};

describe('GO.view.RecipientPicker phone picks', () => {
    it('a tap ticks, a second tap unticks; the button counts the ticks of every tab', () => {
        const me = picker();

        P.onPhoneTap.call(me, 'User', ann);
        P.onPhoneTap.call(me, 'Contact', bob);
        assert.equal(me.addSelected.text, 'Add selected (2)');
        assert.deepEqual(me.synced, ['User', 'Contact']);

        P.onPhoneTap.call(me, 'User', ann);
        assert.equal(me.addSelected.text, 'Add selected (1)');
        assert.equal(me.picked.User.size, 0);
        assert.equal(me.finished, undefined)
    });

    it('the tile shows a tick instead of the avatar once picked', () => {
        const me = picker();

        assert.deepEqual(P.phoneTile.call(me, 'User', ann), {leading: {name: 'Ann', blobId: null}, title: 'Ann', subtitle: 'ann@example.com'});
        P.onPhoneTap.call(me, 'User', ann);
        assert.equal(P.phoneTile.call(me, 'User', ann).leading, 'check_circle');
        assert.equal(P.phoneTile.call(me, 'Contact', bob).subtitle, 'bob@example.com')
    });

    it('singleSelect: a tap picks that person at once', () => {
        const me = picker({singleSelect: true});

        P.onPhoneTap.call(me, 'Contact', bob);
        assert.deepEqual(me.finished, [{entity: 'Contact', id: '7', name: 'Bob', email: 'bob@example.com', avatarId: null}])
    });

    it('"Add selected" adds the ticked people of all tabs; nothing ticked adds nothing', async () => {
        const me = picker();

        await P.addPicked.call(me);
        assert.equal(me.finished, undefined);

        P.onPhoneTap.call(me, 'User', ann);
        P.onPhoneTap.call(me, 'Contact', bob);
        await P.addPicked.call(me);
        assert.deepEqual(me.finished.map(r => `${r.entity}:${r.id}:${r.email}`), ['User:1:ann@example.com', 'Contact:7:bob@example.com'])
    });

    it('a ticked contact list adds its members', async () => {
        const me = picker(), call = client.call, get = client.get;

        client.call = async (method, args) => (assert.equal(method, 'Contact/query'), assert.deepEqual(args.filter.addressListId, ['3']), {ids: ['7', '7']});
        client.get  = async (entity, ids) => (assert.deepEqual(ids, ['7']), [bob]);

        try {
            P.onPhoneTap.call(me, 'ContactList', {id: '3', name: 'List'});
            await P.addPicked.call(me);
            assert.deepEqual(me.finished.map(r => `${r.entity}:${r.id}`), ['Contact:7'])
        } finally {
            client.call = call;
            client.get  = get
        }
    });

    it('desktop "Add selected" adds the grid selection of the shown tab, not phone picks', async () => {
        const grid = {getSelectedRecords: () => [bob]},
              me   = picker({isPhone: false, activeSource: 'Contact', getReference: name => name === 'grid-Contact' ? grid : {text: ''}});

        me.picked.User = new Map([['1', ann]]);
        await P.addSelected.call(me);
        assert.deepEqual(me.finished.map(r => `${r.entity}:${r.id}`), ['Contact:7'])
    });

    it('the desktop button keeps its text', () => {
        const me = picker({isPhone: false});

        P.onPhoneTap.call(me, 'User', ann);
        assert.equal(me.addSelected.text, 'Add selected')
    })
});
