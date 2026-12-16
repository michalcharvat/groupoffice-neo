import Container from '../../node_modules/neo.mjs/src/container/Base.mjs';
import Button    from '../button/Button.mjs';
import client    from '../jmap/Client.mjs';
import {getState, setState} from '../State.mjs';
import {t} from '../Translate.mjs';

/**
 * @summary Collapsible card of a detail view, like the panels go.detail.Panel adds below an
 * entity (Comments, Files, History): a title row with a collapse button over a body.
 *
 * Subclasses implement createBody() (item configs), loadData(entity, entityId, record),
 * showData(data) and clearData().
 * They reload when the server reports a change of their `watch` entities.
 *
 * `header: false` leaves out the title row: a card of its body only. `tools` adds buttons to the title row.
 *
 * Configured `items` fill the body after createBody()'s, so a window or form gets a titled,
 * collapsible block of its own components (no subclass needed):
 *
 *     {module: Card, title: t('Document lines'), items: [{module: GridPanel, …}]}
 * @class GO.detail.Card
 * @extends Neo.container.Base
 */
class Card extends Container {
    static config = {
        className: 'GO.detail.Card',
        baseCls  : ['go-detail-card', 'go-card', 'neo-container'],
        layout   : {ntype: 'vbox', align: 'stretch'},
        /**
         * Title in the header; can change after construction (`card.title = record.name`)
         * @member {String} title_=''
         * @reactive
         */
        title_: '',
        /**
         * localStorage state id for the collapsed state (ExtJS stateId, e.g. "files-detail")
         * @member {String|null} stateId=null
         */
        stateId: null,
        /**
         * Starts collapsed while stateId has no saved state (ExtJS `collapsed: true` with `stateful`)
         * @member {Boolean} collapsed=false
         */
        collapsed: false,
        /**
         * False: no title row (and so no collapse button), the body only, e.g. a summary card whose cells name
         * themselves; `collapsed` and a saved collapsed state are ignored then
         * @member {Boolean} header=true
         */
        header: true,
        /**
         * Entities whose changes reload the card
         * @member {String[]} watch=[]
         */
        watch: [],
        /**
         * Session capability of the module the card belongs to (e.g. 'go:community:history'):
         * without it the card stays hidden (26.x adds comments, files and history only for
         * users with access to the module)
         * @member {String|null} capability=null
         */
        capability: null,
        /**
         * Item configs of the title row, left of the collapse button (e.g. a refresh button), after createTools()'s
         * @member {Object[]} tools=[]
         */
        tools: []
    }

    /**
     * Triggered before the hidden config gets changed
     * @param {Boolean} value
     * @returns {Boolean}
     * @protected
     */
    beforeSetHidden(value) {
        return value || !this.isAvailable()
    }

    /**
     * @returns {Boolean} the user has access to the card's module (see capability)
     */
    isAvailable() {
        return !this.capability || client.hasCapability(this.capability)
    }

    /**
     * Entity shown: {entity, entityId, record}
     * @member {Object|null} current=null
     */
    current = null

    /**
     * @summary Builds the header (title, tools, collapse button) and the body, and watches the `watch` entities.
     * @param {Object} config
     */
    construct(config) {
        super.construct(config);

        let me = this;

        // the configured items go into the body; neo creates them only in onConstructed()
        const bodyItems = [...me.createBody(), ...Array.isArray(config.items) ? config.items : []];

        me.items = [{
            ntype : 'container',
            cls   : ['go-detail-card-header'],
            flex  : 'none',
            hidden: !me.header,
            layout: {ntype: 'hbox', align: 'center'},
            // a direct handle, no reference: a card with reference 'cardTitle' would find itself
            items : [me.titleCmp = Neo.ntype({
                ntype   : 'component',
                tag     : 'h3',
                flex    : 1,
                text    : me.title,
                appName : me.appName,
                windowId: me.windowId
            }), ...me.createTools(), ...me.tools, {
                module   : Button,
                icon     : me.collapsed ? 'expand_more' : 'expand_less',
                reference: 'collapseButton',
                tooltip  : me.collapsed ? t('Expand') : t('Collapse'),
                handler  : () => me.setCollapsed(!me.collapsed)
            }]
        }, {
            ntype    : 'container',
            reference: 'body',
            cls      : ['go-detail-card-body'],
            hidden   : me.header && me.collapsed,
            layout   : {ntype: 'vbox', align: 'stretch'},
            // the card grows with its content: no item shrinks (a squeezed button row clips)
            // an instance is kept as it is: a copy would not be the component its owner holds
            items    : bodyItems.map(item => Neo.typeOf(item) === 'NeoInstance' ? item : {flex: 'none', ...item})
        }];

        if (me.watch.length) {
            client.watch(me.watch);

            me.removeStateListener = client.on('stateChange', ({changed}) => {
                if (me.current && changed.some(e => me.watch.includes(e))) {
                    me.reload()
                }
            })
        }
    }

    /**
     * @summary Shows a new title in the header (the h3 exists once constructed).
     * @param {String} value
     * @param {String} oldValue
     */
    afterSetTitle(value, oldValue) {
        if (this.titleCmp) {
            this.titleCmp.text = value
        }
    }

    /**
     * @returns {Promise<void>} resolves once the saved collapsed state is applied
     */
    onConstructed() {
        super.onConstructed();
        return this.restoreCollapsed()
    }

    /**
     * Applies the saved collapsed state of stateId; without one the `collapsed` config stays
     */
    async restoreCollapsed() {
        let me = this;

        if (me.stateId && me.header !== false) {
            const {collapsed = me.collapsed} = await getState(me.stateId, me.windowId);
            // a toggle during the read is newer than the saved state
            me.isDestroyed || me.toggled || me.setCollapsed(!!collapsed, false)
        }
    }

    destroy(...args) {
        this.removeStateListener?.();
        super.destroy(...args)
    }

    /**
     * @returns {Object[]} buttons left of the collapse button
     */
    createTools() {
        return []
    }

    /**
     * @returns {Object[]}
     */
    createBody() {
        return []
    }

    /**
     * @param {Boolean} collapsed
     * @param {Boolean} save=true
     */
    setCollapsed(collapsed, save=true) {
        let me     = this,
            button = me.getReference('collapseButton');

        // without a header nothing could expand it again (CustomFieldRelationGrid collapses on its first load)
        if (me.header === false) {
            return
        }

        me.toggled   = me.toggled || save;
        me.collapsed = collapsed;
        me.getReference('body').hidden = collapsed;
        button.icon    = collapsed ? 'expand_more' : 'expand_less';
        button.tooltip = collapsed ? t('Expand') : t('Collapse');

        save && me.stateId && setState(me.stateId, {collapsed}, me.windowId)
    }

    /**
     * Shows the card for an entity, or clears it
     * @param {String|null} entity e.g. "Note"
     * @param {String|null} entityId
     * @param {Object|null} record
     */
    setEntity(entity, entityId, record=null) {
        let me = this;

        // without the module nothing is loaded (the server would refuse it)
        me.current = entity && entityId && me.isAvailable() ? {entity, entityId, record} : null;
        me.reload()
    }

    reload() {
        // every reload (entity change or push) supersedes the pending ones
        let me         = this,
            generation = me.generation = (me.generation || 0) + 1,
            {current}  = me;

        if (!current) {
            me.clearData();
            return
        }

        me.loadData(current.entity, current.entityId, current.record)
            .then(data => !me.isDestroyed && generation === me.generation && me.showData(data))
            .catch(e => !me.isDestroyed && generation === me.generation && me.showError(e))
    }

    /**
     * @returns {Promise<*>} data for render()
     */
    async loadData(entity, entityId, record) {
        return null
    }

    /**
     * @param {*} data result of loadData()
     */
    showData(data) {}

    clearData() {}

    showError(e) {
        console.error(e)
    }
}

export default Neo.setupClass(Card);
