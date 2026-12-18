import Dialog from '../../../../../../views/neo/src/form/Dialog.mjs';
import {t as coreT} from '../../../../../../views/neo/src/Translate.mjs';

/**
 * @summary GO.form.Dialog over a legacy controller instead of a JMAP entity: the caller loads the
 * record and passes it as `values` (the form takes them as its unmodified state); a subclass
 * implements save(modified, values) with the legacy calls. Discard question, validation, cards
 * and the button bar are FormWindow's.
 *
 * Same as modules/files/views/neo/view/LegacyFormWindow.mjs (a module must not import another
 * module's code; a shared copy in views/neo/src is a task for the integration card).
 */
class LegacyFormWindow extends Dialog {
    static config = {
        className : 'GO.legacy.email.account.LegacyFormWindow',
        entityName: null
    }

    addCustomFields() {
        // legacy records have no JMAP custom fields
    }

    async submit() {
        let me     = this,
            form   = me.form,
            button = me.getReference('saveButton');

        if (!me.formReady || button.disabled) {
            return false
        }

        if (!await form.validate()) {
            await me.focusFirstInvalid();
            return false
        }

        button.disabled = true;
        me.showError('');
        me.isLoading = coreT('Saving...');

        try {
            // rich text editors sync their HTML debounced: take the last typing along
            const fields = await form.getFields();
            await Promise.all(fields.filter(field => typeof field.flush === 'function').map(field => field.flush()));

            const modified = await form.getModified(),
                  values   = await form.getEntityValues();

            const result = await me.save(modified, values);

            // false: the user cancelled a question of save(); the dialog stays open
            if (me.isDestroyed || result === false) {
                return result
            }

            me.fire('save', {data: result || {}, isNew: false});
            me.closeOnSave && me.close();
            return result
        } catch (e) {
            me.isDestroyed || me.showError(e.message || String(e));
            return false
        } finally {
            if (!me.isDestroyed) {
                me.isLoading    = false;
                button.disabled = false
            }
        }
    }

    /**
     * @param {Object} modified changed values
     * @param {Object} values all values
     * @returns {Promise<Object|false>} false keeps the dialog open (cancelled)
     */
    async save(modified, values) {
        return {}
    }
}

export default Neo.setupClass(LegacyFormWindow);
