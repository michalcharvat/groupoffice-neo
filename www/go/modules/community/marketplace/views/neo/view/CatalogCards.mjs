import {escapeHtml}  from '../../../../../../../views/neo/src/Format.mjs';
import ModuleTiles   from '../../../../../../../views/neo/src/systemsettings/ModuleTiles.mjs';
import {translator}  from '../../../../../../../views/neo/src/Translate.mjs';
import {availabilityHtml, installedHtml, licenseHtml, priceHtml, typeLabel, versionHtml} from '../render.mjs';

const t = translator('community', 'marketplace');

/**
 * @summary The card view of one repository's catalogue (classic CatalogGrid.js DataView): a tile per product in the
 * look of the core module tiles (System settings → Modules), with the logo (or the type icon), name, type,
 * description, versions, availability, license and price, and a ⋮ that fires `menu` {record, target} when the row
 * has actions.
 *
 *     {module: CatalogCards, branches, goVersion, records: rows, listeners: {menu: ({record, target}) => …}}
 *
 * @class GO.community.marketplace.view.CatalogCards
 * @extends GO.systemsettings.ModuleTiles
 */
class CatalogCards extends ModuleTiles {
    static config = {
        className: 'GO.community.marketplace.view.CatalogCards',
        /**
         * Every GO branch the repository publishes for (availability chips)
         * @member {String[]} branches=[]
         */
        branches: [],
        /**
         * This instance's GO branch
         * @member {String|null} goVersion=null
         */
        goVersion: null
    }

    /**
     * @summary Listens to the ⋮ of the tiles (plain vdom buttons: core tiles use GO.button.Button, without a delegate).
     * @param {Object} config
     */
    construct(config) {
        super.construct(config);

        const me = this;

        me.addDomListeners({click: me.onButtonClick, delegate: '.go-module-tile-icon-button', scope: me})
    }

    /**
     * @summary Draws the tiles, or the empty text.
     * @protected
     */
    render_() {
        const me = this;

        me.vdom.cn = me.records.length
            ? [{cls: ['go-module-tiles-grid'], cn: me.records.map((row, index) => me.createTile(row, index))}]
            : [{cls: ['go-empty'], cn: [{tag: 'h3', text: t('No items to display')}]}];

        me.update()
    }

    /**
     * @summary The tile of one product.
     * @param {Object} row catalogue row (catalog.mjs buildRows())
     * @param {Number} index position in `records`: ids come from the vendor, so the button's id doesn't use them
     * @returns {Object} vdom
     * @protected
     */
    createTile(row, index) {
        const me      = this,
              line    = (label, html) => `<div>${escapeHtml(label)}: ${html}</div>`,
              details = [
                  line(t('Latest version'), versionHtml(row.latestVersion)),
                  line(t('Installed version'), installedHtml(row)),
                  row.moduleName ? line(t('Availability'), availabilityHtml(row, me.branches, me.goVersion)) : '',
                  licenseHtml(row) ? `<div>${licenseHtml(row)}</div>` : ''
              ].join('');

        return {
            cls: ['go-module-tile'],
            cn : [
                {cls: ['go-module-tile-chips'], html: priceHtml(row)},
                row.logoUrl
                    ? {cls: ['go-module-tile-icon'], style: {backgroundImage: `url("${row.logoUrl}")`}}
                    : {cls: ['go-module-tile-icon'], cn: [{tag: 'span', cls: ['go-icon'], style: {fontSize: '4.8rem', color: 'var(--c-primary)'}, text: row.type === 'collection' ? 'collections' : 'extension'}]},
                {cls: ['go-module-tile-name'], text: row.title},
                {cls: ['go-hint'], text: typeLabel(row)},
                {cls: ['go-module-tile-description'], text: row.description},
                {cls: ['go-hint'], html: details},
                {cls: ['go-module-tile-buttons'], removeDom: !row.actions.length, cn: [
                    {flex: 1, cls: ['go-module-tile-spacer']},
                    {
                        tag          : 'button',
                        type         : 'button',
                        id           : `${me.id}__menu__${index}`,
                        cls          : ['go-module-tile-button', 'go-module-tile-icon-button'],
                        title        : t('Actions'),
                        'aria-label' : t('Actions'),
                        'data-key'   : index,
                        'data-action': 'menu',
                        cn           : [{tag: 'span', cls: ['go-icon'], text: 'more_vert'}]
                    }
                ]}
            ]
        }
    }

    /**
     * @summary A ⋮ click: fires `menu` with the row and the button to align the menu to.
     * @param {Object} data neo DOM event
     * @protected
     */
    onButtonClick(data) {
        const button = data.path?.find(node => node.data?.action),
              record = button && this.records[Number(button.data.key)];

        record && this.fire('menu', {record, target: button.id})
    }
}

export default Neo.setupClass(CatalogCards);
