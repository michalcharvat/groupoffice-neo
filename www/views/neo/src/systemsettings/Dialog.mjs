import Button         from '../button/Button.mjs';
import Toolbar        from '../../node_modules/neo.mjs/src/toolbar/Base.mjs';
import ModuleRegistry from '../ModuleRegistry.mjs';
import DeferredCard   from '../tab/DeferredCard.mjs';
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
 * Only the shown card loads (GO.tab.DeferredCard): its panel is imported, created and load()ed when the card
 * first shows, so opening the dialog costs one card. The list names every card from the registry.
 * Save validates the cards that were opened, saves the ones that implement save() and closes; cards never
 * opened are left alone. When a card reports needsReload (saved page title, colours, logo; changed modules)
 * all windows reload.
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
     * The import error shown in the footer, cleared when a retry succeeds
     * @member {String|null} importError=null
     */
    importError = null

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
            listeners: {
                activeIndexChange: () => me.fireCardChange(),
                // the panel's import failed: the card stays empty, a click on it tries again
                cardError        : ({error}) => me.showError(me.importError = error.message || String(error))
            }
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
     * @returns {Neo.component.Base[]} the panels of the cards that were opened and loaded, in card order
     */
    get panels() {
        return this.cards.getCardContainer().items.map(card => card.panel).filter(Boolean)
    }

    /**
     * @param {Neo.component.Base} panel
     * @returns {Number} the index of the panel's card
     */
    indexOfPanel(panel) {
        return this.cards.getCardContainer().items.findIndex(card => card.panel === panel)
    }

    async onConstructed() {
        super.onConstructed();

        let me = this;

        me.isLoading = t('Loading...');

        try {
            // the opener listens to cardChange only once Neo.create() returned
            await Promise.resolve();

            if (me.isDestroyed) {
                return
            }

            me.addCards();

            const index  = me.cards.activeIndex,
                  target = me.activeItem ? me.indexOfCard(me.activeItem) : -1,
                  shown  = target > -1 ? target : index;

            me.cardsShown = true;
            // also when it is the active one: on a phone the card's page instead of the list
            target > -1 && me.cards.showCardAt(target);
            // another card: its activeIndexChange reports it
            shown === index && me.fireCardChange();

            // the card masks itself from now on; Save waits for the shown card (by its index: the tab container may
            // apply a new activeIndex later)
            me.isLoading = false;
            await me.cards.materialiseCard(shown)
        } catch (e) {
            notifyError(me, e)
        } finally {
            if (!me.isDestroyed) {
                me.isLoading = false;
                // a card that did not load can't be saved (SettingsPanel.save() refuses it)
                me.getReference('saveButton').disabled = false
            }
        }
    }

    /**
     * @summary Adds the core cards the user may see, then the modules' cards: empty, each loads when it shows.
     * @protected
     */
    addCards() {
        let me = this;

        const core    = CORE_CARDS().filter(card => card[4]()).map(([itemId, title, icon, load]) => ({itemId, title, icon, load})),
              modules = ModuleRegistry.getSettingsPanels('systemSettings', mayManage);

        // the modules' cards (A-Z, getSettingsPanels()) under a separator line
        [...core, ...modules].forEach(({itemId, title, icon, iconCls, load}, index) => {
            me.itemIds.push(itemId);
            me.cards.add({
                module : DeferredCard,
                cls    : ['go-settings-card'],
                header : {module: HeaderButton, text: title, icon, iconCls, cls: index && index === core.length ? ['go-settings-group-start'] : []},
                load,
                prepare: panel => me.prepareCard(panel)
            })
        })
    }

    /**
     * @summary Shows the panel's errors in the dialog and loads it, when its card first shows.
     * @param {Neo.component.Base} panel
     * @returns {Promise}
     * @protected
     */
    async prepareCard(panel) {
        let me = this;

        // a retried import succeeded: its error goes
        if (me.importError && me.getReference('error')?.text === me.importError) {
            me.showError('')
        }
        me.importError = null;

        panel.on({
            loaderror: ({error}) => me.showError(error.message || String(error)),
            // field errors show on the fields, the rest here
            saveerror: ({error}) => me.showError([error.message || String(error), ...panel.unmappedErrors || []].join(' '))
        });

        try {
            await panel.load?.()
        } catch (e) {
            // a card whose load fails still opens (and saves nothing: SettingsPanel.save() refuses it)
            console.error(e)
        }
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

        const index = this.indexOfCard(itemId);

        index > -1 && this.cards.showCardAt(index)
    }

    /**
     * @param {String} itemId
     * @returns {Number} the card's index, -1 when there is none
     */
    indexOfCard(itemId) {
        let index = this.itemIds.indexOf(itemId);

        if (index < 0 && itemId) {
            // classic card ids are the module name ("history"), neo's "<package>-<name>"
            const matches = this.itemIds.filter(id => id.endsWith('-' + itemId));
            matches.length === 1 && (index = this.itemIds.indexOf(matches[0]))
        }

        return index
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
            // the opened cards: each invalid one is marked in the card list
            const valid = await Promise.all(panels.map(async panel => !panel.validate || await panel.validate()));

            if (me.isDestroyed) {
                return false
            }

            const invalid = valid.flatMap((ok, index) => ok ? [] : [me.indexOfPanel(panels[index])]);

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
                const index = me.indexOfPanel(saving[failed]);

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
