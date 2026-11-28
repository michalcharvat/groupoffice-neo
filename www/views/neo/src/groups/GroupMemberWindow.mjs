import EntityCheckList from '../form/multiselect/Field.mjs';
import {fmt, t}        from '../Translate.mjs';
import Window, {headerTools} from '../Window.mjs';

/**
 * @summary All members of a group with a search (ExtJS go.groups.GroupMemberWindow), opened from
 * the "View members" button of a GO.permissions.SharePanel row.
 *
 *     GroupMemberDialog.show({appName, windowId, groupId, groupName})
 */
class GroupMemberWindow extends Window {
    static config = {
        className   : 'GO.groups.GroupMemberWindow',
        cls         : ['go-group-member-dialog'],
        modal       : true,
        resizable   : true,
        headerConfig: headerTools('close'),
        title       : '',
        wrapperStyle: {
            height   : '600px',
            left     : 'max(0px, calc(50vw - 300px))',
            maxHeight: '90vh',
            maxWidth : '100vw',
            top      : 'max(5vh, calc(50vh - 300px))',
            width    : '600px'
        },
        containerConfig: {
            layout: {ntype: 'vbox', align: 'stretch'}
        },
        /**
         * @member {Number|String|null} groupId=null
         */
        groupId: null,
        /**
         * Shown in the title
         * @member {String} groupName=''
         */
        groupName: ''
    }

    construct(config) {
        super.construct(config);

        let me = this;

        me.title = me.groupName ? fmt('{0}: {1}', [t('Members'), me.groupName]) : t('Members');
        me.items = [{
            module    : EntityCheckList,
            reference : 'list',
            flex      : 1,
            checkable : false,
            entity    : 'Principal',
            properties: ['id', 'name', 'description', 'avatarId'],
            jmapFilter: {groupId: me.groupId}
        }]
    }

    /**
     * @summary Opens the members of a group.
     * @param {Object} config appName, windowId, groupId, groupName
     * @returns {GO.groups.GroupMemberWindow}
     */
    static show(config) {
        return Neo.create(GroupMemberWindow, config)
    }
}

export default Neo.setupClass(GroupMemberWindow);
