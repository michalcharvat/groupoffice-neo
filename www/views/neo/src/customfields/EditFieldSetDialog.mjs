import {LEVEL_READ} from '../Acl.mjs';
import Dialog from '../form/Dialog.mjs';
import {t} from '../Translate.mjs';
import customFields from './customFields.mjs';
import {addCustomFieldsTo} from './form.mjs';

/**
 * @summary Entity dialog with the fields of one custom field set only, opened by the edit tool of
 * that set's card in a detail (GO.customfields.DetailPanel).
 *
 * The set is shown even when the entity's dialog would hide it by its filter; a set the user may
 * only read (field set permissionLevel) gets no fields. Saves `customFields` of the entity: the
 * server merges them into the other values.
 *
 *     Neo.create(EditFieldSetDialog, {appName, windowId, entityName: 'Contact', fieldSetId: 3, entityId: 5})
 * @class GO.customfields.EditFieldSetDialog
 * @extends GO.form.Dialog
 */
class EditFieldSetDialog extends Dialog {
    static config = {
        /**
         * @member {String} className='GO.customfields.EditFieldSetDialog'
         * @protected
         */
        className : 'GO.customfields.EditFieldSetDialog',
        title     : t('Edit custom fields'),
        // all properties: field conditions may read any of them (e.g. isOrganization)
        properties: null,
        wrapperStyle: {
            height   : '70vh',
            left     : 'calc(50vw - 300px)',
            maxHeight: '90vh',
            top      : '15vh',
            width    : '600px'
        },
        /**
         * Id of the custom field set to edit
         * @member {String|Number|null} fieldSetId=null
         */
        fieldSetId: null
    }

    /**
     * @summary Only the fields of `fieldSetId`, titled with the set's name.
     * @returns {Promise<void>}
     */
    async addCustomFields() {
        let me = this;

        try {
            await customFields.load()
        } catch (e) {
            console.warn('Custom fields not loaded', e);
            return
        }

        const fieldSet = customFields.getFieldSets(me.entityName).find(fs => String(fs.id) === String(me.fieldSetId));

        if (!fieldSet || (fieldSet.permissionLevel || 0) <= LEVEL_READ || me.isDestroyed) {
            return
        }

        me.title = fieldSet.name;

        return addCustomFieldsTo(me, {fieldSetId: fieldSet.id})
    }
}

export default Neo.setupClass(EditFieldSetDialog);
