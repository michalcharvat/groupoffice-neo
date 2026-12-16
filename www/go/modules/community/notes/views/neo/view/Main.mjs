import Toolbar       from '../../../../../../../views/neo/node_modules/neo.mjs/src/toolbar/Base.mjs';
import {LEVEL_CREATE, LEVEL_DELETE, LEVEL_MANAGE, LEVEL_WRITE} from '../../../../../../../views/neo/src/Acl.mjs';
import Button        from '../../../../../../../views/neo/src/button/Button.mjs';
import SplitButton from '../../../../../../../views/neo/src/button/SplitButton.mjs';
import SearchButton  from '../../../../../../../views/neo/src/toolbar/SearchButton.mjs';
import BatchEditButton from '../../../../../../../views/neo/src/grid/BatchEditButton.mjs';
import MultiSelectToolbar from '../../../../../../../views/neo/src/grid/MultiSelectToolbar.mjs';
import MenuList      from '../../../../../../../views/neo/src/menu/List.mjs';
import {selectRow}   from '../../../../../../../views/neo/src/grid/selectRow.mjs';
import CheckBox      from '../../../../../../../views/neo/src/component/CheckBox.mjs';
import TableTitle    from '../../../../../../../views/neo/src/component/TableTitle.mjs';
import client        from '../../../../../../../views/neo/src/jmap/Client.mjs';
import {enableDragDrop} from '../../../../../../../views/neo/src/component/dragDrop.mjs';
import {notifyError}    from '../../../../../../../views/neo/src/Notify.mjs';
import ConfirmDialog    from '../../../../../../../views/neo/src/view/ConfirmDialog.mjs';
import {destroyEntities} from '../../../../../../../views/neo/src/data/destroyEntities.mjs';
import FilterPanel      from '../../../../../../../views/neo/src/filter/FilterPanel.mjs';
import {searchFilter} from '../../../../../../../views/neo/src/filter/filterTypes.mjs';
import ModulePanel from '../../../../../../../views/neo/src/modules/ModulePanel.mjs';
import {fmt, translator} from '../../../../../../../views/neo/src/Translate.mjs';
import NoteBookDialog from './NoteBookDialog.mjs';
import NoteDetail    from './NoteDetail.mjs';
import NoteDialog    from './NoteDialog.mjs';
import {isLegacyEncrypted, isLocked} from './Encrypt.mjs';
import {plainText, shortDate} from '../../../../../../../views/neo/src/Format.mjs';
import NoteBookGrid  from './NoteBookGrid.mjs';
import NoteGrid      from './NoteGrid.mjs';

const t = translator('community', 'notes');

// filters for saved filters, GOUI modules.register({entities: [{name: 'Note', filters}]})
const NOTE_FILTERS = [
    {name: 'text',        type: 'string', multiple: false, title: t('Query')},
    {name: 'name',        type: 'string', multiple: true,  title: t('Name')},
    {name: 'content',     type: 'string', multiple: true,  title: t('Content')},
    {name: 'link',        type: 'link',   multiple: false, title: t('Has links to...')},
    {name: 'commentedat', type: 'date',   multiple: false, title: t('Commented at')},
    {name: 'modifiedat',  type: 'date',   multiple: false, title: t('Modified at')},
    {name: 'createdat',   type: 'date',   multiple: false, title: t('Created at')},
    {name: 'modifiedBy',  type: 'string', multiple: true,  title: t('Modified by')},
    {name: 'createdby',   type: 'string', multiple: true,  title: t('Created by')}
];

/** module right (Module.php rights()): delete notebooks */
const mayChangeNoteBooks = () => !!client.session?.capabilities?.['go:community:notes']?.mayChangeNoteBooks;

/**
 * @summary Notes main panel: notebooks | notes grid | note detail, laid out like the GOUI notes
 * module (go/modules/community/notes/views/goui/script/Main.ts)
 */
class Main extends ModulePanel {
    static config = {
        className: 'GO.notes.view.Main',
        cls      : ['go-notes'],
        // GOUI's id: the panel widths are shared with the GOUI notes module
        stateName: 'notes',
        /**
         * Route prefix, set by the shell (GO.view.MainView)
         * @member {String|null} moduleName=null
         */
        moduleName: null
    }

    /**
     * Note to select once the grid has loaded (deep link or after create)
     * @member {String|null} pendingNoteId=null
     */
    pendingNoteId = null
    /**
     * All note books, also while the sidebar list is filtered by its search (the add button and the default book of a new note)
     * @member {Object[]} noteBooks=[]
     */
    noteBooks = []
    /**
     * @member {String} noteBookSearch=''
     */
    noteBookSearch = ''

    /**
     * @summary Builds the west panel: the note books and the saved filters.
     */
    createWest() {
        return {
            ntype : 'container',
            cls   : ['go-scroll'],
            layout: {ntype: 'vbox', align: 'stretch'},
            items : [{
                module: Toolbar,
                flex  : 'none',
                items : [{
                    // GOUI selectallcheckboxfield
                    module   : CheckBox,
                    reference: 'selectAllNoteBooks',
                    flex     : 'none',
                    listeners: {change: ({checked}) => this.onSelectAllNoteBooks(checked)}
                }, {
                    ntype: 'component',
                    tag  : 'h4',
                    cls  : ['go-toolbar-heading'],
                    text : t('Notebooks')
                }, '->', {
                    module   : SearchButton,
                    cls      : ['small'],
                    listeners: {search: ({text}) => this.onNoteBookSearch(text)}
                }, {
                    module   : Button,
                    icon     : 'add',
                    cls      : ['small'],
                    reference: 'addNoteBookButton',
                    tooltip  : t('Add note book'),
                    handler  : () => this.openNoteBookDialog(null)
                }, this.hideWestButton()]
            }, {
                module   : NoteBookGrid,
                reference: 'noteBookList',
                flex     : 'none',
                rowMenu  : record => this.getNoteBookMenu(record)
            }, {
                module   : FilterPanel,
                reference: 'filterPanel',
                flex     : 'none',
                entity   : 'Note',
                filters  : NOTE_FILTERS,
                listeners: {filterChange: ({filter}) => this.onSavedFilterChange(filter)}
            }]
        }
    }

    /**
     * @summary Builds the center grid of the notes.
     */
    createCenter() {
        return {
            ntype : 'container',
            layout: {ntype: 'vbox', align: 'stretch'},
            items : [{
                // GOUI: the multi select toolbar covers the toolbar while rows are selected
                ntype : 'container',
                flex  : 'none',
                cls   : ['go-mstb-host'],
                items : [{
                    module: Toolbar,
                    cls   : ['go-bg-mid', 'go-border-bottom'],
                    items : [this.showWestButton(), {
                        module   : TableTitle,
                        reference: 'tableTitle',
                        // a key per form: languages like Czech need another word order than "<count> notes"
                        countEntityText: count => count === 1 ? t('1 note') : fmt(t('{count} notes'), {count}),
                        title    : t('All notes')
                    }, '->', {
                        module   : SearchButton,
                        listeners: {search: ({text}) => this.onSearch(text)}
                    }, {
                        module   : SplitButton,
                        icon     : 'add',
                        reference: 'newButton',
                        tooltip  : t('Add'),
                        handler  : 'up.onNew'
                    }, {
                        module   : Button,
                        icon     : 'more_vert',
                        reference: 'moreButton',
                        tooltip  : t('More options'),
                        handler  : 'up.showMoreMenu'
                    }]
                }, {
                    module   : MultiSelectToolbar,
                    reference: 'multiSelectToolbar',
                    gridRef  : 'grid',
                    items    : [{
                        module   : BatchEditButton,
                        entity   : 'Note',
                        listeners: {save: () => this.getReference('grid').store.load({keepCount: true}).catch(() => {})}
                    }, {
                        module   : Button,
                        icon     : 'delete',
                        reference: 'deleteSelectedButton',
                        tooltip  : t('Delete'),
                        handler  : 'up.onDeleteSelected'
                    }]
                }]
            }, {
                module   : NoteGrid,
                reference: 'grid',
                flex     : 1,
                // a phone shows the notes as a list; the notebook line only with more notebooks checked
                phoneList: {
                    lines   : 2,
                    tile    : (note, list) => this.noteTile(note, list),
                    trailing: [{
                        text       : t('Delete'),
                        icon       : 'delete',
                        color      : 'var(--c-danger)',
                        confirmText: t('Delete?'),
                        handler    : ({record}) => this.deleteNote(record, false)
                    }, {
                        text   : t('More'),
                        icon   : 'more_horiz',
                        handler: ({record}) => this.showNoteMenu(record)
                    }]
                }
            }]
        }
    }

    /**
     * @summary A note as a row of the phone list: name, the start of the content (never of encrypted content),
     * the notebook when more are checked, the modified date.
     * @param {Object} note
     * @param {GO.list.PhoneList} list
     * @returns {Object} GO.list.ListTile slots
     */
    noteTile(note, list) {
        const locked = isLocked(note);

        return {
            title       : note.name,
            subtitle    : locked ? t('Content is encrypted') : plainText(note.content, note.type).substring(0, 100),
            subtitleIcon: locked ? 'lock' : null,
            body        : list.lines === 3 ? this.getNoteBookName(note.noteBookId) : null,
            trailing    : shortDate(note.modifiedAt)
        }
    }

    /**
     * @summary "More" of a swiped note in the phone list: edit and delete, as the detail offers them.
     * @param {Object} note
     */
    showNoteMenu(note) {
        const me = this;

        MenuList.showAt({
            appName : me.appName,
            windowId: me.windowId,
            target  : me.getReference('grid').getPhoneList()?.getTileId(note),
            items   : [{
                text    : t('Edit'),
                icon    : 'edit',
                disabled: isLegacyEncrypted(note) || note.permissionLevel < LEVEL_WRITE,
                handler : () => me.openDialog(note)
            }, {separator: true}, {
                text    : t('Delete'),
                icon    : 'delete',
                disabled: note.permissionLevel < LEVEL_DELETE,
                handler : () => me.deleteNote(note)
            }]
        })
    }

    /**
     * @summary The east panel of the module: the note detail.
     */
    createEast() {
        return {
            module   : NoteDetail,
            reference: 'detail'
        }
    }

    /**
     * @summary Makes the module the dialog's owner: closing the module (MainView.closeModule) closes it.
     * @param {GO.Window} dialog
     * @returns {GO.Window}
     */
    trackDialog(dialog) {
        return dialog.registerOwner(this)
    }

    /**
     * @summary Wires the note book list, the grid and the detail, then loads.
     */
    onConstructed() {
        super.onConstructed();

        let me        = this,
            bookList  = me.getReference('noteBookList'),
            grid      = me.getReference('grid'),
            noteStore = grid.store,
            detail    = me.getReference('detail');

        bookList.selectionModel.on('selectionChange', me.onNoteBookSelectionChange, me);
        bookList.store.on('load', me.onNoteBooksLoad, me);

        grid.view.selectionModel.on('selectionChange', me.onNoteSelectionChange, me);
        // GOUI NoteGrid "delete": the Delete key deletes the selected notes
        grid.on('deleteKey', ({records}) => {
            if (records.length > 1) {
                me.onDeleteSelected()
            } else if (records[0].permissionLevel >= LEVEL_DELETE) {
                me.deleteNote(records[0])
            }
        });
        // GO.grid.RowSelectionModel keeps a clicked row selected (no selectionChange): tapping
        // the open note again (a phone after "close") must show it
        grid.on('navigate', ({record}) => {
            me.showInDetail(record);
            me.activatePanel('east')
        });
        // GO: double click edits (same rules as the detail's Edit button)
        grid.on('rowDoubleClick', ({record}) => {
            if (record && !isLegacyEncrypted(record) && record.permissionLevel >= LEVEL_WRITE) {
                me.openDialog(record)
            }
        });
        noteStore.on('load', me.onNotesLoad, me);
        me.getReference('tableTitle').store = noteStore;

        // GOUI createEast(): back to the grid on a phone
        detail.getReference('toolbar').insert(0, me.showCenterButton());

        detail.on({
            edit  : ({record}) => me.openDialog(record),
            delete: ({record}) => me.deleteNote(record)
        });

        // also reloads on push and paging, which nobody awaits
        bookList.store.on('loadError', ({error}) => me.showError(error));

        me.enableNoteDragDrop();
        me.initialLoad = me.loadInitial()
    }

    /**
     * Note books first: like GOUI, the user's default (or last used) note books start
     * checked, and the notes load for them
     */
    async loadInitial() {
        let me       = this,
            bookList = me.getReference('noteBookList'),
            settings = null;

        const [books, user] = await Promise.allSettled([
            bookList.store.load(),
            client.get('User', [client.user.id], ['notesSettings'])
        ]);

        if (me.isDestroyed) {
            return
        }

        if (user.status === 'fulfilled') {
            settings = user.value[0]?.notesSettings || null
        }

        me.notesSettings = settings;

        const ids = !settings ? [] : settings.rememberLastItems
                  ? settings.lastNoteBookIds || []
                  : [settings.defaultNoteBookId].filter(Boolean),
              records = books.status === 'fulfilled'
                  ? ids.map(id => bookList.store.get(String(id))).filter(Boolean)
                  : [];

        if (records.length) {
            me.restoringNoteBooks = true;
            bookList.selectionModel.select(records); // fires selectionChange: loads the notes
            me.restoringNoteBooks = false
        } else {
            me.getReference('grid').store.load().catch(() => {})
        }
    }

    /**
     * Called by the shell for "#notes/<path>", e.g. "#notes/note/5"
     * @param {String} path
     */
    route(path) {
        const match = path.match(/^note\/(\d+)$/);

        if (match) {
            this.showNote(match[1])
        }
    }

    async showNote(id) {
        let me     = this,
            record = me.getReference('grid').store.get(id);

        me.activatePanel('east');

        if (record) {
            me.pendingNoteId = null;
            selectRow(me.getReference('grid'), id);
            me.showInDetail(record);
            return
        }

        // not loaded (yet) or not on the current page: onNotesLoad() selects it when it shows up
        me.pendingNoteId = id;
        me.fetchIntoDetail(id)
    }

    /**
     * @summary Shows a note that is not in the grid's page ("Not found" when it is gone).
     * A later selection wins (GO.detail.Panel load()); a note loaded by id already follows pushes itself.
     * @param {String} id
     */
    fetchIntoDetail(id) {
        const detail = this.getReference('detail');

        detail.requestedId === String(id) || detail.load(id)
    }

    getNoteBookName(id) {
        // the sidebar list may be filtered by its search: noteBooks holds them all
        return this.getReference('noteBookList').store.get(id)?.name || this.noteBooks.find(b => String(b.id) === String(id))?.name || ''
    }

    /**
     * @summary Shows a note (null: none) in the detail.
     */
    showInDetail(note) {
        // also cancels a pending fetchIntoDetail()
        this.getReference('detail').setRecord(note)
    }

    /**
     * @summary Note books loaded: keeps the full list for the default book and the add button.
     */
    async onNoteBooksLoad() {
        let me = this;

        // a search shows a subset; keep the full list for the default book and the add button
        if (!me.noteBookSearch) {
            me.noteBooks = [...me.getReference('noteBookList').store.items]
        } else if (!me.noteBooks.length) {
            // searched before the first full load came back
            try {
                me.noteBooks = (await client.queryGet('NoteBook', {sort: [{property: 'name', isAscending: true}]})).list
            } catch (e) {
                me.showError(e);
                return
            }
        }

        if (!me.isDestroyed) {
            me.getReference('newButton').disabled = !me.noteBooks.some(b => b.permissionLevel >= LEVEL_CREATE);
            me.syncSelectAll();
            // the notebook line of the phone list reads the names
            me.getReference('grid').getPhoneList()?.refreshTiles()
        }
    }

    onNoteBookSearch(text) {
        this.noteBookSearch = text;
        this.getReference('noteBookList').store.setFilter({text: text || undefined}).catch(() => {})
    }

    onNoteBookSelectionChange() {
        let me   = this,
            list = me.getReference('noteBookList'),
            ids  = list.getCheckedIds();

        me.syncSelectAll();

        // GOUI: remembered for the next visit when the user wants that
        if (!me.restoringNoteBooks && me.notesSettings?.rememberLastItems) {
            client.set('User', {update: {[client.user.id]: {notesSettings: {lastNoteBookIds: ids}}}}).catch(() => {})
        }

        me.getReference('tableTitle').title = ids.length ? ids.map(id => me.getNoteBookName(id)).join(', ') : t('All notes');
        // more notebooks: the phone list shows each note's notebook on a third line
        me.getReference('grid').getPhoneList()?.set({lines: ids.length > 1 ? 3 : 2});

        // nothing checked: no restriction, all notes (same as the server and GOUI)
        me.getReference('grid').store.setFilter({noteBookId: ids.length ? ids : undefined}).catch(() => {})
    }

    syncSelectAll() {
        let list    = this.getReference('noteBookList'),
            count   = list.store.count,
            checked = list.selectionModel.getSelection().length;

        this.getReference('selectAllNoteBooks').set({
            checked      : count > 0 && checked === count,
            indeterminate: checked > 0 && checked < count
        })
    }

    onSelectAllNoteBooks(checked) {
        let model = this.getReference('noteBookList').selectionModel;

        if (checked) {
            model.select([...this.getReference('noteBookList').store.items])
        } else {
            model.deselectAll()
        }
    }

    getNoteBookMenu(record) {
        const manage = record.permissionLevel >= LEVEL_MANAGE;

        return [{
            text    : t('Edit'),
            icon    : 'edit',
            disabled: !manage,
            handler : () => this.openNoteBookDialog(record)
        }, {
            text    : t('Delete'),
            icon    : 'delete',
            // GOUI Main: also the module right
            disabled: !manage || !mayChangeNoteBooks(),
            handler : () => this.deleteNoteBook(record)
        }]
    }

    openNoteBookDialog(record) {
        let me = this;

        me.trackDialog(Neo.create(NoteBookDialog, {
            appName   : me.appName,
            windowId  : me.windowId,
            noteBookId: record?.id || null,
            name      : record?.name || ''
        }))
        // the list reloads by itself (push of the NoteBook change)
    }

    async deleteNoteBook(record) {
        let me = this;

        const confirmed = await ConfirmDialog.ask({
            appName : me.appName,
            windowId: me.windowId,
            message : fmt(t("Are you sure you want to delete '{item}'?"), {item: record.name})
        });

        if (!confirmed) {
            return
        }

        try {
            await client.set('NoteBook', {destroy: [record.id]})
        } catch (e) {
            me.showError(e)
        }
    }

    /**
     * Checked saved filters (FilterPanel), ANDed with the note book and search filters
     * @param {Object|undefined} filter
     */
    onSavedFilterChange(filter) {
        this.getReference('grid').store.setFilter({savedFilter: filter}).catch(() => {})
    }

    /**
     * Toolbar search, also with GO's "name:value" syntax (parseQuery())
     * @param {String} text
     */
    async onSearch(text) {
        const gen    = this.searchGen = (this.searchGen || 0) + 1,
              filter = await searchFilter(text, NOTE_FILTERS, 'Note');

        // a newer search may have finished first
        gen !== this.searchGen || this.isDestroyed || this.getReference('grid').store.setFilter(filter).catch(() => {})
    }

    onNoteSelectionChange({records}) {
        // more rows selected: the detail keeps its note, MultiSelectToolbar has the actions
        if (records.length > 1) {
            return
        }

        let me   = this,
            note = records[0] || null;

        // the user picked another note: forget an older deep link waiting for its page
        note && (me.pendingNoteId = null);
        // GOUI showNote(): a phone shows the detail
        note && me.activatePanel('east');
        me.showInDetail(note);

        // deep link; route() → showNote() selects without firing selectionChange again
        note && me.moduleName && Neo.Main.setRoute({value: `${me.moduleName}/note/${note.id}`, windowId: me.windowId})
    }

    /**
     * @summary Selects the note asked for by a deep link once it is loaded, keeps the detail in step.
     */
    onNotesLoad() {
        // a load can finish after the view (e.g. of a closed window) is gone
        if (this.isDestroyed || !this.getReference('grid')) {
            return
        }

        let me     = this,
            store  = me.getReference('grid').store,
            detail = me.getReference('detail'),
            id     = me.pendingNoteId || detail.record?.id;

        me.pendingNoteId = null;

        if (!id) {
            return
        }

        const record = store.get(id);

        if (record) {
            selectRow(me.getReference('grid'), id);
            me.showInDetail(record)
        } else {
            // the note is gone (deleted elsewhere) or filtered out
            me.fetchIntoDetail(id)
        }
    }

    async onNew() {
        let me = this;

        // the default editor may have changed in My account since the view loaded
        const [user] = await client.get('User', [client.user.id], ['notesSettings']).catch(() => []);

        if (me.isDestroyed) {
            return
        }

        user?.notesSettings && (me.notesSettings = user.notesSettings);
        me.openDialog(null)
    }

    /**
     * @summary Header "+" menu (GO.view.MainView)
     */
    async onQuickAdd() {
        // a fresh view still loads its note books (the default book of the new note)
        await this.initialLoad;
        this.isDestroyed || this.onNew()
    }

    /**
     * @summary Opens the note dialog: an existing note, or a new one in the checked (or first) book the user may add notes to.
     */
    openDialog(note) {
        let me        = this,
            writable  = me.noteBooks.filter(b => b.permissionLevel >= LEVEL_CREATE),
            list      = me.getReference('noteBookList'),
            checked   = list.selectionModel.getSelection().map(itemId => String(list.getItemRecordId(itemId))),
            defaultId = writable.find(b => checked.includes(b.id))?.id || writable[0]?.id;

        let dialog;

        try {
            dialog = Neo.create(NoteDialog, {
            appName  : me.appName,
            windowId : me.windowId,
            noteId   : note?.id || null,
            defaultType: me.notesSettings?.defaultType || 'html',
            values   : note
                ? {name: note.name, noteBookId: note.noteBookId, content: note.content}
                : {name: '', noteBookId: defaultId, content: ''}
            })
        } catch (e) {
            me.showError(e);
            return
        }

        me.trackDialog(dialog);

        dialog.on('saved', ({id}) => {
            if (me.isDestroyed) {
                return
            }

            me.pendingNoteId = id;
            me.getReference('grid').store.load().catch(() => {}) // loadError shows it
        })
    }

    /**
     * MultiSelectToolbar: deletes the selected notes the user may delete; also when the server refuses some
     * (destroyEntities() lists them) the deleted ones leave the selection, the detail and the grid
     */
    async onDeleteSelected() {
        let me    = this,
            grid  = me.getReference('grid'),
            notes = grid.getSelectedRecords().filter(note => note.permissionLevel >= LEVEL_DELETE);

        if (!await destroyEntities(me, 'Note', notes) || me.isDestroyed) {
            return
        }

        grid.view.selectionModel.clear();
        me.showInDetail(null);
        grid.store.load().catch(() => {}) // loadError shows it
    }

    /**
     * @summary Deletes a note, after asking unless the user confirmed already (a swipe action's confirm tap).
     * @param {Object} note
     * @param {Boolean} [ask=true]
     */
    async deleteNote(note, ask = true) {
        let me = this;

        // the swipe action is offered on every note; the More menu and the detail disable it
        if (note.permissionLevel < LEVEL_DELETE) {
            me.showError(t('Access denied'));
            return
        }

        const confirmed = !ask || await ConfirmDialog.ask({
            appName : me.appName,
            windowId: me.windowId,
            message : fmt(t("Are you sure you want to delete '{item}'?"), {item: note.name})
        });

        if (!confirmed) {
            return
        }

        try {
            await client.set('Note', {destroy: [note.id]});
            me.showInDetail(null);
            me.getReference('grid').store.load().catch(() => {}) // loadError shows it
        } catch (e) {
            me.showError(e)
        }
    }

    /**
     * GOUI Main "Import": CSV, XLSX or JSON (go.util.importFile)
     */
    async openImport() {
        const {default: ImportFileDialog} = await import('../../../../../../../views/neo/src/import/ImportFileDialog.mjs');

        Neo.create(ImportFileDialog, {
            appName : this.appName,
            windowId: this.windowId,
            entity  : 'Note',
            accept  : '.csv,.json,.xlsx'
        })
    }

    /**
     * Drag notes onto a note book in the west panel to move them there (like tasks onto a
     * task list); dragging a selected note moves the whole selection
     */
    enableNoteDragDrop() {
        let me   = this,
            grid = me.getReference('grid'),
            list = me.getReference('noteBookList');

        enableDragDrop(grid, {drag: '.neo-grid-row', group: 'notes', onDrop: () => {}})
            .catch(e => console.error('Notes drag and drop', e));

        enableDragDrop(list, {
            drop  : '.neo-list-item',
            group : 'notes',
            onDrop: event => me.onNoteBookDrop(event)
        }).catch(e => console.error('Notes drag and drop', e))
    }

    /**
     * @param {Object} event goDrop of WS/DragDrop
     */
    async onNoteBookDrop(event) {
        let me       = this,
            grid     = me.getReference('grid'),
            list     = me.getReference('noteBookList'),
            noteBook = list.store.get(list.getItemRecordId(event.targetId)),
            record   = event.source?.recordId && grid.store.get(event.source.recordId),
            selected = grid.getSelectedRecords();

        // moving checks write permission on both note books (AclItemEntity::internalValidate())
        if (!noteBook || !record || noteBook.permissionLevel < LEVEL_WRITE) {
            return
        }

        const notes = (selected.includes(record) ? selected : [record])
            .filter(note => note.permissionLevel >= LEVEL_WRITE && String(note.noteBookId) !== String(noteBook.id));

        if (!notes.length) {
            return
        }

        try {
            await client.set('Note', {update: Object.fromEntries(notes.map(note => [note.id, {noteBookId: noteBook.id}]))})
            // the grid reloads on the push
        } catch (e) {
            me.showError(e)
        }
    }

    showError(error) {
        notifyError(this, error)
    }

    /**
     * ⋮ of the grid toolbar: import, export what the grid shows (GOUI Main more menu)
     */
    showMoreMenu() {
        let me = this;

        MenuList.showAt({
            appName : me.appName,
            windowId: me.windowId,
            target  : me.getReference('moreButton').id,
            items   : [{
                text   : t('Import'),
                icon   : 'cloud_upload',
                handler: () => me.openImport()
            }, me.exportMenuItem({entity: 'Note', store: me.getReference('grid').store, formats: ['xlsx', 'csv', 'html', 'json']})]
        })
    }
}

export default Neo.setupClass(Main);
