import JmapStore from '../data/JmapStore.mjs';
import Card      from '../detail/Card.mjs';
import {avatarHtml} from '../Format.mjs';
import GridPanel from '../grid/GridPanel.mjs';
import {resolveRoute} from '../links/linkTypes.mjs';
import {entityLink} from '../links/routeLink.mjs';
import {t} from '../Translate.mjs';

const MAX_HEIGHT = '30rem',
      PAGE_SIZE  = 20;

/**
 * @summary Detail card listing the entities that point at the shown entity through a custom field:
 * e.g. on a contact, the contacts whose "Mentor" field (type Contact, "Show information panel") is it.
 *
 * GO.customfields.DetailFieldsets adds one per such field (customFields.getRelationFields()). The
 * card stays hidden without rows and starts collapsed unless the field says expandByDefault. A row's
 * name links to the entity (its module's route). Subclasses change createColumns() and `properties`
 * for an entity without a `name` (ExtJS ContactRelationGrid shows the contact's name and photo).
 * @class GO.customfields.CustomFieldRelationGrid
 * @extends GO.detail.Card
 */
class CustomFieldRelationGrid extends Card {
    static config = {
        /**
         * @member {String} className='GO.customfields.CustomFieldRelationGrid'
         * @protected
         */
        className: 'GO.customfields.CustomFieldRelationGrid',
        cls      : ['go-cf-relation-grid'],
        hidden   : true,
        /**
         * Entity that has the custom field, listed in the grid, e.g. 'Contact'
         * @member {String|null} entity=null
         */
        entity: null,
        /**
         * The custom field (GO Field entity) pointing at the shown entity
         * @member {Object|null} field=null
         */
        field: null,
        /**
         * Expanded on load; otherwise the card starts collapsed
         * @member {Boolean} expandByDefault=false
         */
        expandByDefault: false,
        /**
         * Properties of `entity` the rows load
         * @member {String[]} properties=['id','name']
         */
        properties: ['id', 'name']
    }

    /**
     * @summary The grid of the pointing entities.
     * @returns {Object[]}
     */
    createBody() {
        let me = this;

        return [{
            module   : GridPanel,
            reference: 'grid',
            hidden   : true,
            height   : GridPanel.CHROME_HEIGHT,
            style    : {maxHeight: MAX_HEIGHT},
            store    : {
                module    : JmapStore,
                entity    : me.entity,
                pageSize  : PAGE_SIZE,
                scrollLoad: true,
                sorters   : [{property: 'id', direction: 'DESC'}],
                properties: me.properties,
                model     : {fields: me.properties.map(name => name === 'id' ? {name, type: 'String'} : {name})}
            },
            columns: me.createColumns()
        }]
    }

    /**
     * @summary Grid columns; the default shows the name with an avatar, linked to the entity.
     * @returns {Object[]}
     */
    createColumns() {
        let me = this;

        return [{
            dataField: 'name',
            text     : t('Name'),
            flex     : 1,
            renderer : ({record}) => record.name
                ? avatarHtml(record.name, ['go-avatar-small']) + ' ' + entityLink(me.entity, record.id, record.name)
                : '-'
        }]
    }

    /**
     * @summary Sizes the grid to its rows and loads more when it is scrolled to the end.
     */
    onConstructed() {
        super.onConstructed();

        let me   = this,
            grid = me.getReference('grid');

        grid.store.on({load: me.onStoreLoad, loadMore: me.onStoreLoad, scope: me});
        grid.body.on('scrollEdge', () => grid.store.loadMore().catch(() => {}));
        // a phone tile has no link: a tap opens the entity as the name's link does
        grid.on('phoneTap', ({record}) => {
            const route = record && resolveRoute(me.entity, record.id);
            route && Neo.Main.setRoute({value: route, windowId: me.windowId})
        })
    }

    /**
     * @summary Card.reload(): queries the entities whose custom field holds the shown entity's id.
     */
    reload() {
        let me        = this,
            {current} = me,
            store     = me.getReference('grid').store;

        if (!current || !me.field?.databaseName) {
            me.clearData();
            return
        }

        // the custom field filters of an entity are named by databaseName
        store.setFilter({[me.field.databaseName]: current.entityId})
            // an older query failing after a newer one answered must not hide the card
            .catch(e => !me.isDestroyed && me.current === current && me.showError(e))
    }

    /**
     * @summary Hides the card and empties the grid.
     */
    clearData() {
        let me   = this,
            grid = me.getReference('grid');

        me.hidden   = true;
        grid.hidden = true;
        // not loaded: a push does not query the item shown before (an empty store reloads also while hidden)
        grid.store.emptyScope()
    }

    /**
     * @summary Shows the card with rows, sized to them; collapses it once per entity without expandByDefault.
     */
    onStoreLoad() {
        let me    = this,
            grid  = me.getReference('grid'),
            count = grid.store.getCount();

        if (me.isDestroyed || !me.current) {
            return
        }

        me.hidden   = !count;
        grid.hidden = !count;
        count && grid.fitToRows(count);

        if (count && me.loadedFor !== me.current.entityId) {
            me.loadedFor = me.current.entityId;
            me.setCollapsed(!me.expandByDefault, false)
        }
    }

    /**
     * @summary A failed query (e.g. an entity without `name`) hides the card.
     * @param {Error} e
     */
    showError(e) {
        console.warn('Custom field relation grid', this.entity, e);
        this.hidden = true
    }
}

export default Neo.setupClass(CustomFieldRelationGrid);
