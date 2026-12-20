import DescriptionList from '../component/DescriptionList.mjs';
import Card            from './Card.mjs';
import {cellsHtml}     from './cells.mjs';

/**
 * @summary A collapsible detail section of label / value lines (a classic go.detail.Panel
 * XTemplate panel), filled by its detail view instead of loading by itself. Hidden while it has
 * no lines (or no HTML).
 *
 * Named after ExtJS go.detail.PropertyList; the detail view sets the lines, the card does not load them.
 *
 *     {module: PropertyList, title: t('Voyage'), stateId: 'amd-crew-voyage-detail-voyage', reference: 'voyageCard'}
 *     card.setLines([[t('Vessel'), 'Baltic Star'], [t('Member'), {html: '<a …>…</a>'}]])
 *     card.setLines(null)   // hides it
 *     card.setHtml('<table>…</table>')   // trusted HTML instead (escape the data)
 *     card.setHtml(cellsHtml([['s6 pad', t('Vessel'), name]]))   // classic grid cells (detail/cells.mjs)
 *     card.setCells([['s6 pad', t('IMO'), imo, {field: 'imo'}]])   // cells; a `field` key lets the layout hide it
 *
 * A **field card** (`fields`): the detail fills it with the fields its entity declares (ModuleRegistry `detailFields`)
 * after renderRecord(), placed by the layout (GO.ViewLayout resolveFields()); the detail does not set its content.
 * `columns` gives the ordinary width of its fields (2 = s6), a field names its own `span` only when it differs:
 *
 *     {module: PropertyList, reference: 'companyCard', title: t('Company'), columns: 2,
 *      fields: ['IBAN', 'BIC', {key: 'notes', span: 12}, {key: 'debtorNumber', rowStart: true}]}
 *
 * `look: 'lines'` renders the fields as setLines() does (a <dl>, for a detail that shows lines today); the layout
 * orders and removes them, the editor offers no columns or widths for it:
 *
 *     {module: PropertyList, reference: 'card', look: 'lines', fields: ['start', 'due', 'description']}
 *
 * In the lines look a field whose value is an array shows one label with a value each (setLines([[label, ...values]])),
 * e.g. several {email} values that each open the composer.
 * @class GO.detail.PropertyList
 * @extends GO.detail.Card
 */
class PropertyList extends Card {
    static config = {
        /**
         * @member {String} className='GO.detail.PropertyList'
         * @protected
         */
        className: 'GO.detail.PropertyList',
        // a `cls` of the caller adds to these (first, so a list without a cls renders as before)
        baseCls  : ['go-detail-property-list', 'go-detail-card', 'go-card', 'neo-container'],
        hidden   : true,
        /**
         * Field card: the declared fields it shows by default, keys or {key, span 1-12, rowStart}; null: content set by
         * the detail
         * @member {Array<String|Object>|null} fields=null
         */
        fields: null,
        /**
         * Field card: columns 1-4, the default width of its fields (12 / columns)
         * @member {Number} columns=2
         */
        columns: 2,
        /**
         * Field card: 'cells' (grid cells, widths by `columns` and spans) or 'lines' (the label / value lines of
         * setLines(), ordered and hidden by the layout; no columns or widths)
         * @member {String} look='cells'
         */
        look: 'cells',
        /**
         * Stays shown without lines or HTML (a card whose header carries content of its own); the detail sets `hidden`
         * @member {Boolean} keepVisible=false
         */
        keepVisible: false
    }

    /**
     * @summary A field card: the detail fills it with declared fields. Only a PropertyList with `fields` is one; another
     * card may use a `fields` config for its own purpose (a grid's model).
     * @returns {Boolean}
     */
    get isFieldCard() {
        return !!this.fields
    }

    /**
     * @summary The description list of the lines and the HTML of a table.
     * @returns {Object[]}
     */
    createBody() {
        return [
            {module: DescriptionList, reference: 'lines'},
            {ntype: 'component', reference: 'html', cls: ['go-detail-property-list-html'], html: ''}
        ]
    }

    /**
     * @summary Shows the lines, hides the card for null or none.
     * @param {Array[]|null} lines [label, value] pairs, value text or {html}
     */
    setLines(lines) {
        this.getReference('lines').records = lines || [];
        this.getReference('html').html = '';
        this.keepVisible || (this.hidden = !lines?.length)
    }

    /**
     * @summary Shows cells (detail/cells.mjs cellsHtml()), hides the card without any. A cell with a `field` key in its
     * options can be hidden by the layout of the detail (GO.ViewLayout `hiddenFields`); while the layout is edited it
     * shows dimmed. Cells without a key always show.
     * @param {Array<Array|Object>} cells [cls, label, value, {field, id, action}] each, or {heading}; falsy ones are left out
     */
    setCells(cells) {
        const me    = this,
              panel = me.up({isDetailPanel: true});

        me.setHtml(cellsHtml((cells || []).map(cell => {
            const field = Array.isArray(cell) && cell[3]?.field;

            if (!field || !panel) {
                return cell
            }

            panel.registerLayoutField(field, cell[1], me.layoutCardKey());

            if (panel.isLayoutHidden(field, 'hiddenFields')) {
                return null
            }

            return panel.viewLayout.hiddenFields?.includes(field) ? [cell[0] + ' go-layout-hidden', ...cell.slice(1)] : cell
        })))
    }

    /**
     * @summary The layout key of the detail card this list is in (itself or a container above it), for the editor.
     * @returns {String|null}
     */
    layoutCardKey() {
        let item = this;

        while (item && !item.layoutKey) {
            item = Neo.getComponent(item.parentId)
        }

        return item?.layoutKey || null
    }

    /**
     * @summary Shows trusted HTML instead of lines, hides the card for ''.
     * @param {String} html
     */
    setHtml(html) {
        this.getReference('lines').records = [];
        this.getReference('html').html = html || '';
        this.keepVisible || (this.hidden = !html)
    }
}

export default Neo.setupClass(PropertyList);
