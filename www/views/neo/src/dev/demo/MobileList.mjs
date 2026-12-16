import Container    from '../../../node_modules/neo.mjs/src/container/Base.mjs';
import Button       from '../../button/Button.mjs';
import ActionSheet  from '../../list/ActionSheet.mjs';
import EntityList   from '../../grid/EntityList.mjs';
import GridPanel    from '../../grid/GridPanel.mjs';
import {escapeHtml, shortDate} from '../../Format.mjs';

/**
 * @summary Dev demo of GO.grid.GridPanel#phoneList: a GO.grid.EntityList of contacts that shows a GO.list.PhoneList of
 * GO.list.ListTile rows in a window at most 576px wide (narrow the window or use the device toolbar), the grid above.
 * Address book style rows: an avatar (photo or initials, an organization's icon), name, e-mail, a third line (the
 * job title) with "3 lines", the modified date. "Avatar" switches the avatar off to prove a plain tile. Swipe
 * actions (touch only): Flag (full swipe) and Read rightward, Archive (full swipe), Delete (confirm first) and More
 * leftward; they only log and show a Toast, no data changes. More opens a GO.list.ActionSheet (Delete disabled). The log on top shows taps and swipes.
 * @class GO.dev.demo.MobileList
 * @extends Neo.container.Base
 */
class MobileListDemo extends Container {
    static config = {
        className: 'GO.dev.demo.MobileList',
        layout   : {ntype: 'vbox', align: 'stretch'}
    }

    /**
     * Rows show the avatar
     * @member {Boolean} avatars=true
     */
    avatars = true

    /**
     * @summary Builds the toolbar, the log and the list.
     * @param {Object} config
     */
    construct(config) {
        super.construct(config);

        const me  = this,
              act = (name, undoable) => ({key, record}) => {
                  me.log(`${name} ${key} (${record?.name}) - no data changed`);
                  return undoable ? {message: `${name}: ${record?.name}`, undo: () => me.log(`undo ${name} ${key}`)} : null
              };

        me.items = [{
            ntype: 'toolbar', flex: 'none',
            items: [
                {module: Button, text: 'Avatar', icon: 'account_circle', handler: () => me.toggleAvatars()},
                {module: Button, text: '3 lines', icon: 'format_line_spacing', handler: () => me.toggleLines()}
            ]
        }, {
            ntype: 'component', reference: 'log', flex: 'none',
            style: {fontFamily: 'monospace', fontSize: '11px', maxHeight: '90px', overflow: 'auto', padding: '4px 8px'}
        }, {
            module   : EntityList,
            reference: 'list',
            flex     : 1,
            grid     : {
                columns  : [
                    {dataField: 'name', text: 'Name', flex: 1, renderer: ({value}) => escapeHtml(value ?? '')},
                    {dataField: 'modifiedAt', text: 'Modified', width: 200},
                    GridPanel.rowMenuColumn()
                ],
                phoneList: {
                    lines   : 2,
                    tile    : (record, list) => me.tile(record, list),
                    leading : [
                        {text: 'Flag', icon: 'flag', color: 'var(--c-warning)', fullSwipe: true, handler: act('Flag', true)},
                        {text: 'Read', icon: 'mark_email_read', color: '#1565c0', handler: act('Read', false)}
                    ],
                    trailing: [
                        {text: 'Archive', icon: 'archive', color: 'var(--c-success)', fullSwipe: true, handler: act('Archive', true)},
                        {text: 'Delete', icon: 'delete', color: 'var(--c-danger)', confirmText: 'Delete?', handler: act('Delete', false)},
                        {text: 'More', icon: 'more_horiz', handler: ({record}) => me.showMore(record)}
                    ]
                },
                store    : {
                    entity    : 'Contact',
                    model     : {keyProperty: 'id', fields: ['id', 'name', 'modifiedAt', 'photoBlobId', 'isOrganization', 'jobTitle', 'emailAddresses', 'color']
                        .map(name => ({name, type: name === 'isOrganization' ? 'Boolean' : name === 'emailAddresses' ? 'Array' : 'String'}))
                        .concat({name: 'permissionLevel', type: 'Integer'})},
                    properties: ['id', 'name', 'modifiedAt', 'photoBlobId', 'isOrganization', 'jobTitle', 'emailAddresses', 'color', 'permissionLevel'],
                    sorters   : [{property: 'name', direction: 'ASC'}]
                }
            }
        }]
    }

    /**
     * @summary Address book style row of a contact.
     * @param {Object} record
     * @param {GO.list.PhoneList} list
     * @returns {Object} GO.list.ListTile slots
     */
    tile(record, list) {
        return {
            title   : record.name,
            subtitle: record.emailAddresses?.[0]?.email || '',
            body    : record.jobTitle || '',
            trailing: shortDate(record.modifiedAt),
            leading : this.avatars ? {name: record.name, blobId: record.photoBlobId, color: record.color, icon: record.isOrganization ? 'business' : null} : null
        }
    }

    /**
     * @summary More of a swiped row: a GO.list.ActionSheet whose items only log.
     * @param {Object} record
     */
    showMore(record) {
        const me = this;

        ActionSheet.show({appName: me.appName, windowId: me.windowId, items: [
            {text: 'Reply', icon: 'reply', handler: () => me.log(`Reply ${record.id}`)},
            {text: 'Forward', icon: 'forward', handler: () => me.log(`Forward ${record.id}`)},
            {separator: true},
            {text: 'Delete', icon: 'delete', disabled: true, handler: () => me.log('Delete ran: disabled failed')}
        ]})
    }

    log(msg) {
        const el = this.getReference('log');
        el && (el.html = `${new Date().toISOString().substring(11, 23)} ${escapeHtml(msg)}<br>` + (el.html || ''));
        console.log('[mobile list]', msg)
    }

    onConstructed() {
        super.onConstructed();

        const me   = this,
              list = me.getReference('list'),
              grid = list.getGrid();

        grid.store.load().catch(e => me.log('load error ' + e));
        list.on('navigate', ({record}) => me.log(`navigate ${record.id} (${grid.isPhone ? 'list' : 'grid'})`))
    }

    toggleAvatars() {
        this.avatars = !this.avatars;
        this.getReference('list').getGrid().getPhoneList()?.refreshTiles()
    }

    toggleLines() {
        const list = this.getReference('list').getGrid().getPhoneList();

        list && (list.lines = list.lines === 3 ? 2 : 3)
    }
}

export default Neo.setupClass(MobileListDemo);
