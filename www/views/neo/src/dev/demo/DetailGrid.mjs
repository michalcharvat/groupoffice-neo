import Container from '../../../node_modules/neo.mjs/src/container/Base.mjs';
import PropertyList from '../../detail/PropertyList.mjs';
import {cellsHtml, iconListHtml, tableHtml} from '../../detail/cells.mjs';
import {dotHtml, fillBarHtml, statHtml, statusHtml, swatchHtml} from '../../Format.mjs';

const cell = (cls, label, value) => `<p class="${cls}"><label>${label}</label><span>${value}</span></p>`;

/**
 * @summary Dev demo: the classic 12-column grid of detail templates (s1–s12, pad) in a detail
 * card, like the crew contract detail: s6 pairs with a taller cell, a row of s4, an s12 block,
 * and two cards inside one html component.
 * @class GO.dev.demo.DetailGrid
 * @extends Neo.container.Base
 */
class DetailGridDemo extends Container {
    static config = {
        className: 'GO.dev.demo.DetailGrid',
        cls      : ['go-detail-scroller'],
        layout   : {ntype: 'vbox', align: 'stretch'},
        style    : {maxWidth: '640px'},
        items    : [{
            ntype: 'component',
            cls  : ['go-card'],
            flex : 'none',
            html : cell('s6 pad', 'Contract ID', 'C-2026-0042')
                + cell('s6 pad', 'Rank', 'Chief Officer')
                + cell('s6 pad', 'Vessel', 'MV Northern Star<br>IMO 9876543<br>Flag: Malta')
                + cell('s6 pad', 'Sign on', '01-11-2026')
                + cell('s6 pad', 'Sign off', '28-02-2027')
                + cell('s4', 'Basic wage', '4,200.00')
                + cell('s4', 'Overtime', '850.00')
                + cell('s4', 'Leave pay', '600.00')
                + '<hr>'
                + cell('s12 pad', 'Remarks', 'Long text in an s12 cell wraps over the full width of the card, '
                    + 'below the floated rows above it.')
        }, {
            // cards inside one html component: each keeps the height of its floated cells
            ntype: 'component',
            flex : 'none',
            html : '<div class="go-card">' + cell('s6 pad', 'Nationality', 'Dutch') + cell('s6 pad', 'Born', '12-04-1988') + '</div>'
                + '<div class="go-card">' + cell('s4', 'Height', '182 cm') + cell('s4', 'Weight', '80 kg') + cell('s4', 'Shoe size', '44') + '</div>'
        }, {
            module   : PropertyList,
            title    : 'Status and table (cellsHtml, tableHtml)',
            reference: 'statusCard',
            flex     : 'none'
        }, {
            module   : PropertyList,
            title    : 'Detail table (tableHtml, labels)',
            reference: 'tableCard',
            flex     : 'none'
        }, {
            ntype: 'component',
            cls  : ['go-card', 'go-pad'],
            flex : 'none',
            html : '<p class="go-hint">.go-pre, .go-pre-scroll: a text block</p>'
                + '<pre class="go-pre go-pre-scroll">[Interface]\nPrivateKey = (hidden)\nAddress = 10.8.0.2/32\n\n[Peer]\nEndpoint = vpn.example.com:51820</pre>'
        }]
    }

    /**
     * @summary Fills the two PropertyLists and renames one, as a detail view does.
     */
    onConstructed() {
        super.onConstructed();

        const me = this;

        me.getReference('statusCard').setHtml(cellsHtml([
            ['s6 pad', 'Certificate', 'STCW Basic Safety'],
            ['s6 pad', 'Expiry', {html: statusHtml('03-01-2027 (expired)', 'danger')}],
            ['s4 pad go-stack', 'Status', {html: dotHtml('success', 'Online') + ' Online'}],
            ['s4 pad go-stack', 'Job status', {html: swatchHtml('E53935') + ' Overdue'}],
            ['s4 pad go-stack', 'Access', {html: statusHtml('Read-only', 'neutral', {chip: true}) + ' ' + statusHtml('OK', 'success', {chip: true})}],
            ['s6 pad', 'Issuer', {html: '<span class="go-muted">none</span>'}],
            ['s6 pad', 'Filling (limit 95 %)', {html: fillBarHtml(72, {limit: 95, title: '72 % full'}) + fillBarHtml(97, {limit: 95, tone: 'danger', title: '97 % full'})}],
            ['s6 pad', 'Pass rate (label)', {html: fillBarHtml(97, {tone: 'success', label: '97%'}) + fillBarHtml(81, {tone: 'warning', label: '81%'})}],
            ['s4 pad go-row-start', null, {html: statHtml('1,284', 'Reports')}],
            ['s4 pad', null, {html: statHtml('52,310', 'Messages')}],
            ['s4 pad', null, {html: statHtml('97.4%', 'DMARC Pass Rate', {tone: 'success'})}],
            ['s12 pad go-row-start', 'Note', {html: '<span class="go-hint">A cell with go-row-start begins a new row below the tallest cell above. Text: <span class="go-success">success</span>, <span class="go-warning">warning</span>, <span class="go-danger">danger</span>, <span class="go-info">info</span>, <strong>bold</strong>.</span>'}],
            ['s12 pad', 'Sign-offs', {block: true, html: tableHtml(['Name', 'Rank', {text: 'Days', cls: 'r'}],
                [['J. Smith', 'Master', {text: 120, cls: 'r'}], ['P. Novak', 'AB', {text: 64, cls: 'r'}]],
                {totals: ['Total', '', {text: 184, cls: 'r'}]})}]
        ]) + iconListHtml([
            // iconListHtml(): classic <div class="icons">, an icon per row or on the first row only
            {icon: 'payment', value: {html: '€ 1,210.00 · 03-12-2026 <a href="#dev">open</a>'}, label: 'Bank transfer · INV-2026-0042'},
            {icon: 'receipt', value: '€ 300.00 · 05-12-2026', label: 'Credit note allocation'},
            {icon: 'payments', value: 'Order MSG-118 · Handed to the bank', label: 'Execution date: 08-12-2026'},
            {value: 'Order MSG-119 · Cancelled', label: 'Execution date: -'}
        ]));

        me.getReference('tableCard').setHtml(tableHtml(null, [
            ['Port', 'Rotterdam'], ['Agent', 'North Sea Shipping B.V.'], ['ETA', '06-12-2026 14:00']
        ], {cls: 'labels'}));

        // Card title setter: a detail renames its card when the record changes
        me.getReference('tableCard').title = 'Port call PC-2026-118'
    }
}

export default Neo.setupClass(DetailGridDemo);
