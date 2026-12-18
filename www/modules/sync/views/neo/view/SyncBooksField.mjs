import MultiselectField, {ValueField} from '../../../../../views/neo/src/form/multiselect/Field.mjs';
import {escapeHtml}    from '../../../../../views/neo/src/Format.mjs';
import {t}             from '../../../../../views/neo/src/Translate.mjs';

/**
 * The value of a SyncBooksField: the checked ids, and the default book kept apart.
 * @class GO.legacy.sync.view.SyncBooksValueField
 * @extends GO.form.multiselect.ValueField
 */
export class SyncBooksValueField extends ValueField {
    static config = {
        className: 'GO.legacy.sync.view.SyncBooksValueField'
    }

    /**
     * The default book
     * @member {String|null} defaultId=null
     */
    defaultId = null

    /**
     * Keeps ids as multiselect values; the default is kept apart
     * @param {Object[]|null} value [{<idField>: id, isDefault}] or ids
     * @returns {String[]}
     */
    beforeSetValue(value) {
        let me = this;

        if (!Array.isArray(value)) {
            return []
        }

        if (value.some(item => item && typeof item === 'object')) {
            const def = value.find(item => item?.isDefault);
            me.defaultId = def ? String(def[me.idField]) : null;
            value = value.map(item => item?.[me.idField])
        }

        return super.beforeSetValue(value.filter(id => id != null))
    }

    afterSetValue(value, oldValue) {
        let me = this;

        // the default is always one of the checked books
        if (value.length && !value.includes(me.defaultId)) {
            me.defaultId = value[0]
        } else if (!value.length) {
            me.defaultId = null
        }

        super.afterSetValue(value, oldValue)
    }

    /**
     * @returns {Object[]} [{<idField>: id, isDefault}], ids in the type they came in
     */
    getSubmitValue() {
        return super.getSubmitValue().map(item => ({[this.idField]: item[this.idField], isDefault: String(item[this.idField]) === this.defaultId}))
    }

    /**
     * Other books or another default than loaded
     * @returns {Boolean}
     */
    get isDirty() {
        const original = (this.originalConfig.value || []).find(item => item?.isDefault)?.[this.idField];

        return super.isDirty || (this.defaultId ?? null) !== (original == null ? null : String(original))
    }

    /**
     * @summary Makes a checked book the default.
     * @param {String} id
     */
    setDefault(id) {
        let me = this;

        if (id === me.defaultId || !(me.value || []).includes(id)) {
            return
        }

        const oldValue = me.getSubmitValue();

        me.defaultId = id;
        me.owner?.syncRows();
        me.fireUserChangeEvent(me.value, oldValue)
    }
}

Neo.setupClass(SyncBooksValueField);

/**
 * The books of one entity a user synchronizes, with one default (ExtJS go.form.multiselect.Field
 * with a RadioColumn "Default"): a GO.form.multiselect.Field over the entity whose value is
 * [{<idField>: id, isDefault}] (sync UserNoteBook / UserAddressBook). Checking the first book
 * makes it the default; the star of a checked book makes it the default.
 *
 *     {module: SyncBooksField, name: 'syncSettings.noteBooks', entity: 'NoteBook', idField: 'noteBookId'}
 * @class GO.legacy.sync.view.SyncBooksField
 * @extends GO.form.multiselect.Field
 */
class SyncBooksField extends MultiselectField {
    static config = {
        className       : 'GO.legacy.sync.view.SyncBooksField',
        cls             : ['go-sync-books'],
        valueFieldModule: SyncBooksValueField
    }

    /**
     * @summary The core columns with the "Default" star before the check box.
     * @returns {Object[]}
     */
    createColumns() {
        let me      = this,
            columns = super.createColumns();

        columns.splice(columns.length - 1, 0, {
            dataField: 'isDefault',
            text     : t('Default'),
            width    : 90,
            hideable : false,
            sortable : false,
            // the star on checked rows only
            renderer : ({record}) => {
                if (!record.selected) {
                    return ''
                }

                const on = String(record.id) === me.valueField?.defaultId;

                return `<i class="go-icon go-sync-default${on ? ' go-sync-default-on' : ''}" role="radio" aria-checked="${on}"` +
                    ` title="${escapeHtml(t('Default'))}">${on ? 'star' : 'star_outline'}</i>`
            }
        });

        return columns
    }

    /**
     * @summary Wires the star clicks.
     */
    onConstructed() {
        super.onConstructed();
        this.grid.on('cellClick', this.onCellClick, this)
    }

    /**
     * @summary The star of a checked book makes it the default.
     * @param {Object} event {record, dataField}
     */
    onCellClick({record, dataField}) {
        let me = this;

        record && dataField === 'isDefault' && record.selected && !me.readOnly && !me.disabled && me.valueField.setDefault(String(record.id))
    }

    /**
     * The stars follow the default as well as the checks
     */
    syncRows() {
        super.syncRows();
        this.grid?.repaintCells()
    }
}

export default Neo.setupClass(SyncBooksField);
