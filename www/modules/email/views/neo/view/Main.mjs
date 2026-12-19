import Toolbar       from '../../../../../views/neo/node_modules/neo.mjs/src/toolbar/Base.mjs';
import {LEVEL_CREATE, LEVEL_MANAGE} from '../../../../../views/neo/src/Acl.mjs';
import Button        from '../../../../../views/neo/src/button/Button.mjs';
import SplitButton from '../../../../../views/neo/src/button/SplitButton.mjs';
import SearchButton  from '../../../../../views/neo/src/toolbar/SearchButton.mjs';
import TableTitle    from '../../../../../views/neo/src/component/TableTitle.mjs';
import {enableDragDrop} from '../../../../../views/neo/src/component/dragDrop.mjs';
import MultiSelectToolbar from '../../../../../views/neo/src/grid/MultiSelectToolbar.mjs';
import {selectRow}   from '../../../../../views/neo/src/grid/selectRow.mjs';
import MenuList      from '../../../../../views/neo/src/menu/List.mjs';
import ModuleRegistry from '../../../../../views/neo/src/ModuleRegistry.mjs';
import {notify, notifyError} from '../../../../../views/neo/src/Notify.mjs';
import {getState, setState} from '../../../../../views/neo/src/State.mjs';
import {watchPhone}  from '../../../../../views/neo/src/util/device.mjs';
import {withMask}    from '../../../../../views/neo/src/util/withMask.mjs';
import {fmt, t as coreT} from '../../../../../views/neo/src/Translate.mjs';
import ConfirmDialog from '../../../../../views/neo/src/view/ConfirmDialog.mjs';
import ModulePanel from '../../../../../views/neo/src/modules/ModulePanel.mjs';
import * as api      from '../api.mjs';
import checker       from '../checker.mjs';
import {imapText, LEVEL_DELEGATED, parseRoutePath, routePath, t} from '../util.mjs';
import * as accountActions from './account/accountActions.mjs';
import * as accountApi from './account/accountApi.mjs';
import {compose, respond} from './composer/compose.mjs';
import MessagePanel  from './message/MessagePanel.mjs';
import {openMessageWindow} from './message/openMessageWindow.mjs';
import AccountTree   from './AccountTree.mjs';
import FolderPickerDialog from './FolderPickerDialog.mjs';
import MessagesGrid, {messageTile} from './MessagesGrid.mjs';
import PromptDialog  from './PromptDialog.mjs';
import SearchDialog  from './SearchDialog.mjs';

/**
 * Quick search types (ExtJS MessagesGrid search type menu, GO.email.search_type)
 */
const SEARCH_TYPES = [
    ['any',     () => t('Any field')],
    ['from',    () => t('From')],
    ['subject', () => t('Subject')],
    ['to',      () => t('Recipient')],
    ['cc',      () => t('Recipient (CC)')],
    ['body',    () => t('Body')]
];

/**
 * @summary The e-mail module (ExtJS GO.email.EmailClient): accounts and folders | messages | message.
 *
 * Routes (below "#email/"): "<accountId>/<mailbox>[/<uid>]", the mailbox URI encoded.
 */
class Main extends ModulePanel {
    static config = {
        className: 'GO.legacy.email.view.Main',
        /**
         * "#email/<account>[/<mailbox>[/<uid>]]" (parseRoutePath()); "#email" and other paths: onUnknownRoute()
         * @member {Object} pathRoutes
         */
        pathRoutes: {'^\\d+(?:/|$)': 'routeMailbox'},
        cls      : ['go-email'],
        stateName: 'email',
        /**
         * Route prefix, set by the shell (GO.view.MainView)
         * @member {String|null} moduleName=null
         */
        moduleName: null
    }

    /**
     * The open folder
     * @member {Number|null} accountId=null
     */
    accountId = null
    /**
     * @member {String|null} mailbox=null
     */
    mailbox = null
    /**
     * Message to select once the grid has loaded (deep link)
     * @member {Number|null} pendingUid=null
     */
    pendingUid = null
    /**
     * Quick search type, see SEARCH_TYPES
     * @member {String} searchType='any'
     */
    searchType = 'any'
    /**
     * 'current' or 'all' (quick search)
     * @member {String} searchIn='current'
     */
    searchIn = 'current'
    /**
     * @member {String} searchText=''
     */
    searchText = ''
    /**
     * Advanced search: {query, searchIn, values} or null
     * @member {Object|null} advancedSearch=null
     */
    advancedSearch = null
    /**
     * Last known unread counts: "<accountId>:<mailbox>" → count
     * @member {Map<String, Number>} unseenCounts
     */
    unseenCounts = new Map()

    createWest() {
        return {
            ntype : 'container',
            layout: {ntype: 'vbox', align: 'stretch'},
            items : [{
                module: Toolbar,
                flex  : 'none',
                items : [{
                    ntype: 'component',
                    tag  : 'h4',
                    cls  : ['go-toolbar-heading'],
                    text : t('E-mail')
                }, '->', {
                    module : Button,
                    icon   : 'refresh',
                    cls    : ['small'],
                    tooltip: coreT('Refresh'),
                    handler: () => this.refresh(true)
                }, {
                    module : Button,
                    icon   : 'manage_accounts',
                    cls    : ['small'],
                    tooltip: t('Accounts'),
                    handler: () => this.openAccounts()
                }, this.hideWestButton()]
            }, {
                module   : AccountTree,
                reference: 'tree',
                flex     : 1,
                cls      : ['go-scroll']
            }, {
                ntype    : 'component',
                reference: 'usage',
                flex     : 'none',
                cls      : ['go-email-usage'],
                hidden   : true,
                text     : ''
            }]
        }
    }

    /**
     * @summary The center of the module: toolbar and the message grid.
     */
    createCenter() {
        return {
            ntype : 'container',
            layout: {ntype: 'vbox', align: 'stretch'},
            items : [{
                ntype: 'container',
                flex : 'none',
                cls  : ['go-mstb-host'],
                items: [{
                    module: Toolbar,
                    cls   : ['go-bg-mid', 'go-border-bottom'],
                    items : [this.showWestButton(), {
                        module   : TableTitle,
                        reference: 'tableTitle',
                        title    : t('E-mail')
                    }, '->', {
                        module   : Button,
                        icon     : 'mark_email_unread',
                        reference: 'unreadButton',
                        pressed  : false, // a toggle: neo 14 renders aria-pressed only for a boolean
                        tooltip  : t('Show unread'),
                        handler  : () => this.toggleFilter('unread')
                    }, {
                        module   : Button,
                        icon     : 'flag',
                        reference: 'flaggedButton',
                        pressed  : false, // a toggle: neo 14 renders aria-pressed only for a boolean
                        tooltip  : t('Show flagged'),
                        handler  : () => this.toggleFilter('flagged')
                    }, {
                        module   : SearchButton,
                        reference: 'searchButton',
                        listeners: {
                            search: ({text}) => this.onSearch(text),
                            toggle: ({open}) => this.syncSearchOptions(open)
                        }
                    }, {
                        module   : Button,
                        icon     : 'tune',
                        reference: 'searchOptionsButton',
                        tooltip  : t('Search options'),
                        handler  : () => this.showSearchMenu()
                    }, {
                        module   : Button,
                        icon     : 'delete',
                        reference: 'deleteButton',
                        cls      : ['go-email-delete'], // hidden on phones: delete is the list's swipe action (Main.scss)
                        tooltip  : coreT('Delete'),
                        disabled : true,
                        handler  : () => this.deleteMessages(this.getSelected())
                    }, {
                        module   : Button,
                        icon     : 'more_vert',
                        reference: 'moreButton',
                        tooltip  : coreT('More options'),
                        handler  : () => this.showMessageMenu(this.getSelected(), this.getReference('moreButton').id)
                    }, {
                        module   : SplitButton,
                        icon     : 'edit',
                        reference: 'composeButton',
                        tooltip  : t('Compose'),
                        handler  : () => this.onCompose()
                    }]
                }, {
                    module   : MultiSelectToolbar,
                    reference: 'multiSelectToolbar',
                    gridRef  : 'grid',
                    items    : [{
                        module   : Button,
                        icon     : 'mark_email_read',
                        reference: 'mstbReadButton',
                        tooltip  : t('Mark as read'),
                        handler: () => this.setSeen(this.getSelected(), true)
                    }, {
                        module   : Button,
                        icon     : 'mark_email_unread',
                        reference: 'mstbUnreadButton',
                        tooltip  : t('Mark as unread'),
                        handler: () => this.setSeen(this.getSelected(), false)
                    }, {
                        module   : Button,
                        icon     : 'flag',
                        reference: 'mstbFlagButton',
                        tooltip  : t('Add flag'),
                        handler: () => this.setFlagged(this.getSelected(), true)
                    }, {
                        module   : Button,
                        icon     : 'drive_file_move',
                        reference: 'mstbMoveButton',
                        tooltip  : t('Move email to...'),
                        handler  : () => this.moveMessages(this.getSelected())
                    }, {
                        module   : Button,
                        icon     : 'delete',
                        reference: 'mstbDeleteButton',
                        tooltip  : coreT('Delete'),
                        handler  : () => this.deleteMessages(this.getSelected())
                    }, {
                        module   : Button,
                        icon     : 'more_vert',
                        reference: 'mstbMoreButton',
                        tooltip  : coreT('More options'),
                        handler  : () => this.showMessageMenu(this.getSelected(), this.getReference('mstbMoreButton').id)
                    }]
                }]
            }, {
                module   : MessagesGrid,
                reference: 'grid',
                flex     : 1,
                // a tap selects the message, onSelectionChange() shows it; delete as the grid's Delete key.
                // Reply and Forward carry no links: those come from the loaded message (MessagePanel.composerLinks())
                phoneList: {
                    tile    : messageTile,
                    leading : [{
                        text   : t('Reply'),
                        icon   : 'reply',
                        color  : 'var(--c-primary)',
                        handler: ({record}) => this.respond(record)
                    }, {
                        text   : t('Forward'),
                        icon   : 'forward',
                        handler: ({record}) => this.respond(record, {forward: true})
                    }],
                    trailing: [{
                        text    : record => record.seen ? t('Mark as unread') : t('Mark as read'),
                        icon    : record => record.seen ? 'mark_email_unread' : 'mark_email_read',
                        // as the toolbar: read needs delegated, unread create (setSeen())
                        disabled: record => this.permissionLevel < (record.seen ? LEVEL_CREATE : LEVEL_DELEGATED),
                        handler : ({record}) => this.setSeen([record], !record.seen)
                    }, {
                        text    : coreT('Delete'),
                        icon    : 'delete',
                        color   : 'var(--c-danger)',
                        disabled: () => !this.mayChange(),
                        handler : ({record}) => this.deleteMessages([record])
                    }]
                }
            }]
        }
    }

    /**
     * @summary The east panel of the module: the message panel.
     */
    createEast() {
        return {
            module   : MessagePanel,
            reference: 'messagePanel'
        }
    }

    destroy(...args) {
        let me = this;

        me.removeCheckListener?.();
        me.stopWatchPhone?.();
        super.destroy(...args)
    }

    /**
     * @summary Makes the module the dialog's owner: closing the module closes it.
     * @param {GO.Window} dialog
     * @returns {GO.Window}
     */
    trackDialog(dialog) {
        return dialog.registerOwner(this)
    }

    /**
     * @summary Wires the tree, grid, store and message panel.
     */
    onConstructed() {
        super.onConstructed();

        let me    = this,
            tree  = me.getReference('tree'),
            grid  = me.getReference('grid'),
            store = grid.store,
            panel = me.getReference('messagePanel');

        tree.on({
            nodeSelect: ({node}) => me.onNodeSelect(node),
            menu      : ({node, target}) => me.showNodeMenu(node, target),
            load      : () => me.onTreeLoad(),
            expand    : ({node}) => me.syncTreeSelection(node)
        });
        me.stopWatchPhone = watchPhone(me, phone => {
            me.phone = phone;
            me.syncSearchOptions()
        });

        tree.on('loadError', ({error}) => me.showError(error));

        grid.view.selectionModel.on('selectionChange', me.onSelectionChange, me);
        // Delete, ctrl+Backspace (ExtJS GridTrait onDeleteKey → deleteSelected())
        grid.on('deleteKey', ({records}) => me.deleteMessages(records));
        grid.on('rowClick', event => {
            const sm     = grid.view.selectionModel,
                  data   = event.data || {},
                  record = event.record || sm.getRecord(data.path),
                  id     = record && grid.view.getRecordId(record);

            // a click on the shown message again (a phone after "close") shows it
            if (record && !data.ctrlKey && !data.metaKey && !data.shiftKey && sm.selectedRows.length === 1 && sm.isSelectedRow(id)) {
                me.showMessage(record);
                me.activatePanel('east')
            }
        });
        // a tap on the selected message of the phone list shows it again (after "close")
        grid.on('phoneTap', ({record}) => {
            if (record && grid.view.selectionModel.selectedRows.length === 1) {
                me.showMessage(record);
                me.activatePanel('east')
            }
        });
        // ExtJS: drafts and sent items open in the composer (task opendraft), other mail in a window
        grid.on('rowDoubleClick', ({record}) => {
            if (!record) {
                return
            }

            const response = grid.store.meta;

            (response.drafts || response.sent) && !me.multipleFolders
                ? compose({appName: me.appName, windowId: me.windowId, accountId: record.account_id,
                    loadUrl: 'email/message/openDraft', loadParams: {account_id: record.account_id, mailbox: record.mailbox, uid: record.uid}})
                : me.openInWindow(record)
        });

        Neo.main.DomEvents.registerPreventDefaultTargets({name: 'contextmenu', cls: ['go-email-grid'], windowId: me.windowId});
        grid.addDomListeners({contextmenu: me.onGridContextMenu, scope: me});

        me.enableMessageDragDrop();

        store.on('meta', ({meta}) => me.onStoreResponse(meta));
        store.on('load', me.onMessagesLoad, me);
        store.on('loadMore', me.updateCount, me);
        store.on('loadError', ({error}) => me.showError(error));

        panel.getReference('toolbar').insert(0, me.showCenterButton());
        panel.on('load', ({message}) => me.onMessageLoaded(message));

        // the mail check of the module (../checker.mjs, ExtJS GO.checker "email/account/checkUnseen")
        me.removeCheckListener = checker.onStatus(status => me.onMailStatus(status));

        getState('email-search', me.windowId).then(state => {
            if (!me.isDestroyed && state?.searchType && SEARCH_TYPES.some(([type]) => type === state.searchType)) {
                me.searchType = state.searchType
            }
        }).catch(() => {})
    }

    /**
     * @summary "#email": the folder that is open, else the first INBOX once the tree is there.
     */
    onUnknownRoute() {
        this.accountId || this.openDefaultFolder()
    }

    /**
     * @summary "#email/<account>[/<mailbox>[/<uid>]]": opens the folder (the account's INBOX without a mailbox) and
     * shows the message, see `pathRoutes`.
     * @param {String[]} match match.input is the path
     */
    routeMailbox(match) {
        let me     = this,
            target = parseRoutePath(match.input);

        // a folder without a message: a phone shows the list (Back from a message), a message still loading stays away
        if (!target?.uid) {
            me.pendingUid = null;
            me.leaveRecordRoute()
        }

        if (!target) {
            me.onUnknownRoute();
            return
        }

        if (target.mailbox === null) {
            me.openDefaultFolder(target.accountId);
            return
        }

        if (target.accountId !== me.accountId || target.mailbox !== me.mailbox) {
            me.openFolder(target.accountId, target.mailbox, {uid: target.uid, fromRoute: true})
        } else if (target.uid) {
            me.showUid(target.uid);
            // a phone shows it (the browser's Forward to a message; selectRow() fires no selectionChange)
            me.activatePanel('east')
        }
    }

    /**
     * The first account's INBOX (ExtJS opens it at start)
     * @param {Number|null} [accountId]
     */
    openDefaultFolder(accountId=null) {
        let me   = this,
            tree = me.getReference('tree');

        if (!tree.accountIds.length) {
            // onTreeLoad() comes back here
            me.wantDefaultFolder = accountId || true;
            return
        }

        const id = accountId && tree.accountIds.includes(Number(accountId)) ? Number(accountId) : tree.accountIds[0];

        me.openFolder(id, 'INBOX')
    }

    onTreeLoad() {
        let me   = this,
            tree = me.getReference('tree');

        if (me.wantDefaultFolder) {
            const accountId = me.wantDefaultFolder === true ? null : me.wantDefaultFolder;

            me.wantDefaultFolder = null;
            me.openDefaultFolder(accountId)
        }

        me.syncTreeSelection();
        me.updateUsage();
        me.updateTitle();

        // the tree's counts are fresh: remember them
        tree.nodes.forEach(node => node.entity === 'folder' && me.unseenCounts.set(`${node.accountId}:${node.mailbox}`, node.unseen || 0))
    }

    /**
     * Highlights the open folder in the tree
     */
    syncTreeSelection() {
        let me = this;

        me.accountId && me.getReference('tree').selectNode(`f:${me.accountId}:${me.mailbox}`)
    }

    /**
     * The quota of the open account (INBOX node `usage`, HTML)
     */
    updateUsage() {
        let me    = this,
            inbox = me.accountId && me.getReference('tree').getFolderNode(me.accountId, 'INBOX'),
            text  = String(inbox?.data?.usage || '').replace(/<[^>]*>/g, '').trim(),
            usage = me.getReference('usage');

        usage.text   = text;
        usage.hidden = !text
    }

    /**
     * @param {Object} node AccountTree node
     */
    onNodeSelect(node) {
        let me   = this,
            tree = me.getReference('tree');

        if (node.entity === 'account' || node.entity === 'section' || (node.entity === 'folder' && node.data?.noselect)) {
            tree.expandedIds.has(node.id) ? tree.collapse(node.id) : tree.expand(node.id).catch(e => me.showError(e));
            me.syncTreeSelection();
            return
        }

        if (node.entity === 'sectionNode' && !(node.accountId && typeof node.mailbox === 'string')) {
            tree.sections.find(s => s.id === node.sectionId)?.onSelect?.(node, me);
            return
        }

        me.openFolder(node.accountId, node.mailbox);
        // a phone shows the messages
        me.activatePanel('center')
    }

    /**
     * @summary Shows the messages of a folder
     * @param {Number} accountId
     * @param {String} mailbox
     * @param {Object} [opts]
     * @param {Number|null} [opts.uid] message to show once loaded
     * @param {Boolean} [opts.fromRoute]
     * @returns {Promise<void>}
     */
    async openFolder(accountId, mailbox, {uid=null, fromRoute=false}={}) {
        let me    = this,
            grid  = me.getReference('grid'),
            store = grid.store;

        accountId = Number(accountId);

        const otherAccount = accountId !== me.accountId,
              changed      = otherAccount || mailbox !== me.mailbox;

        me.accountId  = accountId;
        me.mailbox    = mailbox;
        me.pendingUid = uid;

        if (changed) {
            // labels belong to an account (ExtJS resetLabelFilter())
            if (otherAccount) {
                me.labelFilter = null;
                delete store.baseParams.label
            }

            me.labels = null;
            grid.view.selectionModel.clear?.();
            me.getReference('messagePanel').reset();
            // no actions on the old folder's rows while (or when failing) to load the new one
            me.permissionLevel = 0;
            store.meta         = {};
            store.totalCount   = 0;
            me.clearingStore   = true;
            store.data         = [];
            me.clearingStore   = false;
            me.updateTitle();
            me.updateButtons()
        }

        me.syncTreeSelection();
        me.updateUsage();

        fromRoute || !me.moduleName || Neo.Main.setRoute({value: `${me.moduleName}/${routePath(accountId, mailbox)}`, windowId: me.windowId});

        // a search in another folder is not kept, filters are (ExtJS)
        store.baseParams = {...store.baseParams, account_id: accountId, mailbox};
        me.applySearchParams();

        await store.load().catch(() => {}) // loadError shows it
    }

    updateTitle() {
        let me   = this,
            node = me.accountId && me.getReference('tree').getFolderNode(me.accountId, me.mailbox);

        me.getReference('tableTitle').title = node?.text || me.mailbox || t('E-mail')
    }

    /**
     * @summary Search and filter parameters of the store (no load)
     */
    applySearchParams() {
        let me     = this,
            store  = me.getReference('grid').store,
            params = {...store.baseParams},
            text   = imapText(me.searchText);

        delete params.query;
        delete params.searchIn;

        if (me.advancedSearch) {
            params.query    = me.advancedSearch.query || undefined;
            params.searchIn = me.advancedSearch.searchIn !== 'current' ? me.advancedSearch.searchIn : undefined
        } else if (text) {
            params.query    = me.searchType === 'any' ? `TEXT "${text}"` : `${me.searchType.toUpperCase()} "${text}"`;
            params.searchIn = me.searchIn === 'all' ? 'all' : undefined
        }

        Object.keys(params).forEach(key => params[key] === undefined && delete params[key]);
        store.baseParams = params;
        me.syncSearchOptions()
    }

    onSearch(text) {
        let me = this;

        me.searchText     = text || '';
        me.advancedSearch = null;
        me.applySearchParams();
        me.reload()
    }

    /**
     * @summary On phones the search options button shows only while a search is open or filters the list (also an
     * advanced search, its menu resets it); wider
     * windows always show it (the options are picked before searching there)
     * @param {Boolean} [open] whether the search overlay is open; leave it out to keep the last state
     */
    syncSearchOptions(open = this.searchOpen) {
        let me = this;

        me.searchOpen = !!open;
        me.getReference('searchOptionsButton').hidden = !!me.phone && !me.searchOpen && !me.searchText && !me.advancedSearch
    }

    /**
     * @summary ExtJS search type menu: field, current / all folders, advanced; then the account's labels
     * as a filter (ExtJS MessagesGrid settingsMenu loadLabelFilters())
     */
    async showSearchMenu() {
        const labels = await this.loadLabels().catch(() => []);

        if (this.isDestroyed) {
            return
        }

        let me      = this,
            allUids = me.getReference('grid').store.meta?.allUids || [],
            pick  = (key, value) => {
                me[key] = value;
                key === 'searchType' && setState('email-search', {searchType: value}, me.windowId).catch(() => {});

                if (me.searchText) {
                    me.advancedSearch = null;
                    me.applySearchParams();
                    me.reload()
                }
            };

        MenuList.showAt({
            appName : me.appName,
            windowId: me.windowId,
            target  : me.getReference('searchOptionsButton').id,
            items   : [
                ...SEARCH_TYPES.map(([type, text]) => ({text: text(), group: 'searchType', checked: me.searchType === type, handler: () => pick('searchType', type)})),
                {separator: true},
                {text: t('Current folder'), group: 'searchIn', checked: me.searchIn === 'current', handler: () => pick('searchIn', 'current')},
                {text: t('All folders'),    group: 'searchIn', checked: me.searchIn === 'all',     handler: () => pick('searchIn', 'all')},
                {separator: true},
                {text: t('Advanced'), icon: 'manage_search', handler: () => me.openAdvancedSearch()},
                ...(me.advancedSearch ? [{text: t('Reset search'), icon: 'search_off', handler: () => me.resetSearch()}] : []),
                // ExtJS MessagesGrid search tools "Move all", "Delete all": every message the search found
                // like 26: only after a search, not for the unread / flagged / label filters alone
                ...(allUids.length && (me.searchText || me.advancedSearch) ? [{separator: true},
                    {text: t('Move all'), icon: 'drive_file_move', disabled: !me.mayChange(), handler: () => me.onAllResults('move')},
                    {text: t('Delete all'), icon: 'delete_sweep', disabled: !me.mayChange(), handler: () => me.onAllResults('delete')}] : []),
                ...(labels.length ? [{separator: true}] : []),
                ...labels.map(label => ({text: label.name, checked: me.labelFilter === label.flag, handler: () => me.setLabelFilter(label.flag)}))
            ]
        })
    }

    /**
     * @summary Moves or deletes every message of the search result after asking, then shows the folder
     * without the search (ExtJS MessagesGrid moveAllButton, deleteAllButton)
     * @param {'move'|'delete'} action
     */
    async onAllResults(action) {
        let me   = this,
            uids = me.getReference('grid').store.meta?.allUids || [],
            {accountId, mailbox} = me;

        if (!uids.length || !me.mayChange()) {
            return
        }

        const remove    = action === 'delete',
              confirmed = await ConfirmDialog.ask({
                  appName : me.appName,
                  windowId: me.windowId,
                  title   : remove ? coreT('Confirm delete') : t('Confirm move'),
                  message : fmt(remove
                      ? t('Are you sure you want to delete all the emails from the search result? ({count} emails)')
                      : t('Are you sure you want to move all the emails from the search result? ({count} emails)'), {count: uids.length})
              });

        // UIDs belong to one mailbox: another folder opened meanwhile must not get them
        if (!confirmed || me.isDestroyed || me.accountId !== accountId || me.mailbox !== mailbox) {
            return
        }

        if (!remove && !await accountActions.openCopyMailToDialog(me,
            uids.map(uid => ({accountId, mailbox, uid, seen: null})), {move: true})) {
            return
        }

        if (me.isDestroyed) {
            return
        }

        const search = me.getReference('searchButton');

        me.searchText     = '';
        me.advancedSearch = null;
        me.applySearchParams();
        search.showSearch('');
        search.close();
        me.getReference('grid').view.selectionModel.clear?.();
        await me.reload(remove ? {delete_keys: JSON.stringify(uids)} : null);
        if (me.isDestroyed) {
            return
        }
        me.afterMessagesGone();
        me.checkUnseen()
    }

    /**
     * @summary Shows only the messages with this label, or all again when it is the current one
     * (ExtJS MessagesGrid toggleLabel(): one label at a time)
     * @param {String|null} flag
     */
    setLabelFilter(flag) {
        let me    = this,
            store = me.getReference('grid').store;

        me.labelFilter   = me.labelFilter === flag ? null : flag;
        store.baseParams = {...store.baseParams, label: me.labelFilter || undefined};
        me.labelFilter || delete store.baseParams.label;
        me.reload()
    }

    async openAdvancedSearch() {
        let me = this;

        const labels = await me.loadLabels().catch(() => []);

        if (me.isDestroyed) {
            return
        }

        const search = await SearchDialog.ask({
            appName : me.appName,
            windowId: me.windowId,
            labels,
            values  : me.advancedSearch?.values || {}
        });

        if (!search || me.isDestroyed) {
            return
        }

        me.advancedSearch = search.query || search.searchIn !== 'current' ? search : null;
        me.applySearchParams();
        me.reload()
    }

    resetSearch() {
        let me = this;

        me.advancedSearch = null;
        me.applySearchParams();
        me.reload()
    }

    /**
     * @summary Show unread / flagged messages only (ExtJS showUnreadButton, "Show flagged")
     * @param {'unread'|'flagged'} name
     */
    toggleFilter(name) {
        let me     = this,
            store  = me.getReference('grid').store,
            on     = !store.baseParams[name],
            button = me.getReference(name + 'Button');

        button.pressed   = on;
        store.baseParams = {...store.baseParams, [name]: on ? 1 : undefined};
        on || delete store.baseParams[name];
        me.reload()
    }

    /**
     * @summary Reloads the messages, keeping what is scrolled into view
     * @param {Object} [extra] parameters of this request (move, delete)
     * @returns {Promise<Object[]|null>}
     */
    reload(extra=null) {
        return this.getReference('grid').store.load({keepCount: true, params: extra || {}}).catch(() => null)
    }

    /**
     * Reloads the tree (and its counts) and the messages
     * @param {Boolean} [tree] reload the tree too
     */
    refresh(tree=false) {
        let me = this;

        tree && me.getReference('tree').reload().catch(e => me.showError(e));
        me.reload()
    }

    /**
     * @summary Follows the mailbox data of a store answer: unseen counts, columns, permission.
     * @param {Object} response email/message/store without results
     */
    onStoreResponse(response) {
        let me      = this,
            store   = me.getReference('grid').store,
            showsTo = !!(response.sent || response.drafts);

        Object.entries(response.unseen || {}).forEach(([mailbox, count]) => me.setUnseen(me.accountId, mailbox, count));

        if (response.deleteFeedback) {
            notifyError(me, new Error(response.deleteFeedback))
        }

        // sent items and drafts show the recipients in the "from" column (ExtJS)
        if (showsTo !== !!me.showsTo) {
            me.showsTo = showsTo;
            me.setColumnText('from', showsTo ? t('To') : t('Message'))
        }

        // a search over several folders: show the folder column
        if (!!response.multipleFolders !== !!me.multipleFolders) {
            me.multipleFolders = !!response.multipleFolders;
            me.getReference('grid').setColumnHidden('mailboxname', !me.multipleFolders)
        }

        me.permissionLevel = Number(response.permission_level) || 0;
        me.getReference('composeButton').disabled = !store.baseParams.account_id;
        me.updateButtons()
    }

    /**
     * @param {String} dataField
     * @param {String} text
     */
    setColumnText(dataField, text) {
        const grid   = this.getReference('grid'),
              column = grid.allColumns.find(c => c.dataField === dataField);

        if (column && column.text !== text) {
            column.text = text;
            grid.applyColumns()
        }
    }

    onMessagesLoad() {
        let me    = this,
            grid  = me.getReference('grid'),
            store = grid.store,
            panel = me.getReference('messagePanel'),
            uid   = me.pendingUid || (panel.message?.accountId === me.accountId && panel.message?.mailbox === me.mailbox ? panel.message.uid : null);

        if (me.isDestroyed || me.clearingStore) {
            return
        }

        me.updateCount();
        me.updateTitle();

        if (!uid) {
            return
        }

        const record = store.items.find(r => r.uid === Number(uid) && r.mailbox === me.mailbox);

        if (record) {
            me.pendingUid = null;
            selectRow(grid, record.id);
            panel.message?.uid === record.uid || me.showMessage(record)
        } else if (me.pendingUid) {
            // a deep link to a message that is not on the first page
            me.pendingUid = null;
            panel.load({accountId: me.accountId, mailbox: me.mailbox, uid: Number(uid)});
            me.activatePanel('east')
        } else if (!me.multipleFolders) {
            // the shown message is gone (moved, deleted)
            panel.reset()
        }
    }

    updateCount() {
        let me    = this,
            store = me.getReference('grid').store,
            total = store.totalCount || 0;

        me.getReference('tableTitle').subtitle = fmt(t('{count} messages'), {count: total})
    }

    /**
     * @summary The toolbar buttons follow the selection and the permission on the account, like the message menu
     * (ExtJS readOnly / _permissionDelegated)
     */
    updateButtons() {
        let me        = this,
            none      = !me.getSelected().length,
            change    = me.mayChange(),
            delegated = me.permissionLevel >= LEVEL_DELEGATED,
            ref       = name => me.getReference(name);

        ref('deleteButton').disabled     = none || !change;
        ref('mstbDeleteButton').disabled = !change;
        ref('mstbMoveButton').disabled   = !change;
        ref('mstbReadButton').disabled   = !delegated;
        ref('mstbFlagButton').disabled   = !delegated;
        ref('mstbUnreadButton').disabled = me.permissionLevel < LEVEL_CREATE
    }

    /**
     * Whether the user may move and delete mail of the open account (ExtJS: not readOnly)
     * @returns {Boolean}
     */
    mayChange() {
        return this.permissionLevel >= LEVEL_CREATE && !this.multipleFolders
    }

    /**
     * @summary Replies to or forwards a message of the list in the composer.
     * @param {Object} record
     * @param {Object} [options] respond() options: forward, replyAll
     */
    respond(record, options) {
        respond({appName: this.appName, windowId: this.windowId, accountId: record.account_id, mailbox: record.mailbox, uid: record.uid}, options)
    }

    /**
     * @returns {Object[]} selected messages
     */
    getSelected() {
        return this.getReference('grid')?.getSelectedRecords() || []
    }

    onSelectionChange({records}) {
        let me = this;

        me.updateButtons();

        if (records.length !== 1) {
            return
        }

        const record = records[0];

        me.showMessage(record);
        me.activatePanel('east');

        me.moduleName && Neo.Main.setRoute({value: `${me.moduleName}/${routePath(record.account_id, me.mailbox, record.mailbox === me.mailbox ? record.uid : null)}`, windowId: me.windowId})
    }

    /**
     * @param {Object} record
     */
    showMessage(record) {
        this.getReference('messagePanel').load({accountId: record.account_id, mailbox: record.mailbox, uid: record.uid})
    }

    /**
     * Deep link: select the message when it is in the grid, else load it into the view
     * @param {Number} uid
     */
    showUid(uid) {
        let me     = this,
            grid   = me.getReference('grid'),
            record = grid.store.items.find(r => r.uid === Number(uid) && r.mailbox === me.mailbox);

        if (record) {
            selectRow(grid, record.id);
            me.getReference('messagePanel').message?.uid === record.uid || me.showMessage(record)
        } else {
            me.pendingUid = uid;
            grid.store.isLoaded && me.onMessagesLoad()
        }
    }

    /**
     * MessagePanel loaded a message: mark it as read like ExtJS (unless the account says not to)
     * @param {Object} message email/message/view response
     */
    onMessageLoaded(message) {
        let me        = this,
            accountId = Number(message.account_id),
            record    = me.getReference('grid').store.items.find(r => r.account_id === accountId && r.uid === Number(message.uid) && r.mailbox === message.mailbox),
            // a window may show a message of another account than the grid
            level     = Number(me.getReference('tree').getAccountNode(accountId)?.data?.permission_level) || 0;

        if (message.seen || message.do_not_mark_as_read || (record && record.seen)) {
            return
        }

        if (level >= LEVEL_DELEGATED) {
            me.setSeen(record ? [record] : [{uid: Number(message.uid), mailbox: message.mailbox, account_id: accountId}], true, {silent: true, level})
        }
    }

    openInWindow(record) {
        let me     = this,
            dialog = me.trackDialog(openMessageWindow({appName: me.appName, windowId: me.windowId, accountId: record.account_id, mailbox: record.mailbox, uid: record.uid}));

        dialog.getReference('messagePanel')?.on('load', ({message}) => me.onMessageLoaded(message))
    }

    /**
     * Messages per mailbox (a search over several folders mixes them)
     * @param {Object[]} records
     * @returns {Map<String, Object[]>}
     */
    groupByMailbox(records) {
        const groups = new Map();

        records.forEach(record => {
            groups.has(record.mailbox) || groups.set(record.mailbox, []);
            groups.get(record.mailbox).push(record)
        });

        return groups
    }

    /**
     * Mark as read / unread (ExtJS EmailClient: "Seen" needs delegated, "unseen" CREATE)
     * @param {Object[]} records
     * @param {Boolean} seen
     * @param {Object} [opts]
     * @param {Boolean} [opts.silent] no error toast for a missing permission
     * @param {Number} [opts.level] permission level on the messages' account (default: the open one)
     */
    async setSeen(records, seen, {silent=false, level=null}={}) {
        let me = this;

        records = records.filter(r => r.seen !== seen);

        if (!records.length) {
            return
        }

        if ((level ?? me.permissionLevel) < (seen ? LEVEL_DELEGATED : LEVEL_CREATE)) {
            silent || notifyError(me, new Error(coreT("You don't have permission to perform this action")));
            return
        }

        // silent: marked read on opening, which ExtJS doesn't mask
        await me.changeFlag(records, 'Seen', !seen, record => record.seen = seen, !silent)
    }

    /**
     * @param {Object[]} records
     * @param {Boolean} flagged
     */
    async setFlagged(records, flagged) {
        let me = this;

        records = records.filter(r => r.flagged !== flagged);

        if (!records.length) {
            return
        }

        if (me.permissionLevel < LEVEL_DELEGATED) {
            notifyError(me, new Error(coreT("You don't have permission to perform this action")));
            return
        }

        await me.changeFlag(records, 'Flagged', !flagged, record => record.flagged = flagged)
    }

    /**
     * Adds or removes a label (an IMAP keyword) on messages
     * @param {Object[]} records
     * @param {Object} label {name, flag, color}
     * @param {Boolean} on
     */
    async setLabel(records, label, on) {
        let me = this;

        records = records.filter(r => (r.labels || []).some(l => l.flag === label.flag) !== on);

        if (!records.length) {
            return
        }

        await me.changeFlag(records, label.flag, !on, record => {
            const rest = (record.labels || []).filter(l => l.flag !== label.flag);
            record.labels = on ? [...rest, {name: label.name, color: label.color, flag: label.flag}] : rest
        })
    }

    /**
     * email/message/setFlag per mailbox, then the records and unread counts
     * @param {Object[]} records
     * @param {String} flag
     * @param {Boolean} clear
     * @param {Function} apply changes a record once the server did
     * @param {Boolean} [mask=true] "Loading..." while it runs (ExtJS flagMessages(): GO.request maskEl)
     * @protected
     */
    async changeFlag(records, flag, clear, apply, mask=true) {
        let me  = this,
            run = async () => {
                for (const [mailbox, group] of me.groupByMailbox(records)) {
                    const accountId = group[0].account_id,
                          response  = await api.setFlag(accountId, mailbox, group.map(r => r.uid), flag, clear);

                    group.forEach(apply);
                    response.unseen !== undefined && me.setUnseen(accountId, mailbox, response.unseen)
                }
            };

        try {
            await (mask ? withMask(me, coreT('Loading...'), run) : run())
        } catch (e) {
            me.showError(e)
        }
    }

    /**
     * @summary Moves to the trash, or deletes (in the trash or without one) after asking (ExtJS deleteSelected())
     * @param {Object[]} records
     */
    async deleteMessages(records) {
        let me    = this,
            store = me.getReference('grid').store;

        if (!records.length || !me.mayChange()) {
            return
        }

        if (store.meta.deleteConfirm) {
            const confirmed = await ConfirmDialog.ask({
                appName : me.appName,
                windowId: me.windowId,
                message : records.length === 1
                    ? fmt(coreT("Are you sure you want to delete '{item}'?"), {item: records[0].subject})
                    : fmt(coreT('Are you sure you want to delete the {count} items?'), {count: records.length})
            });

            if (!confirmed || me.isDestroyed) {
                return
            }
        }

        me.getReference('grid').view.selectionModel.clear?.();
        await me.reload({delete_keys: JSON.stringify(records.map(r => r.uid))});
        me.afterMessagesGone()
    }

    /**
     * Moves messages to a folder picked in a dialog (ExtJS drag to the tree, "Move email to...")
     * @param {Object[]} records
     */
    async moveMessages(records) {
        let me = this;

        if (!records.length || !me.mayChange()) {
            return
        }

        const target = await FolderPickerDialog.ask({appName: me.appName, windowId: me.windowId, title: t('Move email to...')});

        if (!target || me.isDestroyed) {
            return
        }

        await me.moveTo(records, target.accountId, target.mailbox)
    }

    /**
     * @summary A new message with the messages as attachments (ExtJS MessageContextMenu "Forward as attachment")
     * @param {Object[]} records
     */
    forwardAsAttachment(records) {
        let me = this;

        compose({
            appName : me.appName,
            windowId: me.windowId,
            accountId: me.accountId,
            values  : records.length === 1 ? {subject: 'Fwd: ' + records[0].subject} : {},
            addEmailAsAttachmentList: records.map(r => ({uid: r.uid, mailbox: r.mailbox}))
        })
    }

    /**
     * @summary The senders of the messages into To, CC or BCC of the open composer, or of a new one
     * (ExtJS EmailClient addSendersTo())
     * @param {Object[]} records
     * @param {'to'|'cc'|'bcc'} field
     */
    addSendersTo(records, field) {
        let me         = this,
            recipients = records.filter(r => r.sender).map(r => ({name: r.from, email: r.sender})),
            composer   = Neo.manager.Component.find('className', 'GO.legacy.email.composer.ComposerWindow')
                // the last visible one, like 26
                .filter(c => !c.isDestroyed && !c.sent && !c.hidden).pop();

        if (composer) {
            composer.addRecipients(field, recipients);
            composer.focusFirst()
        } else {
            compose({appName: me.appName, windowId: me.windowId, accountId: me.accountId, values: {[field]: recipients}})
        }
    }

    /**
     * @summary Copies messages to a folder picked in a dialog (ExtJS "Copy email to...", showCopyMailToDialog())
     * @param {Object[]} records
     */
    async copyMessages(records) {
        let me = this;

        const copied = await accountActions.openCopyMailToDialog(me, records.map(r =>
            ({accountId: r.account_id, mailbox: r.mailbox, uid: r.uid, seen: r.seen})));

        if (copied && !me.isDestroyed) {
            await me.reload();
            me.checkUnseen()
        }
    }

    /**
     * @param {Object[]} records messages of the open folder
     * @param {Number} accountId
     * @param {String} mailbox
     */
    async moveTo(records, accountId, mailbox) {
        let me   = this,
            uids = records.map(r => r.uid);

        if (Number(accountId) === me.accountId && mailbox === me.mailbox) {
            return
        }

        me.getReference('grid').view.selectionModel.clear?.();

        if (Number(accountId) === me.accountId) {
            // email/message/store moves before it lists (ExtJS AccountsTree beforenodedrop)
            await me.reload({action: 'move', messages: JSON.stringify(uids), to_mailbox: mailbox});
            me.afterMessagesGone();
            return
        }

        // another account: email/message/move copies in batches (ExtJS progress box); the
        // source is fixed now, the user may open another folder meanwhile
        const fromAccountId = me.accountId,
              fromMailbox   = me.mailbox;

        try {
            let left = uids;

            notify(me, t('Moving...'));

            while (left.length) {
                const response = await api.moveToAccount({
                    from_account_id: fromAccountId,
                    to_account_id  : accountId,
                    from_mailbox   : fromMailbox,
                    to_mailbox     : mailbox,
                    messages       : left,
                    total          : uids.length
                });

                left = response.messages?.length ? response.messages : []
            }
        } catch (e) {
            me.showError(e)
        }

        await me.reload();
        me.afterMessagesGone();
        me.checkUnseen()
    }

    /**
     * ExtJS ddGroup "EmailDD": messages dragged from the grid onto a folder of the tree (or a
     * section node of a folder, e.g. a favourite) move there, with Ctrl / Alt / Cmd they are
     * copied; tree rows: accounts change their order, folders move below another folder
     */
    enableMessageDragDrop() {
        let me   = this,
            grid = me.getReference('grid'),
            tree = me.getReference('tree');

        enableDragDrop(grid, {drag: '.neo-grid-row', group: 'email', onDrop: () => {}})
            .catch(e => console.error('E-mail drag and drop', e));

        enableDragDrop(tree, {
            drag  : '.go-email-drag',
            drop  : '.go-email-drop',
            group : 'email',
            onDrop: event => me.onTreeDrop(event)
        }).catch(e => console.error('E-mail drag and drop', e))
    }

    /**
     * @param {Object} event goDrop of WS/DragDrop
     */
    onTreeDrop(event) {
        let me     = this,
            grid   = me.getReference('grid'),
            tree   = me.getReference('tree'),
            target = tree.getNode(tree.getItemRecordId(event.targetId)),
            source = event.source;

        if (!target || !source) {
            return
        }

        if (source.rootId === tree.id) {
            const dragged = tree.getNode(tree.getItemRecordId(source.itemId));

            dragged && dragged !== target && me.onTreeNodeDrop(dragged, target);
            return
        }

        // data-record-id: the internal id or the key (Body.getRecord() takes both)
        const record   = source.recordId && grid.body.getRecord(source.recordId),
              selected = me.getSelected();

        // messages go to a folder that can hold them (not an account or a "noselect" folder)
        if (!record || !target.mailbox || target.data?.noselect) {
            return
        }

        const records = selected.includes(record) ? selected : [record];

        if (event.copy) {
            me.copyTo(records, target.accountId, target.mailbox)
        } else if (me.mayChange()) {
            me.moveTo(records, target.accountId, target.mailbox)
        }
    }

    /**
     * A tree row dropped on another one (ExtJS AccountsTree nodedrop)
     * @param {Object} dragged account or folder node
     * @param {Object} target account, folder or section node
     */
    onTreeNodeDrop(dragged, target) {
        let me   = this,
            tree = me.getReference('tree');

        if (dragged.entity === 'account') {
            if (target.entity !== 'account') {
                return
            }

            // dragged down: below the target, dragged up: above it
            const ids  = tree.accountIds.filter(id => id !== dragged.accountId),
                  down = tree.accountIds.indexOf(dragged.accountId) < tree.accountIds.indexOf(target.accountId);

            ids.splice(ids.indexOf(target.accountId) + (down ? 1 : 0), 0, dragged.accountId);
            me.saveAccountOrder(ids);
            return
        }

        // a folder below a folder or the root of its own account (email/folder/move)
        if (dragged.entity !== 'folder' || !['account', 'folder'].includes(target.entity) || target.accountId !== dragged.accountId
            || !!target.data?.noinferiors || me.isBelow(target, dragged) || tree.getParentNode(dragged.id)?.id === target.id) {
            return
        }

        me.moveFolderTo(dragged, target.entity === 'account' ? target.data?.mailbox || '' : target.mailbox)
    }

    /**
     * Copies messages to a folder of any account (ExtJS AccountsTree copyDroppedNodes,
     * email/account/copyMailTo)
     * @param {Object[]} records
     * @param {Number} accountId
     * @param {String} mailbox
     */
    async copyTo(records, accountId, mailbox) {
        let me = this;

        try {
            // ExtJS AccountsTree drop: GO.request maskEl, "Loading..." (the picker's copy says "Processing...")
            await withMask(me, coreT('Loading...'), () => accountApi.copyMailTo(records.map(r => ({
                accountId  : r.account_id,
                mailboxPath: r.mailbox,
                mailUid    : r.uid,
                seen       : r.seen ?? null
            })), accountId, mailbox));
        } catch (e) {
            me.showError(e);
            return
        }

        if (me.isDestroyed) {
            return
        }

        Number(accountId) === me.accountId && mailbox === me.mailbox && await me.reload();
        me.checkUnseen()
    }

    /**
     * The view and the tree after messages left the folder
     */
    afterMessagesGone() {
        let me    = this,
            panel = me.getReference('messagePanel'),
            store = me.getReference('grid').store;

        if (panel.message && !store.items.some(r => r.uid === panel.message.uid && r.mailbox === panel.message.mailbox)) {
            panel.reset()
        }

        me.updateButtons()
    }

    /**
     * ExtJS GO.email.moveToSpam
     * @param {Object[]} records
     */
    async moveToSpam(records) {
        let me = this;

        const confirmed = await ConfirmDialog.ask({
            appName : me.appName,
            windowId: me.windowId,
            message : t('Are you sure you want to classify this message as spam?')
        });

        if (!confirmed || me.isDestroyed) {
            return
        }

        try {
            for (const [mailbox, group] of me.groupByMailbox(records)) {
                await api.moveToSpam(group[0].account_id, mailbox, group.map(r => r.uid))
            }
        } catch (e) {
            me.showError(e)
        }

        await me.reload();
        me.afterMessagesGone();
        me.checkUnseen()
    }

    /**
     * ExtJS GO.email.moveToInbox ("not spam"): from the spam folder to INBOX
     * @param {Object[]} records
     */
    async moveToInbox(records) {
        let me = this;

        const confirmed = await ConfirmDialog.ask({
            appName : me.appName,
            windowId: me.windowId,
            message : t('Are you sure you want to remove the spam mark and move this message into your inbox?')
        });

        if (!confirmed || me.isDestroyed) {
            return
        }

        try {
            for (const record of records) {
                await api.moveToInbox(record.account_id, record.uid)
            }
        } catch (e) {
            me.showError(e)
        }

        await me.reload();
        me.afterMessagesGone();
        me.checkUnseen()
    }

    /**
     * @summary Labels are IMAP keywords: only in a folder that permits own flags, not in a result of several
     * folders (ExtJS EmailClient permittedFlags, gridReadOnlyContextMenu)
     * @returns {Boolean}
     */
    permitsLabels() {
        const me = this;

        return !me.multipleFolders && !!me.getReference('tree').getFolderNode(me.accountId, me.mailbox)?.data?.permittedFlags
    }

    /**
     * Labels of the open account (email/label/store), cached per folder
     * @returns {Promise<Object[]>}
     */
    async loadLabels() {
        let me = this;

        if (!me.labels || me.labels.accountId !== me.accountId) {
            const accountId = me.accountId,
                  list      = await api.labels(accountId);

            me.labels = Object.assign(list, {accountId})
        }

        return me.labels
    }

    onGridContextMenu(data) {
        let me     = this,
            grid   = me.getReference('grid'),
            row    = data.path.find(node => node.cls?.includes('neo-grid-row') && node.data?.recordId),
            record = row && grid.store.get(row.data.recordId);

        if (!record) {
            return
        }

        const selected = grid.getSelectedRecords(),
              records  = selected.includes(record) ? selected : [record];

        // selected without opening it: opening marks it as read
        selected.includes(record) || selectRow(grid, record.id);

        me.showMessageMenu(records, data.path[0]?.id || row.id)
    }

    /**
     * Items other modules add to the ⋮ menu without a selection (ExtJS MessagesGrid
     * settingsMenu, e.g. smime "Public SMIME certificates"): ModuleRegistry key
     * `emailMenuItems`, a function (emailMain) => GO.menu.List items
     * @returns {Object[]}
     * @protected
     */
    extraMenuItems() {
        const items = ModuleRegistry.getConfigs('emailMenuItems').flat().flatMap(fn => {
            try {
                return fn(this) || []
            } catch (e) {
                console.error('emailMenuItems', e);
                return []
            }
        });

        return items.length ? [{separator: true}, ...items] : []
    }

    /**
     * Actions on messages (ExtJS MessageContextMenu, the parts of the message list)
     * @param {Object[]} records
     * @param {String} target DOM id
     */
    async showMessageMenu(records, target) {
        let me         = this,
            generation = me.menuGeneration = (me.menuGeneration || 0) + 1,
            delegated  = me.permissionLevel >= LEVEL_DELEGATED,
            change     = me.mayChange(),
            folder     = me.getReference('tree').getFolderNode(me.accountId, me.mailbox),
            inSpam     = folder?.special === 'spam',
            labels     = [];

        if (!records.length) {
            MenuList.showAt({appName: me.appName, windowId: me.windowId, target, items: [
                {text: coreT('Refresh'), icon: 'refresh', handler: () => me.refresh(true)},
                {text: t('Accounts'), icon: 'manage_accounts', handler: () => me.openAccounts()},
                ...me.extraMenuItems()
            ]});
            return
        }

        if (delegated && me.permitsLabels()) {
            labels = await me.loadLabels().catch(() => []);

            // a newer menu, or the view is gone
            if (me.isDestroyed || generation !== me.menuGeneration) {
                return
            }
        }

        const single = records.length === 1 ? records[0] : null,
              items  = [];

        single && items.push({text: t('Open in new window'), icon: 'open_in_new', handler: () => me.openInWindow(single)}, {separator: true});

        records.some(r => !r.seen) && items.push({text: t('Mark as read'), icon: 'mark_email_read', disabled: !delegated, handler: () => me.setSeen(records, true)});
        records.some(r => r.seen) && items.push({text: t('Mark as unread'), icon: 'mark_email_unread', disabled: me.permissionLevel < LEVEL_CREATE, handler: () => me.setSeen(records, false)});
        records.some(r => !r.flagged) && items.push({text: t('Add flag'), icon: 'flag', disabled: !delegated, handler: () => me.setFlagged(records, true)});
        records.some(r => r.flagged) && items.push({text: t('Remove flag'), icon: 'outlined_flag', disabled: !delegated, handler: () => me.setFlagged(records, false)});

        if (labels.length) {
            items.push({
                text : t('Labels'),
                icon : 'label',
                items: labels.map(label => {
                    const on = records.every(r => (r.labels || []).some(l => l.flag === label.flag));
                    return {text: label.name, icon: on ? 'check_box' : 'check_box_outline_blank', handler: () => me.setLabel(records, label, !on)}
                })
            })
        }

        items.push({separator: true},
            // also in read-only folders (ExtJS gridReadOnlyContextMenu)
            {text: t('Copy email to...'), icon: 'content_copy', handler: () => me.copyMessages(records)},
            {text: t('Move email to...'), icon: 'drive_file_move', disabled: !change, handler: () => me.moveMessages(records)},
            {text: t('Forward as attachment'), icon: 'forward_to_inbox', handler: () => me.forwardAsAttachment(records)},
            inSpam
                ? {text: t('Not spam'), icon: 'move_to_inbox', disabled: !change, handler: () => me.moveToInbox(records)}
                : {text: t('Move to spam folder'), icon: 'report', disabled: !change, handler: () => me.moveToSpam(records)},
            {separator: true},
            {text: coreT('Delete'), icon: 'delete', disabled: !change, handler: () => me.deleteMessages(records)},
            {separator: true},
            {text: t('Add senders to...'), icon: 'person_add', items: [
                {text: t('To'), handler: () => me.addSendersTo(records, 'to')},
                {text: 'CC',    handler: () => me.addSendersTo(records, 'cc')},
                {text: 'BCC',   handler: () => me.addSendersTo(records, 'bcc')}
            ]});

        MenuList.showAt({appName: me.appName, windowId: me.windowId, target, items})
    }

    /**
     * Row menu of the tree: account (ExtJS AccountContextMenu), folder (MailboxContextMenu)
     * or a node of an extension section
     * @param {Object} node
     * @param {String} target DOM id
     */
    showNodeMenu(node, target) {
        let me    = this,
            tree  = me.getReference('tree'),
            items = node.entity === 'account' ? me.getAccountMenu(node)
                  : node.entity === 'folder' ? me.getFolderMenu(node)
                  : tree.sections.find(s => s.id === node.sectionId)?.rowMenu?.(node, me) || [];

        tree.showMenu(items, target)
    }

    /**
     * @param {Object} node account node
     * @returns {Object[]}
     */
    getAccountMenu(node) {
        let me    = this,
            tree  = me.getReference('tree'),
            level = Number(node.data?.permission_level) || 0,
            index = tree.accountIds.indexOf(node.accountId);

        return [{
            text    : t('Add folder'),
            icon    : 'create_new_folder',
            disabled: level < LEVEL_CREATE || !!node.data?.noinferiors,
            // the account's root (mbroot, e.g. "INBOX" on servers with folders below INBOX)
            handler : () => me.createFolder(node.accountId, node.data?.mailbox || '', node)
        }, {
            text    : t('Subscribe to folders'),
            icon    : 'checklist',
            disabled: level < LEVEL_CREATE,
            handler : () => me.afterDialog(accountActions.openFoldersDialog(me, node.accountId))
        }, {
            text   : coreT('Refresh'),
            icon   : 'refresh',
            handler: () => me.refresh(true)
        }, {separator: true}, {
            text    : t('Move up'),
            icon    : 'arrow_upward',
            disabled: index < 1,
            handler : () => me.moveAccount(node.accountId, -1)
        }, {
            text    : t('Move down'),
            icon    : 'arrow_downward',
            disabled: index < 0 || index >= tree.accountIds.length - 1,
            handler : () => me.moveAccount(node.accountId, 1)
        }, {separator: true}, {
            text    : coreT('Properties'),
            icon    : 'settings',
            disabled: level < LEVEL_MANAGE,
            handler : () => me.afterDialog(accountActions.openAccountDialog(me, node.accountId))
        }]
    }

    /**
     * @param {Object} node folder node
     * @returns {Object[]}
     */
    getFolderMenu(node) {
        let me      = this,
            tree    = me.getReference('tree'),
            level   = Number(node.data?.permission_level) || 0,
            change  = level >= LEVEL_CREATE,
            special = !!node.special,
            inbox   = tree.getFolderNode(node.accountId, 'INBOX'),
            items   = [{
                text    : t('Add folder'),
                icon    : 'create_new_folder',
                disabled: !change || !!node.data?.noinferiors,
                handler : () => me.createFolder(node.accountId, node.mailbox, node)
            }, {
                text    : t('Rename folder'),
                icon    : 'edit',
                disabled: !change || node.mailbox === 'INBOX',
                handler : () => me.renameFolder(node)
            }, {
                text    : t('Move folder'),
                icon    : 'drive_file_move',
                disabled: !change || special,
                handler : () => me.moveFolder(node)
            }, {separator: true}, {
                text    : t('Mark as read'),
                icon    : 'mark_email_read',
                disabled: level < LEVEL_DELEGATED || !!node.data?.noselect,
                handler : () => me.markFolderRead(node)
            }, {
                text    : t('Move old mails'),
                icon    : 'auto_delete',
                disabled: !change || !!node.data?.noselect,
                handler : () => me.afterDialog(accountActions.openMoveOldMailDialog(me, node.accountId, node.mailbox))
            }, {
                text    : t('Empty folder'),
                icon    : 'delete_sweep',
                disabled: !change || !!node.data?.noselect,
                handler : () => me.emptyFolder(node)
            }, {
                text    : coreT('Delete'),
                icon    : 'delete',
                disabled: !change || special,
                handler : () => me.deleteFolder(node)
            }, {separator: true}];

        // IMAP ACL ("Share"): when the server supports it, for managers (ExtJS hasAcl())
        inbox?.data?.acl_supported && level >= LEVEL_MANAGE && items.push({
            text   : t('Share'),
            icon   : 'share',
            handler: () => me.afterDialog(accountActions.openImapAclDialog(me, node.accountId, node.mailbox))
        });

        items.push({
            text    : t('Subscribe to folders'),
            icon    : 'checklist',
            disabled: !change,
            handler : () => me.afterDialog(accountActions.openFoldersDialog(me, node.accountId))
        }, {separator: true}, {
            text    : coreT('Properties'),
            icon    : 'settings',
            disabled: !change,
            handler : () => me.afterDialog(accountActions.openFolderDialog(me, node.accountId, node.mailbox))
        });

        // extension point: e.g. emailfavorites "Add to favorites"
        const extra = tree.sections.flatMap(section => section.folderMenuItems?.(node, me) || []);
        extra.length && items.push({separator: true}, ...extra);

        return items
    }

    /**
     * Reloads the tree when a dialog saved something
     * @param {Promise<Boolean>} promise
     */
    async afterDialog(promise) {
        const saved = await promise.catch(e => {
            this.showError(e);
            return false
        });

        saved && !this.isDestroyed && this.refresh(true)
    }

    openAccounts() {
        this.afterDialog(accountActions.openAccountsDialog(this))
    }

    /**
     * @param {Number} accountId
     * @param {String} parent mailbox, '' for the top level
     * @param {Object} node the node to expand afterwards
     */
    async createFolder(accountId, parent, node) {
        let me = this;

        const name = await PromptDialog.ask({appName: me.appName, windowId: me.windowId, title: t('Add folder'), labelText: t('Enter the folder name:')});

        if (!name || me.isDestroyed) {
            return
        }

        try {
            await withMask(me, coreT('Loading...'), () => api.createFolder(accountId, parent, name));
            await me.reloadTree();
            me.getReference('tree').expand(node.id).catch(() => {})
        } catch (e) {
            me.showError(e);
            me.reloadTree()
        }
    }

    async renameFolder(node) {
        let me = this;

        const name = await PromptDialog.ask({appName: me.appName, windowId: me.windowId, title: t('Rename folder'), labelText: t('Enter the folder name:'), value: node.data?.name || node.text});

        if (!name || me.isDestroyed || name === node.text) {
            return
        }

        try {
            await withMask(me, coreT('Loading...'), () => api.renameFolder(node.accountId, node.mailbox, name));

            // the open folder (or one below it) has a new name: open the INBOX
            me.isOpenFolderIn(node) && (me.accountId = null)

            await me.reloadTree();
            me.accountId || me.openDefaultFolder(node.accountId)
        } catch (e) {
            me.showError(e);
            me.reloadTree()
        }
    }

    async moveFolder(node) {
        let me = this;

        const target = await FolderPickerDialog.ask({
            appName  : me.appName,
            windowId : me.windowId,
            title    : t('Move folder'),
            accountId: node.accountId,
            allowRoot: true,
            exclude  : node.mailbox
        });

        if (!target || me.isDestroyed) {
            return
        }

        await me.moveFolderTo(node, target.mailbox)
    }

    /**
     * @param {Object} node folder node
     * @param {String} targetMailbox the new parent, the account's root folder for the top level
     */
    async moveFolderTo(node, targetMailbox) {
        let me = this;

        try {
            await withMask(me, coreT('Loading...'), () => api.moveFolder(node.accountId, node.mailbox, targetMailbox));

            me.isOpenFolderIn(node) && (me.accountId = null);

            await me.reloadTree();
            me.accountId || me.openDefaultFolder(node.accountId)
        } catch (e) {
            me.showError(e);
            me.reloadTree()
        }
    }

    async markFolderRead(node) {
        let me = this;

        const confirmed = await ConfirmDialog.ask({
            appName : me.appName,
            windowId: me.windowId,
            message : fmt(t("Are you sure you want to mark all messages in folder '{name}' as read?"), {name: node.text})
        });

        if (!confirmed || me.isDestroyed) {
            return
        }

        try {
            await withMask(me, coreT('Loading...'), () => api.markFolderRead(node.accountId, node.mailbox));
            me.setUnseen(node.accountId, node.mailbox, 0);

            if (me.accountId === node.accountId && me.mailbox === node.mailbox) {
                me.reload()
            }
        } catch (e) {
            me.showError(e)
        }
    }

    async emptyFolder(node) {
        let me = this;

        const confirmed = await ConfirmDialog.ask({
            appName : me.appName,
            windowId: me.windowId,
            message : fmt(t("Are you sure you want to EMPTY '{name}'?"), {name: node.text})
        });

        if (!confirmed || me.isDestroyed) {
            return
        }

        try {
            await withMask(me, coreT('Loading...'), () => api.truncateFolder(node.accountId, node.mailbox));
            me.setUnseen(node.accountId, node.mailbox, 0);

            if (me.accountId === node.accountId && me.mailbox === node.mailbox) {
                me.getReference('messagePanel').reset();
                me.reload()
            }

            // the trash got the messages
            me.reloadTree()
        } catch (e) {
            me.showError(e)
        }
    }

    async deleteFolder(node) {
        let me    = this,
            tree  = me.getReference('tree'),
            trash = tree.getFolderNodes(node.accountId).find(n => n.special === 'trash'),
            // the trash can't have subfolders: the folder is deleted, not moved there (ExtJS)
            trashable = !trash?.data?.noinferiors,
            inTrash   = !!trash && me.isBelow(node, trash);

        if (!trashable || inTrash || !trash) {
            const confirmed = await ConfirmDialog.ask({
                appName : me.appName,
                windowId: me.windowId,
                message : fmt(coreT("Are you sure you want to delete '{item}'?"), {item: node.text})
            });

            if (!confirmed || me.isDestroyed) {
                return
            }
        }

        try {
            await withMask(me, coreT('Loading...'), () => api.deleteFolder(node.accountId, node.mailbox, trashable));

            me.isOpenFolderIn(node) && (me.accountId = null)

            await me.reloadTree();
            me.accountId || me.openDefaultFolder(node.accountId)
        } catch (e) {
            me.showError(e);
            me.reloadTree()
        }
    }

    /**
     * Whether `node` is `ancestor` or below it in the tree
     * @param {Object} node
     * @param {Object} ancestor
     * @returns {Boolean}
     */
    isBelow(node, ancestor) {
        const tree = this.getReference('tree');

        for (let current = node; current; current = tree.getParentNode(current.id)) {
            if (current.id === ancestor.id) {
                return true
            }
        }

        return false
    }

    /**
     * Whether the open folder is `node` or below it
     * @param {Object} node folder node
     * @returns {Boolean}
     */
    isOpenFolderIn(node) {
        let me   = this,
            open = me.accountId && me.getReference('tree').getFolderNode(me.accountId, me.mailbox);

        return me.accountId === node.accountId && (me.mailbox === node.mailbox || (!!open && me.isBelow(open, node)))
    }

    /**
     * Account order of this user (ExtJS: drag accounts in the tree, email/account/saveSort)
     * @param {Number} accountId
     * @param {Number} step -1 up, 1 down
     */
    async moveAccount(accountId, step) {
        let me    = this,
            ids   = [...me.getReference('tree').accountIds],
            index = ids.indexOf(accountId),
            to    = index + step;

        if (index < 0 || to < 0 || to >= ids.length) {
            return
        }

        ids.splice(index, 1);
        ids.splice(to, 0, accountId);

        await me.saveAccountOrder(ids)
    }

    /**
     * @param {Number[]} ids all account ids, first = top
     */
    async saveAccountOrder(ids) {
        let me = this;

        try {
            await api.saveSort(ids);
            await me.reloadTree()
        } catch (e) {
            me.showError(e)
        }
    }

    /**
     * @returns {Promise<void>}
     */
    reloadTree() {
        return this.getReference('tree').reload().catch(e => this.showError(e))
    }

    /**
     * Unread count of a folder: tree and, when it is the open folder and grew, the grid
     * @param {Number} accountId
     * @param {String} mailbox
     * @param {Number} unseen
     */
    setUnseen(accountId, mailbox, unseen) {
        let me  = this,
            key = `${accountId}:${mailbox}`;

        unseen = Number(unseen) || 0;
        me.unseenCounts.set(key, unseen);
        me.getReference('tree').setUnseen(accountId, mailbox, unseen);
        // the module's badge
        checker.setUnseen(accountId, mailbox, unseen)
    }

    /**
     * Checks the mail now (../checker.mjs), e.g. after flags changed: the folder counts and
     * the module's badge follow
     * @returns {Promise<Object|null>}
     */
    checkUnseen() {
        return checker.check()
    }

    /**
     * ExtJS GO.checker email/account/checkUnseen: counts of the checked folders; new mail
     * in the open folder reloads the grid (the notification comes from ../checker.mjs)
     * @param {Object} status email_status {total_unseen, has_new, unseen: [{account_id, mailbox, unseen}]}
     */
    onMailStatus(status) {
        let me         = this,
            reloadGrid = false;

        if (me.isDestroyed) {
            return
        }

        (status.unseen || []).forEach(({account_id, mailbox, unseen}) => {
            const key = `${account_id}:${mailbox}`,
                  old = me.unseenCounts.get(key);

            if (old !== undefined && old !== Number(unseen) && Number(account_id) === me.accountId && mailbox === me.mailbox) {
                reloadGrid = true
            }

            me.setUnseen(account_id, mailbox, unseen)
        });

        reloadGrid && me.reload()
    }

    onCompose() {
        return compose({appName: this.appName, windowId: this.windowId, accountId: this.accountId})
    }

    /**
     * Header "+" menu (GO.view.MainView)
     */
    onQuickAdd() {
        // the composer: MainView says "Success" once it is sent
        return this.onCompose()
    }

    showError(error) {
        notifyError(this, error)
    }
}

export default Neo.setupClass(Main);
