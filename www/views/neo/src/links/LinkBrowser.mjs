import TextField from '../../node_modules/neo.mjs/src/form/field/Text.mjs';
import Toolbar   from '../../node_modules/neo.mjs/src/toolbar/Base.mjs';
import client    from '../jmap/Client.mjs';
import {escapeHtml} from '../Format.mjs';
import {t} from '../Translate.mjs';
import Window    from '../Window.mjs';
import AddLinkButton from './AddLinkButton.mjs';
import EntityGrid, {matchesEntities} from './EntityGrid.mjs';
import {loadLinks, onLinkListClick, renderLinks} from './links.mjs';
import {detailViewLoader, wireLinkDetail} from './LinkDetailWindow.mjs';
import {resolveRoute} from './linkTypes.mjs';

/**
 * @summary All links of an entity (GOUI LinkBrowser, ExtJS go.links.LinkBrowser): grouped by type, filtered
 * by the link types on the left (GO.links.EntityGrid) and a search field, "+" links more items, the icons at
 * the end edit the link's description (GO.links.EditLinkDialog) and unlink.
 *
 * A row click shows the item in the preview pane on the right when its module registers a detail view
 * (ModuleRegistry `detailViews`, ExtJS `linkDetail`), else it opens the item in its module; "Open" in the row
 * menu always opens it there.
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
        wrapperStyle: {height: '70vh', width: 'min(1200px, 96vw)'},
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
            }, {
                // preview(): the detail view of the clicked link
                ntype    : 'container',
                reference: 'preview',
                cls      : ['go-link-browser-preview'],
                flex     : 1,
                hidden   : true,
                layout   : 'fit',
                items    : []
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
            click: ({path}) => onLinkListClick(me, me.shown, path, {
                onChange: () => me.isDestroyed || me.reload(),
                onRow   : item => me.preview(item),
                // the dialog is modal: close it when the item opens in its module
                onOpen  : ({link}) => (resolveRoute(link.toEntity, link.toId) || detailViewLoader(link.toEntity)) && me.timeout(0).then(() => me.close())
            }),
            scope: me
        });

        me.reload()
    }

    /**
     * @summary Shows the item of a link in the preview pane (ExtJS go.links.LinkBrowser load()).
     * @param {Object} item {link, to}
     * @returns {Boolean} false when no module registers a detail view for its entity
     */
    preview({link}) {
        let me   = this,
            load = detailViewLoader(link.toEntity);

        if (!load) {
            return false
        }

        const generation = me.previewGeneration = (me.previewGeneration || 0) + 1;

        load().then(({default: detailClass}) => {
            if (me.isDestroyed || generation !== me.previewGeneration) {
                return
            }

            const pane = me.getReference('preview');

            pane.removeAll();

            // a new detail per item: the home button depends on the item
            const detail = pane.add({module: detailClass});

            wireLinkDetail(detail, link.toId, {
                open   : () => me.openInModule(link),
                deleted: () => { me.isDestroyed || (pane.hidden = true) }
            });

            pane.hidden = false;
            detail.load(link.toId)
        }).catch(e => {
            console.error('LinkBrowser preview', e);
            // no stale preview of the previous row
            me.isDestroyed || generation !== me.previewGeneration || (me.getReference('preview').hidden = true)
        });

        return true
    }

    /**
     * @summary Opens the item in its module and closes the browser (modal); nothing happens when no module shows it.
     * @param {Object} link
     */
    openInModule(link) {
        const route = resolveRoute(link.toEntity, link.toId);

        if (route) {
            Neo.Main.setRoute({value: route, windowId: this.windowId});
            this.close()
        }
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
            ? renderLinks(me.shown, {id: me.id, edit: true})
            : `<div class="go-empty">${escapeHtml(t('No items found'))}</div>`
    }
}

export default Neo.setupClass(LinkBrowser);
