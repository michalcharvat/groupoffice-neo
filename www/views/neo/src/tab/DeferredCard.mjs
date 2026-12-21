import Container from '../../node_modules/neo.mjs/src/container/Base.mjs';
import {t}       from '../Translate.mjs';

/**
 * @summary A card whose panel is imported, created and prepared only when it first shows (deferred render).
 *
 * The card itself is an empty container, so a tab list can name every card (its header) without loading any
 * of them. GO.tab.SettingsCards materialises a deferred card when it activates; anyone may call materialise()
 * earlier. The card shows a "Loading..." mask until the panel exists and prepare() settled.
 *
 *     cards.add({
 *         module : DeferredCard,
 *         header : {text: t('General')},
 *         load   : () => import('./GeneralPanel.mjs'),   // {default: class, config?}
 *         prepare: async panel => panel.load()           // optional, under the mask
 *     })
 *
 * Neo's own lazy cards (`module: () => import(...)`) replace the card by the loaded class, so they carry no
 * wrapper, no config that is known only after the import, and no step after the creation: this card keeps
 * all three.
 */
class DeferredCard extends Container {
    static config = {
        className: 'GO.tab.DeferredCard',
        layout   : {ntype: 'vbox', align: 'stretch'},
        /**
         * Imports the panel: resolves to {default: class, config?: Object}
         * @member {Function|null} load=null
         */
        load: null,
        /**
         * Config merged into the panel's
         * @member {Object|null} panelConfig=null
         */
        panelConfig: null,
        /**
         * Runs on the created panel, under the mask: (panel) => Promise
         * @member {Function|null} prepare=null
         */
        prepare: null
    }

    /**
     * The panel, once materialise() created it and its prepare() settled
     * @member {Neo.component.Base|null} panel=null
     */
    panel = null

    /**
     * The panel was created (prepare() may still run or have failed)
     * @member {Boolean} #created=false
     */
    #created = false

    /**
     * The running or settled materialise()
     * @member {Promise|null} #materialising=null
     */
    #materialising = null

    /**
     * @summary Imports and creates the panel and runs prepare(), once.
     *
     * A failed import may be retried by calling again; a failed prepare() is not repeated and leaves `panel`
     * null. Errors reject.
     * @returns {Promise<Neo.component.Base>} the panel
     */
    materialise() {
        return this.#materialising ??= this.#materialise().catch(e => {
            this.#created || (this.#materialising = null);
            throw e
        })
    }

    /**
     * @returns {Promise<Neo.component.Base>}
     */
    async #materialise() {
        let me = this;

        me.isLoading = t('Loading...');

        try {
            const {default: module, config} = await me.load();

            if (me.isDestroyed) {
                return null
            }

            const panel = me.add({module, flex: 1, ...config, ...me.panelConfig});

            me.#created = true;
            await me.prepare?.(panel);

            return me.isDestroyed ? null : (me.panel = panel)
        } finally {
            me.isDestroyed || (me.isLoading = false)
        }
    }
}

export default Neo.setupClass(DeferredCard);
