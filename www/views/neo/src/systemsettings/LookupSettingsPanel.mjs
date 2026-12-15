import Container       from '../../node_modules/neo.mjs/src/container/Base.mjs';
import TabContainer    from '../../node_modules/neo.mjs/src/tab/Container.mjs';
import SettingsCards   from '../tab/SettingsCards.mjs';
import LookupListPanel from './LookupListPanel.mjs';

/**
 * @summary Tabs of lookup lists: one tab per lookup definition, each a LookupListPanel (or the
 * definition's `panel`). The body of a LookupSettingsDialog and of a module's System settings card
 * (ModuleRegistry `systemSettings: {lookups}`). The lists save right away. A change in one list
 * reloads the others (they may show names from it).
 *
 * A lookup definition is the config of its LookupListPanel plus:
 * - itemId, tab: tab id and title; with left tabs also the list's toolbarTitle unless the definition sets one
 * - panel: a LookupListPanel subclass (or any panel with load()) to use instead
 *
 *     {module: LookupSettingsPanel, lookups: [{itemId: 'service', tab: t('Services'), entity: 'PortService', ...}]}
 */
class LookupSettingsPanel extends Container {
    static config = {
        className: 'GO.systemsettings.LookupSettingsPanel',
        // baseCls: a card's own cls (My account sets go-form-card) must not drop the SCSS hook
        baseCls  : ['go-lookup-settings-panel', 'neo-container'],
        layout   : {ntype: 'vbox', align: 'stretch'},
        /**
         * The lookup definitions, in tab order (see above)
         * @member {Object[]} lookups=[]
         */
        lookups: [],
        /**
         * 'top' in a System settings card, 'left' in the LookupSettingsDialog
         * @member {String} tabBarPosition='top'
         */
        tabBarPosition: 'top'
    }

    /**
     * @summary One tab per lookup definition.
     * @param {Object} config
     */
    construct(config) {
        super.construct(config);

        const me = this;

        me.items = [{
            // the left card list of System settings (and its phone pages); top tabs keep neo's look
            module             : me.tabBarPosition === 'left' ? SettingsCards : TabContainer,
            reference          : 'cards',
            flex               : 1,
            tabBarPosition     : me.tabBarPosition,
            removeInactiveCards: false,
            items              : me.lookups.map(({itemId, tab, panel, ...lookup}) => ({
                module: Container,
                cls   : ['go-settings-card'],
                header: {text: tab},
                layout: {ntype: 'vbox', align: 'stretch'},
                // left tabs (the dialog): the tab's name at the left of the list's toolbar says which list it is; top
                // tabs already show it right above. A lookup may set its own
                items : [{module: panel || LookupListPanel, reference: 'lookup-' + itemId, flex: 1,
                    ...me.tabBarPosition === 'left' ? {toolbarTitle: tab} : {}, ...lookup}]
            }))
        }]
    }

    /**
     * @summary The lookup panels, in tab order.
     * @returns {GO.systemsettings.LookupListPanel[]}
     */
    get panels() {
        return this.getReference('cards').getCardContainer().items.map(card => card.items[0])
    }

    /**
     * @summary A change in one list reloads the others.
     */
    onConstructed() {
        super.onConstructed();

        const panels = this.panels;

        panels.forEach(panel => panel.on('change', () =>
            panels.forEach(other => other !== panel && !other.isDestroyed && other.load())))
    }

    /**
     * @summary Loads every list (the System settings dialog calls it when it opens).
     * @returns {Promise}
     */
    load() {
        return Promise.all(this.panels.map(panel => panel.load()))
    }

    /**
     * @summary Loads every list when a My account card loads its user (UserSettingsDialog calls onLoad()).
     * @returns {Promise}
     */
    onLoad() {
        return this.load()
    }
}

export default Neo.setupClass(LookupSettingsPanel);
