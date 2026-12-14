import MultiselectField from '../form/multiselect/Field.mjs';

/**
 * @summary Users of a group with avatar and description (ExtJS go.groups.GroupUserGrid), as a check list
 * of Principals: the members of GroupDialog (value = user ids, field "users" of a Group) and the
 * read-only list of GroupMemberWindow.
 *
 *     {module: GroupUserGrid, name: 'users', jmapFilter: {entity: 'User', groupMember: groupId}}   // members first
 *     {module: GroupUserGrid, checkable: false, jmapFilter: {groupId}}                           // members only
 *
 * @class GO.groups.GroupUserGrid
 * @extends GO.form.multiselect.Field
 */
class GroupUserGrid extends MultiselectField {
    static config = {
        /**
         * @member {String} className='GO.groups.GroupUserGrid'
         * @protected
         */
        className : 'GO.groups.GroupUserGrid',
        name      : 'users',
        entity    : 'Principal',
        properties: ['id', 'name', 'description', 'avatarId']
    }
}

export default Neo.setupClass(GroupUserGrid);
