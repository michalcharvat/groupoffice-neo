import Button         from '../button/Button.mjs';
import Container      from '../../node_modules/neo.mjs/src/container/Base.mjs';
import Toolbar        from '../../node_modules/neo.mjs/src/toolbar/Base.mjs';
import ModuleRegistry from '../ModuleRegistry.mjs';
import HeaderButton   from '../tab/HeaderButton.mjs';
import SettingsCards  from '../tab/SettingsCards.mjs';
import ConfirmDialog  from '../view/ConfirmDialog.mjs';
import Window         from '../Window.mjs';
import {notifyError}  from '../Notify.mjs';
import {t}            from '../Translate.mjs';
import {CORE_CARDS, mayManage} from './cards.mjs';

/**
 * @summary The System settings dialog: core and module settings cards on the left.
 *
 * System settings (go.systemsettings.Dialog), for anyone who may see a card (cards.mjs
 * maySeeSystemSettings()): the header user menu or "#systemsettings/<itemId>". Cards on the left: the core ones, then the cards
 * modules register (ModuleRegistry `systemSettings`, shared with My account):
 *
 *     ModuleRegistry.register({..., systemSettings: {
 *         title  : t('History'),
 *         icon   : 'history',                 // Material Symbols name, or iconCls: 'fa fa-…'
 *         panel  : () => import('./view/SystemSettingsPanel.mjs') // default export: a neo container
 *     }})
 *
 * A module's settings card extends GO.systemsettings.Panel (Module settings form);
 * any card may implement its interface (load, isModified, validate, save, needsReload).
 * Save validates all cards, saves the ones that implement save() and closes; when a card
 * reports needsReload (saved page title, colours, logo; changed modules) all windows reload.
 *
 * Fires `cardChange` {itemId} with the shown card, once its first card shows and on every
 * switch: the main view puts it in the address ("#systemsettings/<itemId>"), so a card can be linked.
 *
 * The core cards keep their order; the modules' cards follow A-Z by title under a separator line.
 */
class Dialog extends Window {
    static config = {
        className   : 'GO.systemsettings.Dialog',
        cls         : ['go-systemsettings-dialog'],
        title       : t('System settings'),
        modal       : true,
        resizable   : true,
        wrapperStyle: {
            height: '86vh',
            width : 'min(1200px, 100vw)'
        },
        containerConfig: {
            layout: {ntype: 'vbox', align: 'stretch'}
        },
        /**
         * Card to show first (itemId)
         * @member {String|null} activeItem=null
         */
        activeItem: null
    }

    /**
     * itemId of each card, in card order
     * @member {String[]} itemIds=[]
     */
    itemIds = []

    /**
     * The cards are added and the first one shows: card changes are reported from now on
     * @member {Boolean} cardsShown=false
     */
    cardsShown = false

    construct(config) {
        super.construct(config);

        let me = this;

        me.items = [{
            module   : SettingsCards,
            reference: 'cards',
            flex     : 1,
            items    : [],
            listeners: {activeIndexChange: () => me.fireCardChange()}
        }, {
            module: Toolbar,
            cls   : ['go-dialog-buttons'],
            flex  : 'none',
            items : [{
                ntype    : 'component',
                cls      : ['go-form-error'],
                reference: 'error',
                flex     : 1
            }, {
                module : Button,
                text   : t('Cancel'),
                handler: () => me.requestClose()
            }, {
                module   : Button,
                ui       : 'primary',
                reference: 'saveButton',
                disabled : true,
                text     : t('Save'),
                handler  : () => me.submit()
            }]
        }]
    }

    /**
     * @returns {GO.tab.SettingsCards}
     */
    get cards() {
        return this.getReference('cards')
    }

    /**
     * @returns {Neo.component.Base[]} the cards' panels
     */
    get panels() {
        return this.cards.getCardContainer().items.map(card => card.items[0])
    }

    async onConstructed() {
        super.onConstructed();

        let me = this;

        me.isLoading = t('Loading...');

        try {
            await me.addCards()
        } catch (e) {
            notifyError(me, e)
        }

        if (me.isDestroyed) {
            return
        }

        try {
            const index = me.cards.activeIndex;

            me.cardsShown = true;
            me.activeItem && me.showCard(me.activeItem);
            // another card: its activeIndexChange reports it
            me.cards.activeIndex === index && me.fireCardChange();

            // settled and async: a card whose load fails (even synchronously) must not stop the others or keep the mask up
            const results = await Promise.allSettled(me.panels.map(async panel => panel.load?.()));

            results.forEach(({status, reason}) => status === 'rejected' && console.error(reason))
        } finally {
            if (!me.isDestroyed) {
                me.isLoading = false;
                // a card that did not load can't be saved (SettingsPanel.save() refuses it)
                me.getReference('saveButton').disabled = false
            }
        }
    }

    /**
     * @summary Adds the core cards the user may see, then the modules' cards.
     * @protected
     */
    async addCards() {
        let me = this;

        const core = await Promise.all(CORE_CARDS().filter(card => card[4]()).map(async ([itemId, title, icon, load]) =>
                  ({itemId, title, icon, panel: (await load()).default})
              )),
              modules = await ModuleRegistry.loadSettingsPanels('systemSettings', mayManage);

        if (me.isDestroyed) {
            return
        }

        // the modules' cards (A-Z, loadSettingsPanels()) under a separator line
        [...core, ...modules].forEach(({itemId, title, icon, iconCls, panel, config}, index) => {
            me.itemIds.push(itemId);
            const card = me.cards.add({
                      module: Container,
                      cls   : ['go-settings-card'],
                      header: {module: HeaderButton, text: title, icon, iconCls, cls: index && index === core.length ? ['go-settings-group-start'] : []},
                      layout: {ntype: 'vbox', align: 'stretch'},
                      items : [{module: panel, flex: 1, ...config}]
                  }),
                  cardPanel = card.items[0];

            cardPanel.on({
                loaderror: ({error}) => me.showError(error.message || String(error)),
                // field errors show on the fields, the rest here
                saveerror: ({error}) => me.showError([error.message || String(error), ...cardPanel.unmappedErrors || []].join(' '))
            })
        })
    }

    /**
     * Fires `cardChange` with the active card's itemId, after the cards were added
     * @protected
     */
    fireCardChange() {
        let me     = this,
            itemId = me.itemIds[me.cards.activeIndex];

        me.cardsShown && itemId && me.fire('cardChange', {itemId})
    }

    /**
     * @param {String} itemId
     */
    showCard(itemId) {
        // the cards are still loading: onConstructed() shows it
        if (!this.cardsShown) {
            this.activeItem = itemId;
            return
        }

        let index = this.itemIds.indexOf(itemId);

        if (index < 0 && itemId) {
            // classic card ids are the module name ("history"), neo's "<package>-<name>"
            const matches = this.itemIds.filter(id => id.endsWith('-' + itemId));
            matches.length === 1 && (index = this.itemIds.indexOf(matches[0]))
        }

        index > -1 && this.cards.showCardAt(index)
    }

    /**
     * @summary Validates all cards, saves them under a "Saving..." mask and closes
     * @returns {Promise<Boolean>}
     */
    async submit() {
        let me     = this,
            button = me.getReference('saveButton'),
            panels = me.panels;

        if (button.disabled) {
            return false
        }

        button.disabled = true;
        me.showError('');

        try {
            // all cards: each invalid one is marked in the card list
            const valid   = await Promise.all(panels.map(async panel => !panel.validate || await panel.validate())),
                  invalid = valid.flatMap((ok, index) => ok ? [] : [index]);

            if (me.isDestroyed) {
                return false
            }

            me.cards.markInvalid(invalid);

            if (invalid.length) {
                me.cards.showCardAt(invalid[0]);
                me.showError(t('You have errors in your form. The invalid fields are marked.'));
                return false
            }

            // the classic look of a save: the dialog under a "Saving..." mask
            me.isLoading = t('Saving...');

            // one HTTP request: the client batches calls of the same tick
            const saving  = panels.filter(panel => panel.save),
                  results = await Promise.all(saving.map(panel => panel.save().catch(e => {
                      notifyError(me, e);
                      return false
                  })));

            if (me.isDestroyed) {
                return false
            }

            const failed = results.indexOf(false);

            if (failed > -1) {
                const index = panels.indexOf(saving[failed]);

                // a server-side error: the card is marked in the list too
                me.cards.markInvalid([index]);
                me.cards.showCardAt(index);
                return false
            }

            me.fire('save', {});
            me.close();
            return true
        } finally {
            if (!me.isDestroyed) {
                button.disabled = false;
                me.isLoading    = false
            }
        }
    }

    /**
     * Save failures show on their card (form errors) and here
     * @param {String} text
     */
    showError(text) {
        const error = this.getReference('error');
        error && (error.text = text)
    }

    /**
     * Close by the user (Cancel, X, Escape): asks before discarding changes
     */
    async requestClose() {
        let me = this;

        if (me.isClosing || me.isDestroyed) {
            return
        }

        const modified = await Promise.all(me.panels.map(panel => panel.isModified?.() || false));

        if (modified.some(Boolean)) {
            const discard = await ConfirmDialog.ask({
                appName : me.appName,
                windowId: me.windowId,
                message : t('Are you sure you want to close this window and discard your changes?')
            });

            if (!discard || me.isDestroyed) {
                return
            }
        }

        me.close()
    }

    /**
     * Settings apply on page load (go.systemsettings.Dialog reloads on close): all windows
     * reload when a card changed something that needs it (needsReload)
     */
    close(...args) {
        let me     = this,
            reload = !me.isClosing && !me.isDestroyed && me.panels.some(panel => panel.needsReload);

        super.close(...args);

        reload && Object.keys(Neo.apps || {}).forEach(windowId => Neo.Main.reloadWindow({windowId}))
    }

    closeOrHideAction() {
        this.requestClose()
    }

    onKeyDownEscape() {
        this.requestClose()
    }
}

export default Neo.setupClass(Dialog);
