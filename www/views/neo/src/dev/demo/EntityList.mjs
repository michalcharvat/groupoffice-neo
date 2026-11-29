import Component  from '../../../node_modules/neo.mjs/src/component/Base.mjs';
import Container  from '../../../node_modules/neo.mjs/src/container/Base.mjs';
import client     from '../../jmap/Client.mjs';
import EntityList from '../../grid/EntityList.mjs';
import GridPanel  from '../../grid/GridPanel.mjs';
import {escapeHtml} from '../../Format.mjs';

/**
 * @summary The bookmark grid of the demo: its columns are the class's static config (grid.module).
 * @class GO.dev.demo.BookmarkGrid
 * @extends GO.grid.GridPanel
 */
class BookmarkGrid extends GridPanel {
    static config = {
        className: 'GO.dev.demo.BookmarkGrid',
        columns  : [
            {dataField: 'name', text: 'Name', flex: 1, renderer: ({record}) => escapeHtml(record.name)},
            {dataField: 'content', text: 'URL', width: 260, renderer: ({value}) => escapeHtml(value)},
            GridPanel.rowMenuColumn()
        ]
    }
}

Neo.setupClass(BookmarkGrid);

/**
 * @summary Dev demo: GO.grid.EntityList on the bookmarks. Add shows when the user may create in
 * one of the bookmark categories (addFor()) and opens the bookmark dialog in it; search, ⋮ export and delete,
 * the multi select toolbar and the row ⋮ come with the list. The grid is a GridPanel subclass with static
 * columns. Below: each `loadNames` call with its kind (fresh / more) and a row click's `navigate`.
 * @class GO.dev.demo.EntityList
 * @extends Neo.container.Base
 */
class EntityListDemo extends Container {
    static config = {
        className: 'GO.dev.demo.EntityList',
        layout   : {ntype: 'vbox', align: 'stretch'},
        style    : {padding: '16px', gap: '12px'},
        items    : [{
            ntype: 'component',
            flex : 'none',
            html : '<p>GO.grid.EntityList over Bookmark: search, + (shown when a category gives create permission), ' +
                   '⋮ export / delete selected, the multi select toolbar, the row ⋮, double click edits. ' +
                   'The grid is a GridPanel subclass with static columns; loadNames calls are logged below.</p>'
        }, {
            module   : EntityList,
            reference: 'list',
            flex     : 1,
            style    : {maxWidth: '720px'},
            // called on the list: logs its calls below
            loadNames: async function(records, {fresh}) {
                this.parent.log(`loadNames: ${fresh ? 'fresh' : 'more'}, ${records.length} rows`)
            },
            grid     : {
                module       : BookmarkGrid,
                stateId      : 'dev-entity-list',
                entityActions: {
                    dialog      : () => import('../../../../../go/modules/community/bookmarks/views/neo/view/BookmarkDialog.mjs'),
                    displayField: 'name'
                },
                store  : {
                    entity    : 'Bookmark',
                    model     : {keyProperty: 'id', fields: [{name: 'id', type: 'String'}, {name: 'name', type: 'String'},
                                 {name: 'content', type: 'String'}, {name: 'permissionLevel', type: 'Integer'}]},
                    sorters   : [{property: 'name', direction: 'ASC'}],
                    properties: ['id', 'name', 'content', 'permissionLevel']
                }
            }
        }, {
            module   : Component,
            reference: 'output',
            flex     : 'none',
            tag      : 'pre',
            cls      : ['go-dev-output'],
            html     : ''
        }]
    }

    /**
     * @summary Adds a line to the output below the list.
     * @param {String} text
     */
    log(text) {
        const output = this.getReference('output');

        output && (output.html = (output.html ? output.html + '\n' : '') + escapeHtml(text))
    }

    /**
     * @summary Loads the bookmarks and shows Add for the bookmark categories.
     */
    async onConstructed() {
        super.onConstructed();

        const me   = this,
              list = me.getReference('list');

        list.on('navigate', ({record}) => me.log('navigate: ' + record.name));
        list.getGrid().store.load().catch(e => console.error(e));

        const {ids} = await client.call('BookmarksCategory/query', {sort: [{property: 'name'}]}),
              id    = await list.addFor('BookmarksCategory', ids);

        id && (list.addValues = {categoryId: id})
    }
}

export default Neo.setupClass(EntityListDemo);
