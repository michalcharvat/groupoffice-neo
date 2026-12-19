import EmptyState   from '../../../../../../views/neo/src/component/EmptyState.mjs';
import TabContainer from '../../../../../../views/neo/node_modules/neo.mjs/src/tab/Container.mjs';
import client       from '../../../../../../views/neo/src/jmap/Client.mjs';
import {notifyError} from '../../../../../../views/neo/src/Notify.mjs';
import {setFlag}    from '../../api.mjs';
import {t, unescapeHtml} from '../../util.mjs';
import {openMessageWindow} from '../message/openMessageWindow.mjs';
import MessagesGrid from '../MessagesGrid.mjs';

/** classic: the messages reload every 15 minutes */
const RELOAD_INTERVAL = 15 * 60 * 1000;

/**
 * @summary Start page portlet "E-mail" (classic GO.email.PortletPanel: a folder TabPanel over a GO.email.MessagesGrid):
 * a closable tab per folder the user chose for it (em_portlet_folders, email/portlet/portletFoldersByUser), each with
 * the folder's GO.legacy.email.view.MessagesGrid, loaded when its tab is shown. Closing a tab takes the folder off the
 * portlet (email/portlet/disablePortletFolder); a double click opens the message in a window and marks it read.
 * "Settings" picks the folders (PortletFoldersDialog).
 *
 * @class GO.legacy.email.portlet.EmailPortlet
 * @extends Neo.tab.Container
 */
class EmailPortlet extends TabContainer {
    static config = {
        /**
         * @member {String} className='GO.legacy.email.portlet.EmailPortlet'
         * @protected
         */
        className: 'GO.legacy.email.portlet.EmailPortlet',
        cls      : ['go-email-portlet'],
        items    : []
    }

    /**
     * @summary Loads a folder when its tab is shown, takes a closed one off, reloads every 15 minutes, loads.
     */
    onConstructed() {
        super.onConstructed();

        let me = this;

        me.on({
            activeIndexChange: () => me.loadActive(),
            // before: tabClose comes after the card is destroyed
            beforeTabClose   : ({card}) => me.disableFolder(card?.folder),
            scope            : me
        });
        me.timer = setInterval(() => me.loadActive(), RELOAD_INTERVAL);
        me.refresh()
    }

    /**
     * @summary Stops the timer.
     * @param {...*} args
     */
    destroy(...args) {
        clearInterval(this.timer);
        super.destroy(...args)
    }

    /**
     * @summary A tab per chosen folder (the tabs of before replaced), the first one shown.
     * @returns {Promise<void>}
     */
    async refresh() {
        let me = this;

        try {
            const {results = []} = await client.legacy('email/portlet/portletFoldersByUser');

            if (me.isDestroyed) {
                return
            }

            // a new card at the same index is only shown by a change of activeIndex
            me.activeIndex = null;

            while (me.getCount()) {
                me.removeAt(0, true, true)
            }

            me.add(results.length ? results.map(row => {
                const folder = {...row, name: unescapeHtml(row.name), email: unescapeHtml(row.email)};

                return {
                    module   : MessagesGrid,
                    // not the e-mail client's columns: classic gave the portlet's grid its own id
                    stateId  : 'email-portlet-messageGrid',
                    multiSelect: false,
                    autoHeight: true,
                    emptyRow : true,
                    notifyLoadError: true,
                    header   : {text: folder.name, tooltip: folder.email, closable: true},
                    folder,
                    listeners: {rowDoubleClick: ({record}) => me.openMessage(folder, record)}
                }
            }) : [{
                module: EmptyState,
                header: {text: t('E-mail')},
                icon  : 'mail',
                text  : t('No folders have been added.')
            }]);

            // activeIndexChange loads it
            me.activeIndex = 0
        } catch (e) {
            me.isDestroyed || notifyError(me, e)
        }
    }

    /**
     * @summary Loads the messages of the shown folder (classic: on tab show and every 15 minutes).
     */
    loadActive() {
        const grid   = this.getActiveCard(),
              folder = grid?.folder;

        if (folder) {
            grid.store.baseParams = {...grid.store.baseParams, account_id: folder.account_id, mailbox: folder.folder_name};
            grid.store.load().catch(() => {})
        }
    }

    /**
     * @summary Takes a closed tab's folder off the portlet; a failure shows the folders again.
     * @param {Object|null} folder
     */
    async disableFolder(folder) {
        let me = this;

        if (!folder) {
            return
        }

        try {
            await client.legacy('email/portlet/disablePortletFolder', {account_id: folder.account_id, mailbox: folder.folder_name});
            // the last folder gone: "No folders have been added." as classic after its reload
            me.isDestroyed || me.getCount() || me.refresh()
        } catch (e) {
            me.isDestroyed || (notifyError(me, e), me.refresh())
        }
    }

    /**
     * @summary Opens a message in a window (classic GO.email.showMessageDialog()) and marks it read once shown.
     * @param {Object} folder
     * @param {Object|null} record
     */
    openMessage(folder, record) {
        let me = this;

        record && openMessageWindow({appName: me.appName, windowId: me.windowId, accountId: Number(folder.account_id), mailbox: folder.folder_name, uid: Number(record.uid)})
            .getReference('messagePanel')?.on('load', ({message: shown}) => me.markSeen(folder, record, shown))
    }

    /**
     * @summary Marks the opened message as read like the e-mail client does (Main), unless the account keeps
     * messages unread (do_not_mark_as_read)
     * @param {Object} folder
     * @param {Object} record the grid's record
     * @param {Object} shown email/message/view data
     * @protected
     */
    async markSeen(folder, record, shown) {
        let me = this;

        if (record.seen || shown?.seen || shown?.do_not_mark_as_read) {
            return
        }

        try {
            await setFlag(Number(folder.account_id), folder.folder_name, [Number(record.uid)], 'Seen', false);
            record.seen = true
        } catch (e) {
            me.isDestroyed || notifyError(me, e)
        }
    }

    /**
     * @summary "Settings": the folders of the portlet
     */
    async openSettings() {
        let me = this;

        try {
            const {default: PortletFoldersDialog} = await import('./PortletFoldersDialog.mjs');

            me.isDestroyed || Neo.create(PortletFoldersDialog, {appName: me.appName, windowId: me.windowId})
                .on('close', () => me.refresh())
        } catch (e) {
            notifyError(me, e)
        }
    }
}

export default Neo.setupClass(EmailPortlet);
