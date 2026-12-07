import {fmt, t}        from '../Translate.mjs';
import Window, {headerTools} from '../Window.mjs';
import GroupUserGrid   from './GroupUserGrid.mjs';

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
            maxHeight: '90vh',
            maxWidth : '100vw',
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

    /**
     * @summary Titles the window with the group and lists its members (GO.groups.GroupUserGrid).
     * @param {Object} config
     */
    construct(config) {
        super.construct(config);

        let me = this;

        me.title = me.groupName ? fmt('{0}: {1}', [t('Members'), me.groupName]) : t('Members');
        me.items = [{
            module    : GroupUserGrid,
            reference : 'list',
            flex      : 1,
            checkable : false,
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
