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
      {default: Card}           = await import('../src/detail/Card.mjs'),
      {default: LayoutWindow}   = await import('../src/detail/LayoutWindow.mjs'),
      {getLayout, mayEditLayout, orderKeys, resolveFields, saveLayout} = await import('../src/ViewLayout.mjs');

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

        // the editor is desktop only (watchPhone() sets the flag)
        panel.phoneLayout = true;
        assert.ok(!panel.createMoreMenu().some(item => item.id === 'customizeLayout'), 'not on a phone');
        panel.phoneLayout = false;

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

describe('GO.ViewLayout resolveFields()', () => {
    const defaults = {
              contactCard: {columns: 1, fields: ['name', 'email']},
              companyCard: {columns: 2, fields: ['IBAN', 'BIC', {key: 'notes', span: 12}, {key: 'vatNo', rowStart: true}]}
          },
          resolve = (card, layout, context = {}) => resolveFields(card, layout, {defaults, ...context}),
          keysOf  = fields => fields.map(f => f.key),
          spans   = fields => Object.fromEntries(fields.map(f => [f.key, f.span]));

    it('a v1 layout: the default fields without the hidden ones, with their default spans', () => {
        const fields = resolve('companyCard', {hiddenFields: ['BIC']});

        assert.deepEqual(keysOf(fields), ['IBAN', 'notes', 'vatNo']);
        assert.deepEqual(spans(fields), {IBAN: 6, notes: 12, vatNo: 6});
        assert.deepEqual(fields.map(f => f.rowStart), [false, false, true]);
        assert.deepEqual(keysOf(resolve('companyCard', {})), ['IBAN', 'BIC', 'notes', 'vatNo']);
    });

    it('while editing, hidden fields stay, marked hidden', () => {
        const fields = resolve('companyCard', {hiddenFields: ['BIC']}, {editing: true});

        assert.deepEqual(fields.map(f => [f.key, f.hidden]), [['IBAN', false], ['BIC', true], ['notes', false], ['vatNo', false]]);
    });

    it('a stored v2 card: its sequence, own spans and row starts', () => {
        const fields = resolve('companyCard', {cards: {companyCard: {columns: 2, fields: ['vatNo', {key: 'BIC', span: 4, rowStart: true}, 'IBAN', 'notes']}}});

        assert.deepEqual(keysOf(fields), ['vatNo', 'BIC', 'IBAN', 'notes']);
        assert.deepEqual(spans(fields), {vatNo: 6, BIC: 4, IBAN: 6, notes: 12});
        assert.deepEqual(fields.map(f => f.rowStart), [true, true, false, false]);
    });

    it('a new default field the layout does not mention goes after its predecessor', () => {
        // BIC is new: the stored card was saved before the module added it
        const fields = resolve('companyCard', {cards: {companyCard: {fields: ['notes', 'IBAN', 'vatNo']}}});

        assert.deepEqual(keysOf(fields), ['notes', 'IBAN', 'BIC', 'vatNo']);
        // a new first field goes first
        assert.deepEqual(keysOf(resolve('companyCard', {cards: {companyCard: {fields: ['vatNo', 'notes']}}})), ['IBAN', 'BIC', 'vatNo', 'notes']);
    });

    it('a removed field is not added back as new', () => {
        assert.deepEqual(keysOf(resolve('companyCard', {hiddenFields: ['BIC'], cards: {companyCard: {fields: ['IBAN', 'notes', 'vatNo']}}})),
            ['IBAN', 'notes', 'vatNo']);
    });

    it('unknown keys are dropped, and a key twice shows once', () => {
        const known = key => key !== 'gone';

        assert.deepEqual(keysOf(resolve('companyCard', {cards: {companyCard: {fields: ['gone', 'IBAN', 'IBAN', 'BIC', 'notes', 'vatNo']}}}, {known})),
            ['IBAN', 'BIC', 'notes', 'vatNo']);
        assert.deepEqual(keysOf(resolve('companyCard', {}, {known: key => key === 'IBAN'})), ['IBAN']);
    });

    it('a field placed only in its destination leaves its source, whichever card comes first', () => {
        // the destination before and after the source in the layout and in the detail
        for (const order of [['contactCard', 'companyCard'], ['companyCard', 'contactCard']]) {
            const cards   = {contactCard: {fields: ['name', 'email', 'IBAN']}},
                  ordered = Object.fromEntries(order.map(key => [key, defaults[key]]));

            assert.deepEqual(keysOf(resolveFields('companyCard', {order, cards}, {defaults: ordered})), ['BIC', 'notes', 'vatNo']);
            assert.deepEqual(keysOf(resolveFields('contactCard', {order, cards}, {defaults: ordered})), ['name', 'email', 'IBAN']);
        }

        // and the other way round: a company field moved to the contact card, the contact card stored, company not
        const layout = {cards: {companyCard: {fields: ['IBAN', 'email']}}};
        assert.deepEqual(keysOf(resolve('contactCard', layout)), ['name']);
        // the company fields the stored card does not name are new to it: after their predecessor IBAN
        assert.deepEqual(keysOf(resolve('companyCard', layout)), ['IBAN', 'BIC', 'notes', 'vatNo', 'email']);
    });

    it('a moved field keeps its place in a default card and in an own card without defaults', () => {
        const layout = {cards: {
            contactCard: {fields: ['IBAN', 'name', 'email']},
            'own-1'    : {title: 'Billing', fields: ['vatNo', {key: 'BIC', span: 12}]}
        }};

        assert.deepEqual(keysOf(resolve('contactCard', layout)), ['IBAN', 'name', 'email']);
        // contactCard has 1 column: the moved IBAN is full width there
        assert.equal(resolve('contactCard', layout)[0].span, 12);
        assert.deepEqual(resolve('own-1', layout).map(f => [f.key, f.span]), [['vatNo', 6], ['BIC', 12]], 'an own card has 2 columns by default');
        assert.deepEqual(keysOf(resolve('companyCard', layout)), ['notes']);
    });

    it('Columns 2 -> 3 turns ordinary s6 fields into s4, a pinned s12 stays', () => {
        const fields = resolve('companyCard', {cards: {companyCard: {columns: 3, fields: ['IBAN', {key: 'BIC', span: 12}, 'notes', 'vatNo']}}});

        assert.deepEqual(spans(fields), {IBAN: 4, BIC: 12, notes: 12, vatNo: 4});
        assert.deepEqual(spans(resolve('companyCard', {cards: {companyCard: {columns: 4}}})), {IBAN: 3, BIC: 3, notes: 12, vatNo: 3});
    });

    it('a layout of only card settings is saved, not sent as null', async () => {
        const session = client.session,
              call    = client.call,
              sent    = [];

        client.session = {viewLayouts: {}};
        client.call    = async (method, args) => (sent.push(args.layout), {layout: args.layout});

        try {
            const layout = {cards: {companyCard: {columns: 3}}};

            assert.deepEqual(await saveLayout(VIEW, layout), layout);
            assert.deepEqual(sent, [layout]);
            assert.deepEqual(getLayout(VIEW), layout);
            assert.deepEqual(await saveLayout(VIEW, {cards: {}, order: []}), {});
            assert.equal(sent.at(-1), null);
        } finally {
            client.session = session;
            client.call    = call
        }
    });
});

class FieldDetail extends Panel {
    static config = {className: 'GO.test.layoutfields.view.Detail'}

    createBody() {
        return [
            {module: PropertyList, reference: 'mainCard', header: false, fields: ['header', 'slow']},
            {module: PropertyList, reference: 'moneyCard', title: 'Money', columns: 2, fields: ['iban', {key: 'note', span: 12}, 'paid', 'opened']}
        ]
    }

    getEntityName() {
        return 'LayoutThing'
    }
}
Neo.setupClass(FieldDetail);

class LinesDetail extends FieldDetail {
    static config = {className: 'GO.test.layoutfields.view.LinesDetail'}

    createBody() {
        return [{module: PropertyList, reference: 'linesCard', look: 'lines', keepVisible: true, fields: ['iban', 'note', 'paid']}]
    }
}
Neo.setupClass(LinesDetail);

class MultiLinesDetail extends FieldDetail {
    static config = {className: 'GO.test.layoutfields.view.MultiLinesDetail'}

    createBody() {
        return [{module: PropertyList, reference: 'linesCard', look: 'lines', fields: ['mails', 'flags', 'iban']}]
    }
}
Neo.setupClass(MultiLinesDetail);

class GapDetail extends FieldDetail {
    static config = {className: 'GO.test.layoutfields.view.GapDetail'}

    createBody() {
        return [
            {module: PropertyList, reference: 'gapCard', fields: ['vs', {key: 'remark', span: 12}, {key: 'iban2', rowStart: true}, 'settings2', 'agreed']},
            // sf invoices RowsCard: a plain card whose `fields` is its grid's model
            {module: Card, reference: 'rowsCard', fields: ['id', 'description']}
        ]
    }
}
Neo.setupClass(GapDetail);

describe('GO.detail.Panel field cards', () => {
    const pending = new Map(),
          actions = [],
          tick    = () => new Promise(resolve => setTimeout(resolve, 0));
    let session;

    const FIELDS = [
        {key: 'header', label: 'Header', cell: false, value: r => ({html: `<h3 class="hdr">${r.name}</h3>`})},
        // a lookup: resolves when the test says so
        {key: 'slow', label: () => 'Slow', value: r => new Promise(resolve => pending.set(r.id, resolve))},
        {key: 'iban', label: 'IBAN', value: r => r.iban},
        {key: 'note', label: 'Note', value: r => r.note},
        {key: 'paid', label: 'Paid', type: 'boolean', value: r => r.paid},
        {key: 'opened', label: 'Opened', type: 'date', value: r => r.opened, show: r => !r.hideOpened},
        {key: 'vs', label: 'VS', keepEmpty: true, value: r => r.vs, show: r => !r.hideVs},
        {key: 'remark', label: 'Remark', cellLabel: false, cls: 'go-stack', value: r => r.remark},
        {key: 'iban2', label: 'IBAN 2', cls: 'go-stack', value: r => r.iban},
        {key: 'settings2', label: 'Settings 2', cellLabel: {html: '&nbsp;'}, value: r => r.iban},
        {key: 'agreed', label: 'Agreed', type: 'boolean', keepEmpty: true, cellLabel: () => 'OK?', value: r => r.agreed},
        {key: 'link', label: 'Link', value: r => ({html: `<a class="go-field-action" data-field="link" data-index="3">${r.name}</a>`}),
            action: (r, node) => actions.push([r.id, node.data.index])},
        // several values: one label, a value each in the lines look
        {key: 'mails', label: 'E-mail', value: r => r.mails?.map(email => ({email}))},
        {key: 'flags', label: 'Flags', type: 'boolean', value: r => r.flags}
    ];

    beforeEach(() => {
        session = client.session;
        client.session = {userId: 1, capabilities: {'go:test:layoutfields': {mayRead: true}}, viewLayouts: {}};
        pending.clear();
        actions.length = 0;
        ModuleRegistry.register({package: 'test', name: 'layoutfields', capability: 'go:test:layoutfields',
            detailFields: {LayoutThing: () => Promise.resolve({default: FIELDS})}})
    });

    afterEach(() => {
        client.session = session;
        ModuleRegistry.unregister('layoutfields')
    });

    const html = (panel, ref) => panel.getReference(ref).getReference('html').html;

    it('fills field cards with the declared fields as today\'s grid cells, and hides cards without values', async () => {
        const panel = Neo.create(FieldDetail, {appName: 'test'});

        panel.setRecord({id: 1, name: 'Acme', iban: 'NL01', note: 'a <b> note', paid: false, opened: '2026-12-01'});
        await tick();

        assert.equal(html(panel, 'moneyCard'),
            '<p class="s6 pad"><label>IBAN</label><span>NL01</span></p>'
            + '<p class="s12 pad"><label>Note</label><span>a &lt;b&gt; note</span></p>'
            + '<p class="s6 pad"><label>Paid</label><span>No</span></p>'
            + `<p class="s6 pad"><label>Opened</label><span>${(await import('../src/Format.mjs')).formatDate(new Date(2026, 11, 1), (await import('../src/Format.mjs')).userFormat.dateFormat)}</span></p>`);
        assert.equal(panel.getReference('moneyCard').hidden, false);
        assert.equal(panel.layoutFieldCards.get('iban'), 'moneyCard');

        // show() false and empty values leave their cell out; no value at all hides the card
        panel.setRecord({id: 2, name: 'Empty', hideOpened: true, opened: '2026-12-01'});
        await tick();
        assert.equal(panel.getReference('moneyCard').hidden, true);
        panel.destroy()
    });

    it('a late value of a superseded record is dropped, old values are cleared before it resolves', async () => {
        const panel = Neo.create(FieldDetail, {appName: 'test'});

        panel.setRecord({id: 1, name: 'First'});
        await tick();
        pending.get(1)('one');
        await tick();
        assert.match(html(panel, 'mainCard'), /First.*one/);

        panel.setRecord({id: 2, name: 'Second'});
        // at once, before the lookup of the new record resolves: nothing of the old one
        assert.equal(html(panel, 'mainCard'), '');
        assert.equal(panel.getReference('mainCard').hidden, true);
        await tick();

        panel.setRecord({id: 3, name: 'Third'});
        await tick();
        pending.get(2)('two');
        await tick();
        assert.equal(html(panel, 'mainCard'), '', 'the value of record 2 came after record 3 was shown');

        pending.get(3)('three');
        await tick();
        assert.match(html(panel, 'mainCard'), /Third.*three/);
        assert.doesNotMatch(html(panel, 'mainCard'), /two/);
        panel.destroy()
    });

    it('keepEmpty keeps an empty cell, cellLabel replaces or leaves out the cell label, cls goes after go-row-start', async () => {
        const panel = Neo.create(GapDetail, {appName: 'test'});

        panel.setRecord({id: 1, name: 'Acme', remark: 'r <b>', iban: 'NL01', agreed: false});
        await tick();
        assert.equal(html(panel, 'gapCard'),
            '<p class="s6 pad"><label>VS</label><span></span></p>'
            + '<p class="s12 pad go-stack"><span>r &lt;b&gt;</span></p>'
            + '<p class="s6 pad go-row-start go-stack"><label>IBAN 2</label><span>NL01</span></p>'
            + '<p class="s6 pad"><label>&nbsp;</label><span>NL01</span></p>'
            + '<p class="s6 pad"><label>OK?</label><span>No</span></p>');
        // the catalogue still names the fields by their label
        assert.equal(panel.layoutFields.get('remark'), 'Remark');
        assert.equal(panel.layoutFields.get('settings2'), 'Settings 2');
        // show() false wins over keepEmpty
        panel.setRecord({id: 2, name: 'Gone', hideVs: true});
        await tick();
        assert.doesNotMatch(html(panel, 'gapCard'), /VS/);
        panel.destroy()
    });

    it('a card with a fields config of its own (a grid model) is no field card', async () => {
        const panel = Neo.create(GapDetail, {appName: 'test'}),
              rows  = panel.getReference('rowsCard');

        assert.equal(rows.isFieldCard, undefined);
        assert.equal(panel.getReference('gapCard').isFieldCard, true);
        // renderFields() used to call setHtml() on it: 'card.setHtml is not a function'
        panel.setRecord({id: 1, name: 'Acme'});
        await tick();
        assert.match(html(panel, 'gapCard'), /VS/);
        assert.deepEqual(Object.keys(LayoutWindow.prototype.getDefaults.call({panel})), ['gapCard']);
        // Customize layout offers no drop target in it
        assert.deepEqual(LayoutWindow.prototype.getCards.call({panel, draft: {}}).filter(card => card.field).map(card => card.key), ['gapCard']);
        panel.destroy()
    });

    it('own cards of the layout are created with their title as text, filled, and destroyed when they leave it', async () => {
        const panel  = Neo.create(FieldDetail, {appName: 'test'}),
              layout = {order: ['own-1', 'mainCard', 'moneyCard'], hiddenFields: ['note'], cards: {
                  'own-1'  : {title: 'Billing <b>&', columns: 1, fields: ['iban', 'link']},
                  moneyCard: {columns: 3}
              }};

        panel.setRecord({id: 1, name: 'Acme', iban: 'NL01', note: 'n', paid: true});
        await tick();
        panel.previewLayout(layout);
        await tick();

        const own = panel.getReference('scroller').items.find(item => item.layoutKey === 'own-1');

        assert.ok(own?.ownCard);
        assert.equal(own.look, 'cells', 'an own card is always a grid card');
        assert.equal(own.title, 'Billing <b>&');
        assert.equal(own.titleCmp.text, 'Billing <b>&', 'text, not HTML');
        assert.equal(panel.getReference('scroller').items[0], own, 'ordered by the layout');
        assert.match(html(panel, 'moneyCard'), /^<p class="s4 pad"><label>Paid/, 'iban moved out, note removed, 3 columns');
        assert.match(own.getReference('html').html, /^<p class="s12 pad"><label>IBAN<\/label><span>NL01/);

        // the action of a field in any card runs through the panel's one listener
        const click = card => panel.onFieldAction({path: [{tag: 'a', cls: ['go-field-action'], data: {field: 'link', index: '3'}}, {cls: ['s12']}, {id: card.id}]});

        click(own);
        assert.deepEqual(actions, [[1, '3']]);

        // a reload of the same record: until its values are shown, the action acts on the record they came from
        panel.setRecord({id: 1, name: 'Acme reloaded', iban: 'NL01', note: 'n', paid: true});
        click(own);
        assert.deepEqual(actions.at(-1), [1, '3']);
        assert.equal(own.fieldsRecord.name, 'Acme');
        await tick();
        assert.equal(own.fieldsRecord.name, 'Acme reloaded');

        panel.previewLayout({});
        await tick();
        assert.equal(own.isDestroyed, true);
        assert.ok(!panel.getReference('scroller').items.some(item => item.ownCard));
        assert.match(html(panel, 'moneyCard'), /IBAN.*Note/);
        panel.destroy()
    });

    it('a field card in the lines look fills setLines() pairs in the layout\'s order without removed fields', async () => {
        const panel = Neo.create(LinesDetail, {appName: 'test'}),
              card  = panel.getReference('linesCard'),
              lines = () => card.getReference('lines').records.map(([label, value]) => [label, value?.html ?? value]);

        panel.setRecord({id: 1, name: 'Acme', iban: 'NL01', note: 'a <b> note', paid: false});
        await tick();
        assert.deepEqual(lines(), [['IBAN', 'NL01'], ['Note', 'a <b> note'], ['Paid', 'No']], 'the default order, text not HTML');
        assert.equal(card.getReference('html').html, '', 'no grid cells');
        assert.equal(panel.layoutFieldCards.get('note'), 'linesCard', 'named for the editor');

        // moved and removed; note, not in the stored list, goes after its predecessor
        panel.previewLayout({hiddenFields: ['iban'], cards: {linesCard: {fields: ['paid', 'iban']}}});
        await tick();
        assert.deepEqual(lines(), [['Paid', 'No'], ['Note', 'a <b> note']]);

        // while editing a removed line stays out (a line has no dimmed look)
        panel.setEditingLayout(true);
        await tick();
        assert.deepEqual(lines(), [['Paid', 'No'], ['Note', 'a <b> note']]);
        panel.setEditingLayout(false);

        // keepVisible: without values the card stays as the detail set it
        card.hidden = false;
        panel.setRecord({id: 2, name: 'Empty'});
        await tick();
        assert.deepEqual(lines(), []);
        assert.equal(card.hidden, false);
        panel.destroy()
    });

    it('a lines field with several values shows one label with a value each, e-mails keep their composer link', async () => {
        const panel = Neo.create(MultiLinesDetail, {appName: 'test'}),
              list  = panel.getReference('linesCard').getReference('lines');

        panel.setRecord({id: 1, name: 'Acme', iban: 'NL01', mails: ['a@example.com', '', 'b@example.com'], flags: [true, null, false]});
        await tick();
        assert.deepEqual(list.records.slice(1), [['Flags', 'Yes', 'No'], ['IBAN', 'NL01']], 'empty values left out (false is a value of a boolean), each formatted by the type');
        // {email: ''} is no empty value for the panel, the list leaves it out
        assert.deepEqual(list.vdom.cn.map(n => n.tag), ['dt', 'dd', 'dd', 'dt', 'dd', 'dd', 'dt', 'dd']);
        assert.deepEqual(list.vdom.cn[2].cn[0].cls, ['go-dl-email']);
        assert.deepEqual(list.emails.map(e => e.email), ['a@example.com', 'b@example.com'], 'each opens the composer');

        // moved into a cells card (an own card of the layout): a line each, the addresses as text
        assert.equal(await panel.fieldCardHtml('x', {mails: ['a@example.com', '<b>'], flags: [false]}, new Map(FIELDS.map(f => [f.key, f])),
            {x: {columns: 1, fields: ['mails', 'flags']}}),
            '<p class="s12 pad"><label>E-mail</label><span>a@example.com<br>&lt;b&gt;</span></p><p class="s12 pad"><label>Flags</label><span>No</span></p>');

        // an array without values leaves its line out
        panel.setRecord({id: 2, name: 'None', iban: 'NL02', mails: ['', null], flags: []});
        await tick();
        assert.deepEqual(list.vdom.cn.map(n => n.text), ['IBAN', 'NL02']);
        panel.destroy()
    });

    it('onPrint() waits for the lookup values of the field cards, and skips a record no longer shown', async () => {
        const panel   = Neo.create(FieldDetail, {appName: 'test'}),
              printed = [];

        // getTitle() runs only when it prints (print() itself needs a mounted component)
        panel.getTitle = record => (printed.push([record.id, html(panel, 'mainCard')]), 'title');

        panel.setRecord({id: 1, name: 'First'});
        await tick();
        const printing = panel.onPrint();
        await tick();
        assert.deepEqual(printed, [], 'the lookup has not resolved');
        pending.get(1)('looked up');
        await printing;
        assert.equal(printed.length, 1);
        assert.match(printed[0][1], /looked up/, 'printed with the lookup value');

        // another record shown before the lookup resolves: no print of the old one
        panel.setRecord({id: 2, name: 'Second'});
        await tick();
        const stale = panel.onPrint();
        panel.setRecord({id: 3, name: 'Third'});
        pending.get(2)('two');
        await stale;
        assert.equal(printed.length, 1);
        panel.destroy()
    });

    it('load() asks for the properties the declared fields need, with the detail\'s own', async () => {
        const get   = client.get,
              asked = [];

        FIELDS.push({key: 'extra', label: 'Extra', properties: ['extraProp'], value: r => r.extraProp});
        client.get = async (entity, ids, properties) => (asked.push(properties), [{id: ids[0]}]);
        try {
            const panel = Object.assign(Object.create(Panel.prototype), {entityName: 'LayoutThing', properties: ['id', 'name']});

            await panel.fetchRecord(5);
            assert.deepEqual(asked, [['id', 'name', 'extraProp']]);

            // without its own list it gets every property
            panel.properties = null;
            await panel.fetchRecord(5);
            assert.equal(asked.at(-1), undefined);
        } finally {
            FIELDS.pop();
            client.get = get
        }
    });

    it('an own card key used by a card of the detail is not taken over', () => {
        const panel = Neo.create(FieldDetail, {appName: 'test'}),
              warn  = console.warn,
              warns = [];

        console.warn = (...args) => warns.push(args);
        try {
            panel.getReference('moneyCard').layoutKey = 'own-2';
            panel.previewLayout({order: ['own-2'], cards: {'own-2': {title: 'X'}}});
            assert.equal(panel.getReference('moneyCard').ownCard, undefined);
            assert.equal(warns.length, 1);
        } finally {
            console.warn = warn;
            panel.destroy()
        }
    });

    it('a detail without declarations keeps v1: no field cards, setCells as before', async () => {
        const panel = Neo.create(Detail, {appName: 'test'});

        panel.setRecord({id: 1, imo: '9876543', flag: 'NL'});
        await tick();
        assert.match(panel.getReference('first').getReference('html').html, /9876543/);
        panel.destroy()
    });
    it('fieldCardHtml() / fieldCardLines() render declared fields with the default layout without a panel', async () => {
        const {fieldCardHtml, fieldCardLines} = await import('../src/detail/fieldCards.mjs'),
              ctx    = {currency: 'EUR'},
              fields = [...FIELDS, {key: 'price', label: 'Price', value: (r, panel) => `${r.price} ${panel.currency}`, show: (r, panel) => panel === ctx}],
              record = {id: 1, name: 'Acme', iban: 'NL01', paid: true, price: 5, mails: ['a@example.com']};

        assert.equal(await fieldCardHtml(fields, {fields: ['header', {key: 'iban', span: 12}, 'paid', 'note', 'price']}, record, ctx),
            '<h3 class="hdr">Acme</h3><p class="s12 pad"><label>IBAN</label><span>NL01</span></p>'
            + '<p class="s6 pad"><label>Paid</label><span>Yes</span></p><p class="s6 pad"><label>Price</label><span>5 EUR</span></p>',
            'the context is the fields\' panel argument, an empty value leaves its cell out');
        const seen = [];
        assert.equal(await fieldCardHtml([...fields, {key: 'probe', value: (r, panel) => (seen.push(panel), null)}], {columns: 1, fields: ['iban', 'price', 'probe']}, record),
            '<p class="s12 pad"><label>IBAN</label><span>NL01</span></p>', 'columns: 1 gives full-width cells');
        assert.deepEqual(seen, [{}], 'without a context the fields get {}');
        assert.deepEqual(await fieldCardLines(fields, {fields: ['iban', 'mails', 'note']}, record, ctx), [['IBAN', 'NL01'], ['E-mail', {email: 'a@example.com'}]]);
    });

    it('the panel\'s field cards still go through its own fieldValue() and registerLayoutField() (overrides)', async () => {
        const panel      = Neo.create(FieldDetail, {appName: 'test'}),
              registered = [];

        panel.fieldValue = (field, record) => field.key === 'note' ? Promise.reject(new Error('bad')) : `${field.key}!`;
        panel.registerLayoutField = key => registered.push(key);
        const error = console.error;
        console.error = () => {};
        try {
            assert.equal(await panel.fieldCardHtml('x', {}, new Map(FIELDS.map(f => [f.key, f])), {x: {columns: 1, fields: ['iban', 'note', 'paid']}}),
                '<p class="s12 pad"><label>IBAN</label><span>iban!</span></p><p class="s12 pad"><label>Paid</label><span>paid!</span></p>',
                'a failing value leaves out its own cell only');
        } finally {
            console.error = error;
            panel.destroy()
        }
        assert.deepEqual(registered, ['iban', 'note', 'paid'])
    });
});
