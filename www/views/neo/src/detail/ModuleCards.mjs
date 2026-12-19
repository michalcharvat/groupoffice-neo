import Container      from '../../node_modules/neo.mjs/src/container/Base.mjs';
import ModuleRegistry from '../ModuleRegistry.mjs';

/**
 * @summary Cards other modules add to the detail of an entity (ModuleRegistry `detailCards`, classic modules'
 * Ext.override of a detail's addCustomFields()), shown below the custom fields: e.g. the ARES card of sf/ares in a
 * contact's detail. Each loader resolves to a module whose default export is the card class; a card has
 * setEntity(entity, entityId, record) and hides itself when it has nothing to show. A module whose card fails to
 * load is left out.
 *
 *     {module: ModuleCards, entityName: 'Contact', reference: 'moduleCards'}
 *     moduleCards.setEntity('Contact', id, contact)
 *
 * @class GO.detail.ModuleCards
 * @extends Neo.container.Base
 */
class ModuleCards extends Container {
    static config = {
        /**
         * @member {String} className='GO.detail.ModuleCards'
         * @protected
         */
        className: 'GO.detail.ModuleCards',
        baseCls  : ['go-module-cards', 'neo-container'],
        layout   : {ntype: 'vbox', align: 'stretch'},
        /**
         * Entity whose registered cards are shown, e.g. 'Contact'
         * @member {String|null} entityName=null
         */
        entityName: null
    }

    /**
     * Entity shown: {entity, entityId, record}
     * @member {Object|null} current=null
     */
    current = null

    /**
     * The module cards, once loaded
     * @member {Neo.component.Base[]} cards=[]
     */
    cards = []

    /**
     * ClassNames of the cards the layout of the detail hides (GO.ViewLayout): they do not load
     * @member {String[]} hiddenCards=[]
     */
    hiddenCards = []

    /**
     * True while the layout of the detail is edited: hidden cards load too
     * @member {Boolean} editingLayout=false
     */
    editingLayout = false

    /**
     * @summary Loads the cards the modules register for entityName.
     * @param {Object} config
     */
    construct(config) {
        super.construct(config);

        const loaders = ModuleRegistry.getConfigs('detailCards').map(c => c[this.entityName]).filter(Boolean);

        loaders.length && this.loadCards(loaders)
    }

    /**
     * @summary Adds the cards in the order of the modules, and points them to the entity shown meanwhile.
     * @param {Function[]} loaders
     * @returns {Promise<void>}
     * @protected
     */
    async loadCards(loaders) {
        const me      = this,
              classes = await Promise.all(loaders.map(load => Promise.resolve().then(load).then(m => m.default).catch(e => {
                  console.error('detailCards', me.entityName, e);
                  return null
              })));

        if (me.isDestroyed) {
            return
        }

        classes.filter(Boolean).forEach(module => {
            try {
                me.cards.push(me.add({module, flex: 'none'}));
                me.cards.at(-1).toggleCls('go-layout-hidden', me.hiddenCards.includes(me.cards.at(-1).className))
            } catch (e) {
                console.error('detailCards', me.entityName, e);
                return
            }

            me.updateCard(me.cards.at(-1))
        })
    }

    /**
     * @summary Points a card to the entity shown; a card that fails is hidden, and neither stops the other cards
     * nor the host's detail.
     * @param {Neo.component.Base} card
     * @protected
     */
    updateCard(card) {
        // a hidden card loads once it is shown (setLayout())
        if (card.layoutSkipped = !this.editingLayout && this.hiddenCards.includes(card.className)) {
            // lets go of the record shown before it was hidden
            try {
                Promise.resolve(card.setEntity(null, null, null)).catch(() => {})
            } catch (e) {}
            return
        }

        const {entity = null, entityId = null, record = null} = this.current || {},
              failed = e => {
                  console.error('detailCards', this.entityName, e);
                  !card.isDestroyed && (card.hidden = true)
              };

        try {
            Promise.resolve(card.setEntity(entity, entityId, record)).catch(failed)
        } catch (e) {
            failed(e)
        }
    }

    /**
     * @summary Hides the cards of the detail's layout, by className; a card shown again loads.
     * @param {String[]} hidden keys the layout hides
     * @param {Boolean} editing the layout is edited: hidden cards load too
     */
    setLayout(hidden, editing) {
        this.hiddenCards   = hidden;
        this.editingLayout = editing;

        this.cards.forEach(card => {
            card.toggleCls('go-layout-hidden', hidden.includes(card.className));
            card.layoutSkipped && this.updateCard(card)
        })
    }

    /**
     * @summary Shows the cards for an entity, or clears them.
     * @param {String|null} entity e.g. 'Contact'
     * @param {String|null} entityId
     * @param {Object|null} [record=null]
     */
    setEntity(entity, entityId, record = null) {
        this.current = entity && entityId ? {entity, entityId, record} : null;
        this.cards.forEach(card => this.updateCard(card))
    }
}

export default Neo.setupClass(ModuleCards);
