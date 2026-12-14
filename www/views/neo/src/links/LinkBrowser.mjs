import TextField from '../../node_modules/neo.mjs/src/form/field/Text.mjs';
import Toolbar   from '../../node_modules/neo.mjs/src/toolbar/Base.mjs';
import client    from '../jmap/Client.mjs';
import {escapeHtml} from '../Format.mjs';
import {notifyError} from '../Notify.mjs';
import {t} from '../Translate.mjs';
import Window    from '../Window.mjs';
import AddLinkButton from './AddLinkButton.mjs';
import EntityGrid, {matchesEntities} from './EntityGrid.mjs';
import {loadLinks, onLinkListClick, renderLinks} from './links.mjs';

/**
 * @summary All links of an entity (GOUI LinkBrowser, ExtJS go.links.LinkBrowser): grouped by type, filtered
 * by the link types on the left (GO.links.EntityGrid) and a search field, "+" links more items, a row opens
 * its item, the icons at the end edit the link's description (GO.links.EditLinkDialog) and unlink.
 *
 * Not ported from GOUI: the preview pane (the item opens in its module instead).
 * @class GO.links.LinkBrowser
 * @extends GO.Window
 */
class LinkBrowser extends Window {
    static config = {
        className: 'GO.links.LinkBrowser',
        cls      : ['go-link-browser'],
        modal    : true,
        resizable: true,
        title    : t('Links'),
        wrapperStyle: {height: '70vh', width: 'min(920px, 96vw)'},
        containerConfig: {
            layout: {ntype: 'vbox', align: 'stretch'}
        },
        /**
         * @member {String|null} entity=null e.g. "Note"
         */
        entity: null,
        /**
         * @member {String|Number|null} entityId=null
         */
        entityId: null
    }

    /**
     * All links of the entity: [{link, to}]
     * @member {Object[]} links=[]
     */
    links = []

    /**
     * The rendered (filtered) links
     * @member {Object[]} shown=[]
     */
    shown = []

    /**
     * @summary Builds the type list, the search toolbar with the add button and the link list; reloads on Link changes.
     */
    construct(config) {
        super.construct(config);

        let me = this;

        me.items = [{
            ntype : 'container',
            flex  : 1,
            layout: {ntype: 'hbox', align: 'stretch'},
            items : [{
                module   : EntityGrid,
                reference: 'entityGrid',
                cls      : ['go-select-search-types'],
                flex     : 'none',
                listeners: {entitiesChange: () => me.renderList()}
            }, {
                ntype : 'container',
                flex  : 1,
                layout: {ntype: 'vbox', align: 'stretch'},
                items : [{
                    module: Toolbar,
                    cls   : ['go-border-bottom'],
                    flex  : 'none',
                    items : [{
                        module         : TextField,
                        reference      : 'searchField',
                        flex           : 1,
                        hideLabel      : true,
                        autoComplete   : false,
                        placeholderText: t('Search') + '...'
                    }, {
                        module   : AddLinkButton,
                        reference: 'addButton',
                        icon     : 'add',
                        // GO 26 classic cls "primary": the GO.button.SplitButton look (AddLinkButton extends Button)
                        cls      : ['go-split-button'],
                        ui       : 'primary'
                    }]
                }, {
                    ntype    : 'component',
                    reference: 'list',
                    cls      : ['go-links', 'go-link-browser-list'],
                    flex     : 1,
                    html     : ''
                }]
            }]
        }];

        client.watch(['Link']);

        me.removeStateListener = client.on('stateChange', ({changed}) => {
            changed.includes('Link') && me.reload()
        })
    }

    /**
     * @summary Wires the add button, the search, the type list and the row clicks and loads the links.
     */
    onConstructed() {
        super.onConstructed();

        let me = this;

        me.getReference('addButton').setEntity(me.entity, me.entityId);
        me.getReference('addButton').on('linked', () => me.reload());
        me.getReference('searchField').on('change', () => me.renderList());

        me.getReference('list').addDomListeners({
            click: ({path}) => {
                // the dialog is modal: close it when the item opens in its module
                if (!path.some(node => node.cls?.includes('go-link-unlink') || node.cls?.includes('go-link-edit'))) {
                    const row = path.find(node => node.cls?.includes('go-link'));
                    row && !row.cls.includes('go-link-static') && me.timeout(0).then(() => me.close())
                }

                onLinkListClick(me, me.shown, path)
                    .then(deleted => deleted && !me.isDestroyed && me.reload())
                    .catch(e => notifyError(me, e))
            },
            scope: me
        });

        me.reload()
    }

    destroy(...args) {
        this.removeStateListener?.();
        super.destroy(...args)
    }

    async reload() {
        let me         = this,
            generation = me.generation = (me.generation || 0) + 1;

        try {
            const links = await loadLinks(me.entity, me.entityId);

            if (!me.isDestroyed && generation === me.generation) {
                me.links = links;
                me.renderList()
            }
        } catch (e) {
            if (!me.isDestroyed && generation === me.generation) {
                me.getReference('list').html = `<div class="go-empty">${escapeHtml(e.message || String(e))}</div>`
            }
        }
    }

    /**
     * @summary Shows the links of the checked types that match the search text.
     */
    renderList() {
        let me       = this,
            text     = String(me.getReference('searchField').value || '').trim().toLowerCase(),
            entities = me.getReference('entityGrid').getEntities();

        me.shown = me.links.filter(({link, to}) => matchesEntities(entities, link.toEntity, to?.filter) &&
            (!text || [to?.name, to?.description, link.description].some(v => v && String(v).toLowerCase().includes(text))));

        me.getReference('list').html = me.shown.length
            ? renderLinks(me.shown, {edit: true})
            : `<div class="go-empty">${escapeHtml(t('No items found'))}</div>`
    }
}

export default Neo.setupClass(LinkBrowser);
