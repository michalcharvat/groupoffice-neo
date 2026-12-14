// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: Panel}             = await import('../src/detail/Panel.mjs'),
      {default: CreateModifyPanel} = await import('../src/detail/CreateModifyPanel.mjs'),
      {default: ScrollToTopButton} = await import('../src/detail/ScrollToTopButton.mjs'),
      {default: client}            = await import('../src/jmap/Client.mjs'),
      {default: customFields}      = await import('../src/customfields/customFields.mjs'),
      {addCustomFieldsTo}          = await import('../src/customfields/form.mjs'),
      {getType}                    = await import('../src/customfields/types.mjs'),
      {copyValueHtml}              = await import('../src/clipboard.mjs');

describe('GO.detail.CreateModifyPanel', () => {
    const get = client.get;

    afterEach(() => client.get = get);

    function fakeCard() {
        const card = {html: null, setHtml: html => card.html = html};
        card.setRecord = CreateModifyPanel.prototype.setRecord.bind(card);
        return card
    }

    it('shows who created and modified the record, with the users from Principal', async () => {
        const card = fakeCard();
        let asked = null;

        client.get = async (entity, ids) => {
            asked = {entity, ids};
            return [{id: 1, name: 'Ann <b>', avatarId: ''}, {id: 2, name: 'Bob', avatarId: ''}]
        };

        await card.setRecord({id: 5, createdBy: 1, modifiedBy: 2, createdAt: '2026-11-01T10:00:00Z', modifiedAt: '2026-11-02T10:00:00Z'});

        assert.deepEqual(asked, {entity: 'Principal', ids: ['1', '2']});
        assert.match(card.html, /<label>Created<\/label>/);
        assert.match(card.html, /<label>Modified<\/label>/);
        // classic 26: the name only as the avatar's tooltip, the date as value, the caption under it
        assert.match(card.html, /title="Ann &lt;b&gt;"/);
        assert.match(card.html, /title="Bob"/);
        assert.doesNotMatch(card.html, />Ann &lt;b&gt;</, 'no visible name');
        assert.match(card.html, /go-detail-avatar-row"><span class="go-avatar"[^>]*>AB<\/span><span>[^<]+<\/span><label>Created<\/label>/)
    });

    it('takes legacy user_id / ctime, hides without a record, and a later record wins', async () => {
        const card = fakeCard();
        let release;

        client.get = () => new Promise(resolve => release = () => resolve([{id: 7, name: 'Old'}]));
        const first = card.setRecord({user_id: 7, ctime: '01-11-2026 10:00'});

        await card.setRecord(null);
        assert.equal(card.html, '');

        release();
        await first;
        assert.equal(card.html, '', 'the stale answer is dropped');

        client.get = async () => [{id: 7, name: 'Legacy'}];
        await card.setRecord({user_id: 7, ctime: '01-11-2026 10:00'});
        assert.match(card.html, /Legacy/);
        assert.match(card.html, /01-11-2026 10:00/)
    })
});

describe('GO.detail.Panel extras', () => {
    const hasCapability = client.hasCapability;

    afterEach(() => client.hasCapability = hasCapability);

    it('shows the createModify card for "history" without the history module', () => {
        client.hasCapability = () => false;
        assert.equal(Panel.prototype.getCard('history').module, CreateModifyPanel);

        client.hasCapability = name => name === 'go:community:history';
        assert.notEqual(Panel.prototype.getCard('history').module, CreateModifyPanel);
        assert.equal(Panel.prototype.getCard('createModify').module, CreateModifyPanel)
    });

    it('collects the addMenuItems of the shown body and cards for the Add link menu', () => {
        const fn    = () => {},
              items = [
                  {addMenuItems: [{text: 'Static', handler: fn}]},
                  {addMenuItems: record => [{text: 'For ' + record.id, handler: fn}]},
                  {addMenuItems: [{text: 'Hidden card'}], hidden: true},
                  {}
              ],
              panel = {record: {id: 5}, getReference: () => ({items})};

        assert.deepEqual(Panel.prototype.getAddMenuItems.call(panel).map(i => i.text), ['Static', 'For 5']);
        assert.deepEqual(Panel.prototype.getAddMenuItems.call({...panel, record: null}), [])
    })
});

describe('GO.detail.ScrollToTopButton', () => {
    it('shows below 30px of its own scroller only', () => {
        const button = {hidden: true, scroller: {id: 'scroller'}};

        ScrollToTopButton.prototype.onScrollerScroll.call(button, {target: {id: 'grid-body'}, scrollTop: 500});
        assert.equal(button.hidden, true, 'a nested scrolling element is ignored');

        ScrollToTopButton.prototype.onScrollerScroll.call(button, {target: {id: 'scroller'}, scrollTop: 31});
        assert.equal(button.hidden, false);

        ScrollToTopButton.prototype.onScrollerScroll.call(button, {target: {id: 'scroller'}, scrollTop: 30});
        assert.equal(button.hidden, true)
    })
});

describe('Custom field detail extras', () => {
    const get = client.get;

    beforeEach(async () => {
        client.get = async entity => entity === 'FieldSet'
            ? [{id: 1, entity: 'Contact', name: 'Extra', sortOrder: 0, permissionLevel: 30},
               {id: 2, entity: 'Project', name: 'Project fields', sortOrder: 0, permissionLevel: 10},
               {id: 3, entity: 'Contact', name: 'Other', sortOrder: 1, permissionLevel: 30}]
            : [{id: 10, fieldSetId: 1, databaseName: 'mentor', type: 'Contact', options: {showInformationPanel: true}},
               {id: 11, fieldSetId: 1, databaseName: 'buddy', type: 'Contact', options: {}},
               {id: 12, fieldSetId: 2, databaseName: 'customer', type: 'Contact', options: {showInformationPanel: true}},
               {id: 13, fieldSetId: 3, databaseName: 'secret', type: 'EncryptedText', options: {}}];
        customFields.reset();
        await customFields.load()
    });

    afterEach(() => {
        client.get = get;
        customFields.reset()
    });

    it('finds the fields of any entity that point at an entity with an information panel', () => {
        assert.deepEqual(customFields.getRelationFields('Contact').map(({field, fieldSet}) => [field.databaseName, fieldSet.entity]),
            [['mentor', 'Contact'], ['customer', 'Project']]);
        assert.deepEqual(customFields.getRelationFields('Note'), [])
    });

    it('addCustomFieldsTo() with fieldSetId adds only that set, without legend, in the general tab', async () => {
        const added = [],
              win   = {
                  entityName: 'Contact',
                  entityId  : 5,
                  form      : {properties: ['id'], on() {}},
                  generalTab: {add: config => (added.push(config), {getConditionFieldNames: () => []})},
                  addCard   : () => assert.fail('no own card')
              };

        await addCustomFieldsTo(win, {fieldSetId: '3'});

        assert.deepEqual(added.map(c => [c.fieldSet.id, c.isCard]), [[3, true]]);
        assert.ok(win.form.properties.includes('customFields'))
    });

    it('shows an encrypted value only on hover and as escaped copy data', () => {
        const type = getType({type: 'EncryptedText'}),
              html = type.detailHtml({}, 'p"w<d');

        assert.equal(html, copyValueHtml('p"w<d', 'Point to view value'));
        assert.match(html, /class="go-copy-value"/);
        assert.match(html, /data-go-copy="p&quot;w&lt;d"/);
        assert.ok(!html.includes('>p"w<d<'), 'the plaintext is not the visible text');
        assert.equal(type.detailHtml({}, ''), null)
    })
});

describe('GO.detail.Card collapsed default', () => {
    let getAddon, stored;

    before(() => {
        const app = Neo.ns('Neo.worker.App', true);
        getAddon     = app.getAddon;
        app.getAddon = async () => ({readLocalStorageItem: async ({key}) => ({value: stored[key] ?? null})})
    });

    after(() => Neo.worker.App.getAddon = getAddon);

    async function restore(collapsed, saved, toggled=false) {
        const {default: Card} = await import('../src/detail/Card.mjs'),
              card = {stateId: 'c', windowId: 'w', collapsed, toggled, isDestroyed: false, applied: null,
                      setCollapsed: (value, save) => card.applied = [value, save]};

        stored = saved === undefined ? {} : {'state-c': JSON.stringify(saved)};
        await Card.prototype.restoreCollapsed.call(card);
        return card.applied
    }

    it('keeps the collapsed config without a saved state, and the saved state wins', async () => {
        const prev = [client.session, client.user];
        client.session = client.user = null;
        try {
            assert.deepEqual(await restore(true), [true, false]);
            assert.deepEqual(await restore(false), [false, false]);
            assert.deepEqual(await restore(true, {collapsed: false}), [false, false]);
            assert.deepEqual(await restore(false, {collapsed: true}), [true, false]);
            assert.equal(await restore(true, {collapsed: true}, true), null, 'a toggle during the read wins')
        } finally {
            [client.session, client.user] = prev
        }
    });

    it('onConstructed() returns the restore, so a subclass that awaits it sees the saved state', async () => {
        const {default: Card} = await import('../src/detail/Card.mjs'),
              prev = [client.session, client.user];

        class AwaitingCard extends Card {
            static config = {className: 'Test.AwaitingCard'}

            onConstructed() {
                this.ready = super.onConstructed().then(() => this.seen = this.collapsed)
            }

            // the unmounted body cannot be hidden in jsdom: record the restored value only
            setCollapsed(collapsed) {
                this.collapsed = collapsed
            }
        }

        client.session = client.user = null;
        stored = {'state-c': JSON.stringify({collapsed: true})};
        try {
            const card = Neo.create(Neo.setupClass(AwaitingCard), {appName: 'test', stateId: 'c'});
            await card.ready;
            assert.equal(card.seen, true);
            card.destroy()
        } finally {
            [client.session, client.user] = prev
        }
    });

    it('collapsed: true without stateId hides the body and offers Expand', async () => {
        const {default: Card} = await import('../src/detail/Card.mjs'),
              card   = Neo.create(Card, {appName: 'test', collapsed: true}),
              button = card.getReference('collapseButton');

        assert.equal(card.getReference('body').hidden, true);
        assert.equal(button.icon, 'expand_more');
        assert.equal(button.tooltip.text, 'Expand');
        card.destroy()
    })
});
