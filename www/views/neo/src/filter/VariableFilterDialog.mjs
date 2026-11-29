import ComboBox     from '../../node_modules/neo.mjs/src/form/field/ComboBox.mjs';
import TextList     from '../list/TextList.mjs';
import FilterDialog from './FilterDialog.mjs';
import {t} from '../Translate.mjs';

/**
 * @summary Create or edit an "Input field" (core EntityFilter, type "variable"), the neo version of
 * go.filter.VariableFilterDialog: the filter to type values for, and a Permissions card to share
 * it. Its name is the filter's name; GO.filter.FilterPanel shows a field for it below the saved
 * filters. Extends GO.filter.FilterDialog for the cards and the save (ExtJS: both go.form.Dialog).
 */
class VariableFilterDialog extends FilterDialog {
    static config = {
        className : 'GO.filter.VariableFilterDialog',
        filterType: 'variable',
        title     : t('Input field'),
        wrapperStyle: {left: 'calc(50vw - 260px)', top: '12vh', width: '520px', height: '480px', maxHeight: '84vh'}
    }

    /**
     * @summary Keeps the title "Input field" for new and edited fields.
     */
    construct(config) {
        super.construct(config);
        // FilterDialog names it after the record
        this.title = t('Input field')
    }

    /**
     * @summary The filter combo of the General card.
     * @returns {Object[]}
     * @protected
     */
    createGeneralItems() {
        return [{
            module       : ComboBox,
            reference    : 'name',
            labelText    : t('Filter'),
            labelPosition: 'inline',
            required     : true,
            // neo combos are 150px wide and flex in a vbox
            width        : null,
            flex         : 'none',
            editable     : false,
            displayField : 'title',
            valueField   : 'name',
            listConfig   : {module: TextList},
            value        : this.record?.name || null,
            store        : {
                keyProperty: 'name',
                data       : this.filters
                    .map(f => ({name: f.name, title: f.title || f.name}))
                    .sort((a, b) => a.title.localeCompare(b.title))
            }
        }]
    }

    /**
     * @summary Nothing to load: the filters come with their custom fields.
     * The filters come with their custom fields (GO.filter.FilterPanel.getDefinitions()): no conditions to load
     * @protected
     */
    async loadConditions() {
    }

    /**
     * @summary The name of the picked filter.
     * @returns {Object|null}
     * @protected
     */
    getRecordValues() {
        const value = this.getReference('name').value,
              name  = typeof value === 'object' && value ? value.name : value;

        return name ? {name} : null
    }
}

export default Neo.setupClass(VariableFilterDialog);
