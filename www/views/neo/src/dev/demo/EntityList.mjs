import Component  from '../../../node_modules/neo.mjs/src/component/Base.mjs';
import Button     from '../../button/Button.mjs';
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
 * @summary Dev demo: GO.grid.EntityList on the bookmarks. Add is enabled when the user may create in
 * one of the bookmark categories (addFor(), `addDenied: 'disable'`) and opens the bookmark dialog in it; search, ⋮ export and delete,
 * the multi select toolbar and the row ⋮ come with the list. The store is scoped to the first category
 * (`scopeKeys: ['categoryId']`, toggled by "Scope"): without it the list is empty and ⋮ Export / Delete are
 * off; selectWhenLoaded() selects the category's first bookmark once the scoped rows are in (a deep link).
 * The grid is a GridPanel subclass with static columns. Below: each `loadNames` call with its kind
 * (fresh / more), the selection and a row click's `navigate`.
 * @class GO.dev.demo.EntityList
 * @extends Neo.container.Base
 */
class EntityListDemo extends Container {
    static config = {
        className: 'GO.dev.demo.EntityList',
        layout   : {ntype: 'vbox', align: 'stretch'},
        cls      : ['go-gap-md'],
        style    : {padding: '16px'},
        items    : [{
            ntype: 'component',
            flex : 'none',
            html : '<p>GO.grid.EntityList over Bookmark: search, + (enabled when a category gives create permission), ' +
                   '⋮ export / delete selected (off until Scope sets the category), the multi select toolbar, the row ⋮, ' +
                   'double click edits. The first bookmark of the category is selected once Scope loads it (selectWhenLoaded). ' +
                   'The grid is a GridPanel subclass with static columns; loadNames calls are logged below.</p>'
        }, {
            module   : EntityList,
            reference: 'list',
            flex     : 1,
            style    : {maxWidth: '720px'},
            addDenied: 'disable',
            // handler set in onConstructed()
            tbarStart: [{module: Button, text: 'Scope', reference: 'scopeButton'}],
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
                    scopeKeys : ['categoryId'],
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
     * @summary Sets or clears the category scope of the store (and loads).
     */
    toggleScope() {
        const me = this;

        // the category is not known yet
        if (me.categoryId == null) {
            return
        }

        me.scoped = !me.scoped;
        me.getReference('list').getGrid().store.setFilter({categoryId: me.scoped ? me.categoryId : null}).catch(e => console.error(e));
        me.log('scope: ' + (me.scoped ? 'category ' + me.categoryId : 'none'))
    }

    /**
     * @summary Enables Add for the bookmark categories and waits to select the first category's first bookmark.
     */
    async onConstructed() {
        super.onConstructed();

        const me   = this,
              list = me.getReference('list');

        list.on('navigate', ({record}) => me.log('navigate: ' + record.name));
        me.getReference('scopeButton').handler = () => me.toggleScope();
        // unscoped: empties the store
        list.getGrid().store.load().catch(e => console.error(e));

        const {ids} = await client.call('BookmarksCategory/query', {sort: [{property: 'name'}]}),
              id    = await list.addFor('BookmarksCategory', ids);

        id && (list.addValues = {categoryId: id});
        me.categoryId = ids[0] ?? null;

        if (me.categoryId !== null) {
            const {ids: [first]} = await client.call('Bookmark/query', {filter: {categoryId: me.categoryId}, sort: [{property: 'name'}], limit: 1});

            me.log('selectWhenLoaded: ' + first + ' (waits for Scope)');
            list.selectWhenLoaded(first).then(record => me.log('selected: ' + (record ? record.name : 'none')))
        }
    }
}

export default Neo.setupClass(EntityListDemo);
