import ComboBox from '../form/ComboBox.mjs';
import {t}          from '../Translate.mjs';

/**
 * @summary Pick a core Group, like GOUI GroupCombo.
 *
 *     {module: GroupCombo, jmapFilter: {hideUsers: true}}
 */
class GroupCombo extends ComboBox {
    static config = {
        className   : 'GO.groups.GroupCombo',
        selectOnFocus: true,
        entity      : 'Group',
        name        : 'groupId',
        displayField: 'name',
        properties  : ['id', 'name'],
        jmapSort    : [{property: 'name', isAscending: true}]
    }

    construct(config) {
        super.construct(config);
        config.labelText || (this.labelText = t('Group'));
        'placeholderText' in config || (this.placeholderText = t('Please select...'))
    }
}

export default Neo.setupClass(GroupCombo);
