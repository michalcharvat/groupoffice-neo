import Chips from '../form/Chips.mjs';
import {t}   from '../Translate.mjs';

/**
 * @summary Pick several core Groups by name (ExtJS: go.form.Chips / go.form.multiselect.Field over the
 * "Group" store, configured per screen), value = group ids.
 *
 * Callers set the filter they need:
 *
 *     {module: GroupChips, name: 'settings.defaultGroups', jmapFilter: {hideUsers: true, excludeEveryone: true}}
 *     {module: GroupChips}   // every group, the personal groups of users included (filter "group")
 *
 * @class GO.groups.GroupChips
 * @extends GO.form.Chips
 */
class GroupChips extends Chips {
    static config = {
        /**
         * @member {String} className='GO.groups.GroupChips'
         * @protected
         */
        className    : 'GO.groups.GroupChips',
        name         : 'groups',
        labelText    : t('Groups'),
        labelPosition: 'inline',
        entity       : 'Group',
        displayField : 'name',
        jmapSort     : [{property: 'name', isAscending: true}]
    }
}

export default Neo.setupClass(GroupChips);
