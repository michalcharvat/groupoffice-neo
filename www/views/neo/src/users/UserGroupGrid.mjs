import MultiselectField from '../form/multiselect/Field.mjs';
import {groupRowData}   from '../permissions/SharePanel.mjs';

/** member names shown per group (ExtJS: relation limit 5) */
const MEMBERS = 5;

/**
 * @summary Groups to check (go.users.UserGroupGrid), value = group ids, field "groups" of a User.
 * Each row shows the first members; user groups show the user's avatar.
 *
 *     {module: UserGroupGrid, jmapFilter: {excludeEveryone: true, hideUsers: true, groupMember: userId}}
 * @class GO.users.UserGroupGrid
 * @extends GO.form.multiselect.Field
 */
class UserGroupGrid extends MultiselectField {
    static config = {
        /**
         * @member {String} className='GO.users.UserGroupGrid'
         * @protected
         */
        className : 'GO.users.UserGroupGrid',
        name      : 'groups',
        entity    : 'Group',
        properties: ['id', 'name', 'users', 'isUserGroupFor'],
        relations : ['user', {name: 'users', limit: MEMBERS}]
    }

    /**
     * @param {Object} record
     * @returns {Object} {name, description (the first members), avatarId, icon}
     */
    rowData(record) {
        return groupRowData(record, MEMBERS)
    }
}

export default Neo.setupClass(UserGroupGrid);
