import Toolbar      from '../../../../../../../views/neo/node_modules/neo.mjs/src/toolbar/Base.mjs';
import SearchButton from '../../../../../../../views/neo/src/toolbar/SearchButton.mjs';
import JmapStore    from '../../../../../../../views/neo/src/data/JmapStore.mjs';
import {escapeHtml} from '../../../../../../../views/neo/src/Format.mjs';
import GridPanel    from '../../../../../../../views/neo/src/grid/GridPanel.mjs';
import client       from '../../../../../../../views/neo/src/jmap/Client.mjs';
import MenuList     from '../../../../../../../views/neo/src/menu/List.mjs';
import {notifyError} from '../../../../../../../views/neo/src/Notify.mjs';
import {translator} from '../../../../../../../views/neo/src/Translate.mjs';
import Window, {headerTools} from '../../../../../../../views/neo/src/Window.mjs';
import calendarData from '../data.mjs';

const t = translator('community', 'calendar');

/**
 * @summary Calendars the user can see but has not subscribed to (GOUI SubscribeWindow): search,
 * "Subscribe", and a menu with permissions, delete and export.
 *
 * Events: edit {calendar}, delete {calendar}, export {calendar}
 */
class SubscribeDialog extends Window {
    static config = {
        className   : 'GO.community.calendar.SubscribeDialog',
        cls         : ['go-cal-subscribe-dialog'],
        modal       : true,
        headerConfig: headerTools('close'),
        title       : t('Subscribe to calendar'),
        wrapperStyle: {height: '80vh', width: '500px'},
        containerConfig: {layout: {ntype: 'vbox', align: 'stretch'}}
    }

    /**
     * @summary The search and the grid of the calendars, 50 at a time as it scrolls (GOUI store.addScrollLoader()).
     * @param {Object} config
     */
    construct(config) {
        super.construct(config);

        let me = this;

        me.items = [{
            module: Toolbar,
            flex  : 'none',
            items : ['->', {
                module   : SearchButton,
                listeners: {search: ({text}) => me.getReference('grid').store.setFilter({text: text || undefined}).catch(e => notifyError(me, e))}
            }]
        }, {
            module         : GridPanel,
            reference      : 'grid',
            flex           : 1,
            notifyLoadError: true,
            store          : {
                module    : JmapStore,
                entity    : 'Calendar',
                model     : {fields: ['id', 'name', 'color', 'groupId', 'davaccountId', 'myRights'].map(name => ({name}))},
                // permissionLevel 5: also calendars of which the user may only see the free / busy information
                jmapFilter: {isSubscribed: false, permissionLevel: 5},
                jmapSort  : [{property: 'name', isAscending: true}],
                properties: ['id', 'name', 'color', 'groupId', 'davaccountId', 'myRights'],
                pageSize  : 50,
                scrollLoad: true
            },
            columns: [{
                dataField: 'color', text: '', menuText: t('Color'), width: 48, sortable: false,
                renderer : ({record}) => `<i class="go-icon" style="color:#${escapeHtml(record.color || '356772')}">${record.groupId ? 'meeting_room' : 'event'}</i>`
            }, {
                dataField: 'name', text: t('Name'), flex: 1, renderer: ({value}) => escapeHtml(value)
            },
            GridPanel.actionColumn({dataField: 'subscribe', buttonText: t('Subscribe'), handler: record => me.subscribe(record)}),
            GridPanel.actionColumn({dataField: 'menu', icon: 'more_vert', title: t('More options'), handler: (record, grid, buttonId) => me.showMenu(record, buttonId)})]
        }]
    }

    /**
     * @summary Loads the first page.
     */
    onConstructed() {
        super.onConstructed();
        this.getReference('grid').store.load().catch(() => {})
    }

    /**
     * @summary Subscribes to a calendar; it leaves the list.
     * @param {Object} c record of the calendar
     */
    async subscribe(c) {
        let me = this;

        try {
            await client.set('Calendar', {update: {[c.id]: {isSubscribed: true}}});
            // isSubscribed is a per-user property: no Calendar push; only that row leaves, the pages loaded stay
            me.isDestroyed || me.getReference('grid').store.remove(c)
        } catch (e) {
            notifyError(me, e)
        }
    }

    /**
     * @summary Permissions, delete and export of a calendar.
     * @param {Object} c record of the calendar
     * @param {String} target DOM id of the ⋮ button
     */
    showMenu(c, target) {
        let me     = this,
            rights = calendarData.rights;

        MenuList.showAt({
            appName : me.appName,
            windowId: me.windowId,
            target,
            items   : [
                {text: t('Permissions') + '…', icon: 'share', disabled: !c.myRights?.mayReadItems || !!c.davaccountId || (c.groupId && !rights.mayChangeResources), handler: () => me.fire('edit', {calendar: c})},
                {text: t('Delete') + '…', icon: 'delete', disabled: !c.myRights?.mayAdmin || !!c.davaccountId || !rights.mayChangeCalendars, handler: () => me.fire('delete', {calendar: c})},
                {separator: true},
                {text: t('Export'), icon: 'file_save', disabled: !!c.groupId, handler: () => me.fire('export', {calendar: c})}
            ]
        })
    }
}

export default Neo.setupClass(SubscribeDialog);
