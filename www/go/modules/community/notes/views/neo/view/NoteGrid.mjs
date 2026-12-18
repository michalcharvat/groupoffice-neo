import GridPanel  from '../../../../../../../views/neo/src/grid/GridPanel.mjs';
import JmapStore  from '../../../../../../../views/neo/src/data/JmapStore.mjs';
import client     from '../../../../../../../views/neo/src/jmap/Client.mjs';
import {escapeHtml, formatUserDateTime, smartDateTime} from '../../../../../../../views/neo/src/Format.mjs';
import {translator} from '../../../../../../../views/neo/src/Translate.mjs';
import NoteModel  from '../model/Note.mjs';
import {isLocked} from './Encrypt.mjs';

const t = translator('community', 'notes');

// GOUI loads 20 per scroll step; 40 fills a tall screen in one request
const PAGE_SIZE = 40;

const dateTimeRenderer = ({value}) => value ? `<span title="${escapeHtml(formatUserDateTime(value))}">${escapeHtml(smartDateTime(value))}</span>` : '';

/** Principal id → name, for the "Created by" / "Modified by" columns */
const principalNames = new Map();

const principalRenderer = ({value}) => value ? escapeHtml(principalNames.get(String(value)) ?? '') : '';

/**
 * @summary The notes grid (ExtJS go.modules.community.notes.NoteGrid, GOUI NoteGrid): notes by name, the lock of an
 * encrypted note, dates and creator / modifier, a column per custom field; more notes load on scroll.
 *
 * The host filters its JmapStore (`noteBookId`, search) and loads it.
 *
 *     {module: NoteGrid, reference: 'grid', flex: 1}
 *
 * @class GO.community.notes.view.NoteGrid
 * @extends GO.grid.GridPanel
 */
class NoteGrid extends GridPanel {
    static config = {
        /**
         * @member {String} className='GO.community.notes.view.NoteGrid'
         * @protected
         */
        className: 'GO.community.notes.view.NoteGrid',
        // GO.grid.GridPanel: `navigate` on a row click, store load errors notified
        navigateOnRowClick: true,
        notifyLoadError   : true,
        // GOUI NoteGrid columns; right click on the header shows/hides them
        stateId: 'notes-noteGrid',
        // a column per custom field, hidden ones in the column menu
        customFieldsEntity: 'Note',
        columns: [{
            dataField: 'id',
            text     : t('ID'),
            width    : 80,
            hidden   : true
        }, {
            dataField: 'name',
            text     : t('Name'),
            flex     : 1,
            hideable : false,
            renderer : ({record}) => (isLocked(record) ? '🔒 ' : '') + escapeHtml(record.name)
        }, {
            dataField: 'createdAt',
            text     : t('Created at'),
            cellAlign: 'right',
            width    : 164,
            hidden   : true,
            renderer : dateTimeRenderer
        }, {
            // GOUI datetimecolumn: right aligned, smart date, full date as title
            dataField: 'modifiedAt',
            text     : t('Modified at'),
            cellAlign: 'right',
            width    : 164,
            renderer : dateTimeRenderer
        }, {
            dataField: 'createdBy',
            stateKey : 'creator/name',
            text     : t('Created by'),
            width    : 160,
            hidden   : true,
            renderer : principalRenderer
        }, {
            dataField: 'modifiedBy',
            stateKey : 'modifier/name',
            text     : t('Modified by'),
            width    : 160,
            hidden   : true,
            renderer : principalRenderer
        }]
    }

    /**
     * @summary Multi selection and the notes store: GO.grid.GridPanel reads both from the instance config.
     * @param {Object} config
     */
    construct(config) {
        super.construct({
            // ctrl/shift + click: more notes, deleted at once (MultiSelectToolbar)
            multiSelect: true,
            store      : {
                module    : JmapStore,
                entity    : 'Note',
                model     : NoteModel,
                pageSize  : PAGE_SIZE,
                // GOUI: more notes load when the grid is scrolled to the end
                scrollLoad: true,
                // the creator/modifier columns show names: GO sorts names as creator/modifier
                serverSortProperties: {createdBy: 'creator', modifiedBy: 'modifier'},
                // shows the header's sort arrow; JmapStore sends it to the server
                sorters   : [{property: 'name', direction: 'ASC'}],
                properties: ['id', 'name', 'content', 'type', 'noteBookId', 'createdAt', 'modifiedAt',
                             'createdBy', 'modifiedBy', 'password', 'permissionLevel', 'filesFolderId']
            },
            ...config
        })
    }

    /**
     * @summary Loads the creator / modifier names after each page.
     */
    onConstructed() {
        const result = super.onConstructed();

        this.store.on({load: this.loadPrincipalNames, loadMore: this.loadPrincipalNames, scope: this});
        return result
    }

    /**
     * @summary Names for the "Created by" / "Modified by" columns, then the rows render again
     * @protected
     */
    async loadPrincipalNames() {
        let me      = this,
            missing = new Set();

        me.store.items.forEach(note => {
            [note.createdBy, note.modifiedBy].forEach(id => id && !principalNames.has(String(id)) && missing.add(String(id)))
        });

        if (!missing.size) {
            return
        }

        try {
            (await client.get('Principal', [...missing], ['id', 'name'])).forEach(p => principalNames.set(String(p.id), p.name))
        } catch (e) {
            return
        }

        // unknown or deleted users: don't ask again
        missing.forEach(id => principalNames.has(id) || principalNames.set(id, ''));

        !me.isDestroyed && me.view?.createViewData(false, true)
    }
}

export default Neo.setupClass(NoteGrid);
