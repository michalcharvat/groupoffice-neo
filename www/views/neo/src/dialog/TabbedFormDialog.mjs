import client from '../jmap/Client.mjs';
import Dialog from '../form/Dialog.mjs';
import {t}    from '../Translate.mjs';

/**
 * @summary GO.form.Dialog over a legacy controller instead of a JMAP entity. Discard question,
 * validation, cards and the button bar are FormWindow's.
 *
 * With `formControllerUrl` (e.g. 'zpushadmin/device') it works like the legacy GO.dialog.TabbedFormDialog:
 * open() loads `<url>/load` {id}, Save posts the changed fields (all of a new record) with the id to `<url>/submit` and marks the
 * fields of the answer's `validationErrors`.
 *
 *     DeviceDialog.open({appName, windowId, remoteModelId: 5}) // → the dialog, after loading
 *
 * Without it the caller loads the record and passes it as `values`, and a subclass implements
 * save(modified, values) with its own legacy calls.
 */
class TabbedFormDialog extends Dialog {
    static config = {
        className   : 'GO.dialog.TabbedFormDialog',
        entityName  : null,
        /**
         * Legacy controller route, called with `/load` and `/submit` (legacy formControllerUrl)
         * @member {String|null} formControllerUrl=null
         */
        formControllerUrl: null,
        /**
         * @member {String} loadAction='load'
         */
        loadAction: 'load',
        /**
         * Id of the record, 0 for a new one; the submit answer's `id` replaces it
         * @member {Number|String} remoteModelId=0
         */
        remoteModelId: 0,
        /**
         * @member {String} submitAction='submit'
         */
        submitAction: 'submit'
    }

    /**
     * @summary Loads the record from `<formControllerUrl>/<loadAction>` (when there is an id), then creates the dialog
     * @param {Object} config appName, windowId, remoteModelId, values (of a new record), ...
     * @returns {Promise<TabbedFormDialog>}
     */
    static async open(config={}) {
        const cls = this,
              cfg = {...cls.config, ...config};

        let values = config.values || {};

        if (cfg.formControllerUrl && cfg.remoteModelId) {
            const {data} = await client.legacy(cfg.formControllerUrl + '/' + cfg.loadAction, {id: cfg.remoteModelId});
            values = cls.loadValues(data || {})
        }

        return Neo.create(cls, {...config, values})
    }

    /**
     * @summary The form values of a loaded record
     * @param {Object} data the load answer's `data`
     * @returns {Object}
     * @protected
     */
    static loadValues(data) {
        return data
    }

    /**
     * @summary Validates, saves (save()), fires `save` and closes; marks the fields of a legacy
     * answer's `validationErrors`
     * @returns {Promise<Object|false>}
     */
    async submit() {
        let me     = this,
            form   = me.form,
            button = me.getReference('saveButton');

        if (!me.formReady || button.disabled) {
            return false
        }

        button.disabled = true;
        me.showError('');
        // ExtJS TabbedFormDialog waitMsg
        me.isLoading = t('Saving...');

        try {
            await me.flushFields();

            if (!await form.validate()) {
                await me.focusFirstInvalid();
                return false
            }

            const modified = await form.getModified(),
                  values   = await form.getEntityValues(),
                  isNew    = !!me.formControllerUrl && !me.remoteModelId;

            const result = await me.save(modified, values);

            // false: the user cancelled a question of save(); the dialog stays open
            if (me.isDestroyed || result === false) {
                return result
            }

            me.fire('save', {data: result || {}, isNew});
            me.closeOnSave && me.close();
            return result
        } catch (e) {
            if (!me.isDestroyed) {
                const errors = e.response?.validationErrors;

                // legacy {attribute: message}; mapped ones are marked, the message lists them all
                errors && typeof errors === 'object' && await form.showServerErrors(
                    Object.fromEntries(Object.entries(errors).map(([name, text]) => [name, {description: String(text)}]))
                );
                me.showError(e.message || String(e));
                errors && await me.focusFirstInvalid()
            }
            return false
        } finally {
            if (!me.isDestroyed) {
                me.isLoading    = false;
                button.disabled = false
            }
        }
    }

    /**
     * @summary Without `formControllerUrl` a subclass saves. With it: the changed values and the id go to
     * `<formControllerUrl>/<submitAction>` (true/false as 1/0, null as '', objects as JSON).
     * @param {Object} modified changed values
     * @param {Object} values all values
     * @returns {Promise<Object|false>} false keeps the dialog open (cancelled)
     */
    async save(modified, values) {
        let me = this;

        if (!me.formControllerUrl) {
            return {}
        }

        const params = {id: me.remoteModelId};

        // a new record gets every value (also those given in `values`), an existing one the changes
        Object.entries(me.remoteModelId ? modified : {...values, ...modified}).forEach(([name, value]) => {
            params[name] = typeof value === 'boolean' ? (value ? 1 : 0) : value === null || value === undefined ? '' :
                typeof value === 'object' ? JSON.stringify(value) : value
        });

        const result = await client.legacy(me.formControllerUrl + '/' + me.submitAction, params),
              id     = result.id ?? result.data?.id;

        id && (me.remoteModelId = id);

        return {...result, id: me.remoteModelId}
    }
}

export default Neo.setupClass(TabbedFormDialog);
