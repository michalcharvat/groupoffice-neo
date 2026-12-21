import NeoTabContainer from '../../node_modules/neo.mjs/src/tab/Container.mjs';
import Button          from '../button/Button.mjs';
import {t}             from '../Translate.mjs';

/**
 * @summary Settings cards listed on the left like go.NavMenu (System settings, My account, LookupSettingsDialog).
 *
 * On a phone (shared/_settings-cards.scss, max-width 576px) it shows one page at a time: the card list, and after a
 * tap the card, with a back button (chevron_left) and the card's name in the tab bar. The dialog's Save/Cancel bar
 * stays below both pages. A card the dialog marks invalid (markInvalid()) shows an error mark in the list.
 *
 *     {module: SettingsCards, reference: 'cards', flex: 1, items: [...]}
 */
class SettingsCards extends NeoTabContainer {
    static config = {
        className          : 'GO.tab.SettingsCards',
        cls                : ['go-settings-cards'],
        removeInactiveCards: false,
        tabBarPosition     : 'left',
        /**
         * Phone: the active card shows instead of the card list. Wider screens show both, whatever its value.
         * @member {Boolean} cardShown_=false
         * @reactive
         */
        cardShown_: false
    }

    /**
     * The running materialiseCard() of each card
     * @member {WeakMap<Neo.component.Base, Promise>} #attempts=new WeakMap()
     */
    #attempts = new WeakMap()

    /**
     * @summary Adds the phone back button to the tab bar.
     * @param {Object} config
     */
    construct(config) {
        super.construct(config);

        // a persistent action: neo shows focus-gated ones only while the tab container has focus
        this.headerActions = [{
            module     : Button,
            action     : 'back',
            cls        : ['go-settings-back'],
            icon       : 'chevron_left',
            showOnFocus: false,
            ariaLabel  : t('Back'),
            tooltip    : t('Back'),
            handler    : () => this.showList()
        }]
    }

    /**
     * @summary The shown card materialises when it is a GO.tab.DeferredCard.
     * @param {Number} value
     * @param {Number} oldValue
     * @protected
     */
    afterSetActiveIndex(value, oldValue) {
        const promise = super.afterSetActiveIndex(value, oldValue);
        this.materialiseCard(value);
        return promise
    }

    /**
     * @summary Materialises the card at `index` when it is a GO.tab.DeferredCard (once; other cards as they are).
     *
     * A failure is logged and fired as `cardError` {index, card, error}.
     * @param {Number} index
     * @returns {Promise<Neo.component.Base|null>} the card's panel, null when it failed or is no deferred card
     */
    materialiseCard(index) {
        const card = Neo.isNumber(index) && this.getCardContainer?.()?.items[index];

        if (!card?.materialise) {
            return Promise.resolve(null)
        }

        // callers of one attempt share it: a failure is reported once
        let attempt = this.#attempts.get(card);

        if (!attempt) {
            attempt = card.materialise().catch(error => {
                console.error(error);
                this.isDestroyed || this.fire('cardError', {index, card, error});
                return null
            }).finally(() => this.#attempts.delete(card));

            this.#attempts.set(card, attempt)
        }

        return attempt
    }

    /**
     * @summary Toggles the card page class.
     * @param {Boolean} value
     * @param {Boolean} oldValue
     * @protected
     */
    afterSetCardShown(value, oldValue) {
        this.toggleCls('go-card-shown', value)
    }

    /**
     * @summary A tap on a card in the list opens it (on a phone the card page).
     *
     * A tap on the shown card changes no index: it retries a deferred card whose import failed.
     * @param {Object} data
     * @protected
     */
    onTabButtonClick(data) {
        super.onTabButtonClick(data);
        this.cardShown = true;
        this.materialiseCard(this.activeIndex)
    }

    /**
     * @summary Shows a card; on a phone its page instead of the list.
     * @param {Number} index
     */
    showCardAt(index) {
        this.activeIndex = index;
        this.cardShown   = true
    }

    /**
     * @summary Back to the card list (on a phone), focus on the card that was open: the back button hides.
     */
    async showList() {
        this.cardShown = false;
        await this.promiseUpdate().catch(() => {});
        this.getTabAtIndex(this.activeIndex)?.focus()
    }

    /**
     * @summary Marks the cards with a validation error in the list, and unmarks the others.
     * @param {Number[]} indexes the invalid cards
     */
    markInvalid(indexes) {
        this.getTabButtons().forEach((button, index) => button.toggleCls('go-invalid', indexes.includes(index)))
    }
}

export default Neo.setupClass(SettingsCards);
