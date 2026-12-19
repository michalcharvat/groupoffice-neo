// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: client}         = await import('../src/jmap/Client.mjs'),
      {default: ModuleRegistry} = await import('../src/ModuleRegistry.mjs'),
      {default: Component}      = await import('../node_modules/neo.mjs/src/component/Base.mjs'),
      {default: Panel}          = await import('../src/detail/Panel.mjs'),
      {default: PropertyList}   = await import('../src/detail/PropertyList.mjs'),
      {default: ModuleCards}    = await import('../src/detail/ModuleCards.mjs'),
      {getLayout, mayEditLayout, orderKeys, saveLayout} = await import('../src/ViewLayout.mjs');

const VIEW = 'GO.test.layout.view.Detail';

class Detail extends Panel {
    static config = {className: VIEW}

    createBody() {
        return [
            {module: PropertyList, reference: 'first', title: 'First'},
            {ntype: 'component', html: 'no reference'},
            {module: PropertyList, reference: 'second', layoutTitle: 'Second'},
            {module: PropertyList, reference: 'third'}
        ]
    }

    renderRecord(record) {
        this.getReference('first').setCells(record ? [
            ['s6 pad', 'IMO', record.imo, {field: 'imo'}],
            ['s6 pad', 'Flag', record.flag, {field: 'flag'}],
            ['s6 pad', 'Plain', 'always']
        ] : [])
    }
}
Neo.setupClass(Detail);

class DemoCard extends Component {
    static config = {className: 'Test.layout.DemoCard'}
    calls = []
    setEntity(...args) {this.calls.push(args)}
}
Neo.setupClass(DemoCard);

const keys  = panel => panel.getReference('scroller').items.map(item => item.layoutKey),
      isHid = component => component.cls.includes('go-layout-hidden');

describe('GO.ViewLayout', () => {
    let session, user, call;

    beforeEach(() => {
        session = client.session;
        user    = client.user;
        call    = client.call;
        client.session = {userId: 2, capabilities: {'go:test:layout': {mayRead: true, mayManage: true}, 'go:test:other': {mayRead: true}}, viewLayouts: {}};
        client.user    = {id: 2, isAdmin: false}
    });

    afterEach(() => {
        client.session = session;
        client.user    = user;
        client.call    = call
    });

    it('orders keys by the layout; a key it does not know stays after the key before it by default', () => {
        assert.deepEqual(orderKeys(['a', 'b', 'c'], ['c', 'a']), ['c', 'a', 'b']);
        assert.deepEqual(orderKeys(['a', 'b', 'c'], []), ['a', 'b', 'c']);
        // gone keys and duplicates are dropped, a new first key goes first
        assert.deepEqual(orderKeys(['new', 'a', 'b'], ['b', 'gone', 'a', 'b']), ['new', 'b', 'a']);
        assert.deepEqual(orderKeys(['a', '#1', 'b'], ['b', 'a']), ['b', 'a', '#1']);
    });

    it('lets admins and managers of the view\'s module edit a layout, nobody else', () => {
        assert.equal(mayEditLayout(VIEW), true);
        assert.equal(mayEditLayout('GO.test.other.view.Detail'), false, 'read access is not enough');
        assert.equal(mayEditLayout('GO.detail.Panel'), false, 'a core view: admins only');
        assert.equal(mayEditLayout(undefined), false);

        client.user = {id: 1, isAdmin: true};
        assert.equal(mayEditLayout('GO.detail.Panel'), true);
    });

    it('saves a layout for everyone; an empty one restores the default', async () => {
        const calls = [];

        client.call = async (method, args) => (calls.push([method, args]), {viewKey: args.viewKey, layout: args.layout});

        assert.deepEqual(await saveLayout(VIEW, {hidden: ['first']}), {hidden: ['first']});
        assert.deepEqual(getLayout(VIEW), {hidden: ['first']});

        assert.deepEqual(await saveLayout(VIEW, {hidden: [], order: []}), {});
        assert.deepEqual(calls.at(-1), ['core/Webclient/saveViewLayout', {viewKey: VIEW, layout: null}]);
        assert.deepEqual(getLayout(VIEW), {});
    });

    it('a detail orders and hides its cards by the layout; an item without a reference keeps its place', () => {
        client.session.viewLayouts[VIEW] = {order: ['third', 'first'], hidden: ['second']};

        const panel = Neo.create(Detail, {appName: 'test'});

        assert.deepEqual(keys(panel), ['third', 'first', '#1', 'second']);
        assert.equal(isHid(panel.getReference('second')), true);
        assert.equal(isHid(panel.getReference('first')), false);
        panel.destroy()
    });

    it('a preview reorders the cards of a built detail, and editing shows hidden ones dimmed', () => {
        const panel = Neo.create(Detail, {appName: 'test'});

        panel.previewLayout({order: ['second', 'first'], hidden: ['third']});
        // third is not in the order: it stays after second, as by default
        assert.deepEqual(keys(panel), ['second', 'third', 'first', '#1']);
        assert.equal(isHid(panel.getReference('third')), true);

        panel.setEditingLayout(true);
        assert.equal(panel.cls.includes('go-layout-editing'), true);
        assert.equal(panel.isLayoutHidden('third'), false, 'shown (dimmed by CSS) while editing');

        panel.setEditingLayout(false);
        assert.equal(panel.isLayoutHidden('third'), true);

        // Reset: a layout without an order goes back to the default order, not the previewed one
        panel.previewLayout({});
        assert.deepEqual(keys(panel), ['first', '#1', 'second', 'third']);
        panel.destroy()
    });

    it('setCells() leaves out the keyed fields the layout hides, dims them while editing, and names them for the editor', () => {
        client.session.viewLayouts[VIEW] = {hiddenFields: ['imo']};

        const panel = Neo.create(Detail, {appName: 'test'}),
              html  = () => panel.getReference('first').getReference('html').html;

        panel.setRecord({id: 1, imo: '9876543', flag: 'NL'});
        assert.doesNotMatch(html(), /9876543/);
        assert.match(html(), /NL/);
        assert.match(html(), /always/);
        assert.deepEqual([...panel.layoutFields], [['imo', 'IMO'], ['flag', 'Flag']]);

        panel.setEditingLayout(true);
        assert.match(html(), /class="s6 pad go-layout-hidden"><label>IMO/);
        panel.destroy()
    });

    it('a standard card hidden after it loaded lets go of its record', () => {
        const calls = [],
              card  = {current: {entity: 'Note', entityId: '1'}, setEntity: (...args) => calls.push(args)},
              panel = Object.assign(Object.create(Panel.prototype), {
                  viewLayout: {hidden: ['comments']}, editingLayout: false, cards: ['comments'], hasLinks: false,
                  getReference: name => name === 'comments' ? card : name === 'moduleCards' ? null : {setMenuItemDisabled() {}}, toggleCls() {},
                  renderRecord() {}
              });

        panel.showRecord({id: 2});
        assert.deepEqual(calls, [[null, null, null]]);
    });

    it('a hidden group of module cards lets go of its record too', () => {
        const calls       = [],
              moduleCards = {setEntity: (...args) => calls.push(args)},
              panel       = Object.assign(Object.create(Panel.prototype), {
                  viewLayout: {hidden: ['moduleCards']}, editingLayout: false, cards: [], hasLinks: false, entityName: 'Note',
                  getReference: name => name === 'moduleCards' ? moduleCards : {setMenuItemDisabled() {}}, toggleCls() {},
                  renderRecord() {}
              });

        panel.showRecord({id: 2});
        assert.deepEqual(calls, [[null, null, null]]);
    });

    it('a hidden standard card does not load until it is shown or the layout is edited', () => {
        const panel = Object.assign(Object.create(Panel.prototype), {viewLayout: {hidden: ['comments']}, editingLayout: false});

        assert.equal(panel.isLayoutHidden('comments'), true);
        assert.equal(panel.isLayoutHidden('links'), false);
        assert.equal(panel.isLayoutHidden('imo', 'hiddenFields'), false);

        panel.editingLayout = true;
        assert.equal(panel.isLayoutHidden('comments'), false);
    });

    it('offers Customize layout in ⋮, also in a menu of the host\'s own items', async () => {
        const panel = Object.assign(Object.create(Panel.prototype), {className: VIEW, copyLink: false});

        assert.ok(panel.createMoreMenu().some(item => item.id === 'customizeLayout'));

        client.user = {id: 3, isAdmin: false};
        client.session.capabilities = {};
        assert.ok(!panel.createMoreMenu().some(item => item.id === 'customizeLayout'), 'not for other users');
    });
});

describe('GO.detail.ModuleCards layout', () => {
    let session;

    beforeEach(() => {
        session = client.session;
        client.session = {userId: 1, capabilities: {'go:sf:layoutcards': {mayRead: true}}};
        ModuleRegistry.register({package: 'sf', name: 'layoutcards', capability: 'go:sf:layoutcards',
            detailCards: {Contact: () => Promise.resolve({default: DemoCard})}})
    });

    afterEach(() => {
        client.session = session;
        ModuleRegistry.unregister('layoutcards')
    });

    it('a card the layout hides does not load; shown again, it loads the entity shown', async () => {
        const cards = Neo.create(ModuleCards, {appName: 'test', entityName: 'Contact'});

        cards.setLayout(['Test.layout.DemoCard'], false);
        await new Promise(resolve => setTimeout(resolve, 0));

        const [card] = cards.cards;

        cards.setEntity('Contact', '5', {id: 5});
        assert.equal(isHid(card), true);
        assert.ok(card.calls.every(([entity]) => entity === null), 'no entity while hidden');

        cards.setLayout([], false);
        assert.equal(isHid(card), false);
        assert.deepEqual(card.calls.at(-1), ['Contact', '5', {id: 5}]);
        cards.destroy()
    });
});
