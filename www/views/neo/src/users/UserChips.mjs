import Chips from '../form/Chips.mjs';
import {t}   from '../Translate.mjs';

/**
 * @summary Pick several users by name (ExtJS: go.form.Chips over the "Principal" store with the filter
 * `entity: 'User'`, the chips counterpart of go.users.UserCombo), value = user ids.
 *
 * The menu lists the enabled users (Principal's default `showDisabledUsers: false`) by name with their user name
 * below, as the UserCombo list. A user's principal id is the user id: the value holds numbers.
 *
 *     {module: UserChips, name: 'memberUserIds'}
 *     {module: UserChips, name: 'userIds', jmapFilter: {entity: 'User', groupId: 3}}   // members of a group
 *
 * @class GO.users.UserChips
 * @extends GO.form.Chips
 */
class UserChips extends Chips {
    static config = {
        /**
         * @member {String} className='GO.users.UserChips'
         * @protected
         */
        className    : 'GO.users.UserChips',
        name         : 'userIds',
        labelText    : t('Users'),
        labelPosition: 'inline',
        entity       : 'Principal',
        jmapFilter   : {entity: 'User'},
        jmapSort     : [{property: 'name', isAscending: true}],
        displayField : 'name',
        // description: the user name (User::principalAttrs())
        properties   : ['id', 'name', 'description'],
        recordDetails: records => records.map(record => record.description || null),
        pickerRecordToValue: record => Number(record.id)
    }
}

export default Neo.setupClass(UserChips);
