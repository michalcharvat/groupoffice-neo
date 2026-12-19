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
        cls      : ['go-detail-property-list'],
        hidden   : true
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
        this.hidden = !lines?.length
    }

    /**
     * @summary Shows cells (detail/cells.mjs cellsHtml()), hides the card without any. A cell with a `field` key in its
     * options can be hidden by the layout of the detail (GO.ViewLayout `hiddenFields`); while the layout is edited it
     * shows dimmed. Cells without a key always show.
     * @param {Array<Array|Object>} cells [cls, label, value, {field, id, action}] each, or {heading}; falsy ones are left out
     */
    setCells(cells) {
        const panel = this.up({isDetailPanel: true});

        this.setHtml(cellsHtml((cells || []).map(cell => {
            const field = Array.isArray(cell) && cell[3]?.field;

            if (!field || !panel) {
                return cell
            }

            panel.registerLayoutField(field, cell[1]);

            if (panel.isLayoutHidden(field, 'hiddenFields')) {
                return null
            }

            return panel.viewLayout.hiddenFields?.includes(field) ? [cell[0] + ' go-layout-hidden', ...cell.slice(1)] : cell
        })))
    }

    /**
     * @summary Shows trusted HTML instead of lines, hides the card for ''.
     * @param {String} html
     */
    setHtml(html) {
        this.getReference('lines').records = [];
        this.getReference('html').html = html || '';
        this.hidden = !html
    }
}

export default Neo.setupClass(PropertyList);
