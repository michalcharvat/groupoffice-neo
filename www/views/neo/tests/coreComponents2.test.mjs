// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
// Core components that replace module styles (docs/neo-core-components.md, "Module style audits", batch 2)
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {cellHtml, cellsHtml, headingHtml, nameHeaderHtml} = await import('../src/detail/cells.mjs'),
      {tagHtml, swatchHtml}                  = await import('../src/Format.mjs'),
      {principalHtml, principalAvatarHtml}   = await import('../src/form/PrincipalList.mjs'),
      {routeLink}                            = await import('../src/links/routeLink.mjs'),
      {default: ColumnRenderers}             = await import('../src/grid/ColumnRenderers.mjs'),
      {default: GridPanel}                   = await import('../src/grid/GridPanel.mjs'),
      {default: Button}                      = await import('../src/button/Button.mjs'),
      {default: Notice}                      = await import('../src/component/Notice.mjs'),
      {default: FormGroup}                   = await import('../src/form/FormGroup.mjs'),
      {default: FormContainer}               = await import('../src/form/FormContainer.mjs'),
      {default: CheckboxGroup}               = await import('../src/form/CheckboxGroup.mjs'),
      {default: RadioGroup}                  = await import('../src/form/RadioGroup.mjs'),
      {default: TextField}                   = await import('../node_modules/neo.mjs/src/form/field/Text.mjs');

describe('core components from the module style audits, batch 2', () => {
    const roots  = [],
          create = (module, config) => {
              const cmp = Neo.create(module, {appName: 'test', windowId: 1, ...config});
              roots.push(cmp);
              return cmp
          };

    afterEach(() => roots.splice(0).forEach(cmp => cmp.destroy()));

    let getComponent;
    before(() => {getComponent = Neo.getComponent; Neo.getComponent = id => Neo.manager.Component.get(id)});
    after(() => Neo.getComponent = getComponent);

    it('cellsHtml: a {heading} entry is an escaped sub-heading between the cells', () => {
        assert.equal(cellsHtml([['s6 pad', 'A', 1], {heading: '<Deck>'}, null, ['s6 pad', 'B', 2]]),
            '<p class="s6 pad"><label>A</label><span>1</span></p><h4 class="go-detail-heading">&lt;Deck&gt;</h4>'
            + '<p class="s6 pad"><label>B</label><span>2</span></p>');
        assert.equal(headingHtml({html: '<b>x</b>'}), '<h4 class="go-detail-heading"><b>x</b></h4>')
    });

    it('cellHtml: {id, action} gives a clickable div cell with an escaped trailing action button', () => {
        const html = cellHtml('s12 pad', null, 'Step <1>', {id: '3"', action: {icon: 'play_arrow', title: 'Play', name: 'play'}});

        assert.equal(html, '<div class="s12 pad go-cell-clickable" data-id="3&quot;" tabindex="0"><span>Step &lt;1&gt;</span>'
            + '<button type="button" class="go-cell-action" data-action="play" title="Play" aria-label="Play">'
            + '<i class="go-icon" aria-hidden="true">play_arrow</i></button></div>');
        // an id alone keeps the <p> cell
        assert.equal(cellHtml('s6 pad', 'L', 'v', {id: 7}), '<p class="s6 pad go-cell-clickable" data-id="7" tabindex="0" role="button"><label>L</label><span>v</span></p>')
    });

    it('nameHeaderHtml: title and subtitle escaped, avatar and aside trusted, no empty subtitle', () => {
        assert.equal(nameHeaderHtml({avatar: '<span class="go-avatar"></span>', title: 'A & B', subtitle: '', aside: '<a>x</a>'}),
            '<div class="go-detail-name"><span class="go-avatar"></span><div class="go-detail-name-text"><h3>A &amp; B</h3></div>'
            + '<div class="go-detail-name-aside"><a>x</a></div></div>');
        assert.match(nameHeaderHtml({title: 'T', subtitle: 'a"b@example.test'}), /<h4 title="a&quot;b@example.test">a&quot;b@example.test<\/h4>/);
        assert.match(nameHeaderHtml({title: 'T', subtitle: {html: '<a>x</a>'}}), /<h4><a>x<\/a><\/h4>/)
    });

    it('tagHtml: readable text on the tag colour, only hex colours reach the style', () => {
        assert.equal(tagHtml('Red <x>', 'C62828'), '<span class="go-tag" style="background-color:#C62828;color:#fff">Red &lt;x&gt;</span>');
        assert.equal(tagHtml('Yellow', '#ffeb3b'), '<span class="go-tag" style="background-color:#ffeb3b;color:#000">Yellow</span>');
        assert.equal(tagHtml('Bad', 'red;background:url(x)'), '<span class="go-tag">Bad</span>');
        // alpha is dropped: the text colour fits the colour it shows
        assert.equal(tagHtml('T', '00000000'), '<span class="go-tag" style="background-color:#000000;color:#fff">T</span>');
        // swatchHtml shares the check
        assert.equal(swatchHtml('fff'), '<span class="go-swatch" style="background-color:#fff"></span>')
    });

    it('principalHtml / principalAvatarHtml: escaped name, presence dot only when online is given', () => {
        assert.match(principalHtml({name: 'Jan <b>'}), /^<span class="go-principal"><span class="go-avatar go-avatar-small"[^>]*>JB<\/span><span>Jan &lt;b&gt;<\/span><\/span>$/);
        assert.match(principalAvatarHtml({name: 'Jan'}, [], {online: true}), /^<span class="go-avatar-presence go-online" title="Online"><span class="go-avatar"/);
        assert.match(principalAvatarHtml({name: 'Jan'}, [], {online: false}), /^<span class="go-avatar-presence" title="Offline">/);
        assert.doesNotMatch(principalAvatarHtml({name: 'Jan'}), /presence/)
    });

    it('routeLink: an icon before the content', () => {
        assert.equal(routeLink('diary/event/5', 'Track', {icon: 'map'}),
            '<a class="go-route-link go-route-link-icon" role="link" tabindex="0" data-route="diary/event/5"><i class="go-icon" aria-hidden="true">map</i>Track</a>');
        assert.equal(routeLink('a/b', 'x'), '<a class="go-route-link" role="link" tabindex="0" data-route="a/b">x</a>')
    });

    it('ColumnRenderers.iconText and link: escaped, links only to routes and http(s) / mailto', () => {
        assert.equal(ColumnRenderers.iconText({value: 'a<b', record: {f: 1}, column: {icon: r => r.f ? 'folder' : 'x'}}),
            '<span class="go-icon-text"><i class="go-icon" aria-hidden="true">folder</i><span>a&lt;b</span></span>');
        assert.match(ColumnRenderers.link({value: 'S1', record: {id: 5}, column: {route: r => 'suppliers/supplier/' + r.id}}),
            /^<a class="go-route-link" role="link" tabindex="0" data-route="suppliers\/supplier\/5">S1<\/a>$/);
        assert.equal(ColumnRenderers.link({value: 'x', record: {}, column: {href: () => 'https://a.b/?q="'}}),
            '<a href="https://a.b/?q=&quot;" target="_blank" rel="noopener noreferrer">x</a>');
        assert.equal(ColumnRenderers.link({value: '<x>', record: {}, column: {href: () => 'javascript:alert(1)'}}), '&lt;x&gt;');
        assert.equal(ColumnRenderers.link({value: 'x', record: {}, column: {}}), 'x')
    });

    it('GridPanel.actionColumn: an escaped focusable button, none where hidden(record), the handler on the column', () => {
        const handler = () => {},
              column  = GridPanel.actionColumn({icon: 'link', title: 'Pair "it"', handler, hidden: r => r.paired});

        assert.equal(column.goActionHandler, handler);
        assert.equal(column.renderer({record: {paired: true}}), '');
        assert.equal(column.renderer({record: {}, gridContainer: {rowDisabled: () => true}}), '');
        assert.equal(column.renderer({record: {}}), '<button type="button" class="go-row-action" data-action="action" title="Pair &quot;it&quot;" '
            + 'aria-label="Pair &quot;it&quot;"><i class="go-icon" aria-hidden="true">link</i></button>');

        // buttonText: an escaped text button that always shows
        assert.equal(GridPanel.actionColumn({buttonText: 'Sub <s>', handler}).renderer({record: {}}),
            '<button type="button" class="go-row-action go-row-action-text" data-action="action" title="" aria-label="Sub &lt;s&gt;">Sub &lt;s&gt;</button>')
    });

    it('Button enableToggle: starts unpressed with the toggle look, a click flips pressed before the handler', () => {
        let seen = null;
        const button = create(Button, {text: 'Map', enableToggle: true, handler: () => seen = button.pressed});

        assert.equal(button.pressed, false);
        assert.ok(button.cls.includes('go-toggle'));
        button.onClick({detail: 1});
        assert.equal(button.pressed, true);
        assert.equal(seen, true);
        button.onClick({detail: 1});
        assert.equal(button.pressed, false);

        assert.equal(create(Button, {text: 'Plain'}).pressed, null)
    });

    it('Notice: the type sets tint and icon, text escaped in the message node, html trusted', () => {
        const notice = create(Notice, {type: 'warning', text: '<b>x</b>'});

        assert.ok(notice.cls.includes('go-notice-warning'));
        assert.equal(notice.vdom.cn[0].text, 'warning');
        assert.equal(notice.vdom.cn[1].text, '<b>x</b>');
        notice.type = 'nonsense';
        assert.ok(notice.cls.includes('go-notice-info') && !notice.cls.includes('go-notice-warning'));
        notice.icon = 'lock';
        assert.equal(notice.vdom.cn[0].text, 'lock');
        notice.html = '<b>y</b>';
        assert.equal(notice.vdom.cn[1].html, '<b>y</b>');
        assert.equal(notice.vdom.cn[1].text, undefined);

        // html as a config: the unset text keeps it
        assert.equal(create(Notice, {html: '<b>z</b>'}).vdom.cn[1].html, '<b>z</b>');

        // switching back to the same text applies it again
        const swap = create(Notice, {text: 'Ready'});
        swap.html = '<b>Busy</b>';
        swap.text = 'Ready';
        assert.equal(swap.vdom.cn[1].text, 'Ready');
        assert.equal(swap.vdom.cn[1].html, undefined)
    });

    it('FormGroup addButtonText / pad: rows go in before the Add button, which adds an empty row', () => {
        const group = create(FormGroup, {
            name: 'rows', pad: true, addButtonText: 'Add row',
            buildField: () => ({module: FormContainer, items: [{module: TextField, name: 'name'}]})
        });

        group.applyValue([{name: 'a'}, {name: 'b'}], true);
        assert.ok(group.cls.includes('go-arrayfield-pad'));
        assert.equal(group.items.at(-1), group.addButton);
        assert.equal(group.getRows().length, 2);

        group.addButton.handler();
        assert.equal(group.getRows().length, 3);
        assert.equal(group.items.at(-1), group.addButton);
        assert.ok(group.getRows().every(row => row.vdom.cls?.includes('go-arrayfield-item')));
        assert.equal(group.getSubmitValue().length, 3)
    });

    it('FormGroup.row(): a wrapping, centred hbox FormContainer with the gap class; layout merges in', () => {
        const row = FormGroup.row([{module: TextField, name: 'name'}], {cls: ['x'], layout: {align: 'start'}, flex: 'none'});

        assert.equal(row.module, FormContainer);
        assert.deepEqual(row.layout, {ntype: 'hbox', align: 'start', wrap: 'wrap'});
        assert.deepEqual(row.cls, ['go-arrayfield-fields', 'x']);
        assert.equal(row.flex, 'none');

        const group = create(FormGroup, {name: 'rows', buildField: () => FormGroup.row([{module: TextField, name: 'name'}])});
        group.applyValue([{name: 'a'}], true);
        assert.deepEqual(group.getSubmitValue(), [{name: 'a'}])
    });

    it('CheckboxGroup / RadioGroup columns: equal grid columns; plain checkboxes keep their box', () => {
        const checks = create(CheckboxGroup, {name: 'a', columns: 3, plain: true, options: [{value: 1, label: 'One'}]}),
              group  = checks.getReference('group');

        assert.ok(group.cls.includes('go-columns'));
        assert.equal(group.style.gridTemplateColumns, 'repeat(3, minmax(0, 1fr))');
        assert.ok(group.items[0].cls.includes('go-checkboxgroup-plain-option'));
        checks.columns = null;
        assert.ok(!group.cls.includes('go-columns'));

        const radios  = create(RadioGroup, {name: 'r', columns: 2, options: [{label: 'A', value: 'a'}, {label: 'B', value: 'b'}]}),
              options = radios.items.find(item => item.cls?.includes('go-radiogroup-options'));

        assert.ok(options.cls.includes('go-columns'));
        assert.equal(options.style.gridTemplateColumns, 'repeat(2, minmax(0, 1fr))')
    });
});
