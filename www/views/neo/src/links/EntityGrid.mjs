import Model     from '../../node_modules/neo.mjs/src/data/Model.mjs';
import Store     from '../../node_modules/neo.mjs/src/data/Store.mjs';
import {escapeHtml} from '../Format.mjs';
import CheckList from '../list/CheckList.mjs';
import {fileLinkTypeOptions, linkTypeOptions} from './linkTypes.mjs';

/**
 * @summary A link type of GO.links.EntityGrid
 */
class LinkTypeModel extends Model {
    static config = {
        className  : 'GO.links.model.LinkType',
        keyProperty: 'id',
        fields     : [
            {name: 'id', type: 'String'},
            {name: 'entity', type: 'String'},
            {name: 'filter'},
            {name: 'title', type: 'String'},
            {name: 'icon', type: 'String'}
        ]
    }
}

Neo.setupClass(LinkTypeModel);

/**
 * @summary Check list of the link types (ExtJS go.links.EntityGrid): icon and title per type of the
 * modules the user has (linkTypeOptions()). None checked means all types.
 *
 *     {module: EntityGrid, listeners: {entitiesChange: ({entities}) => store.setFilter({entities: entities.length ? entities : undefined})}}
 *
 * Events: entitiesChange {entities} after the user checked or unchecked a type; `entities` is the
 * Search `entities` filter ([{name, filter}]); matchesEntities() applies it to loaded links.
 * `supportsFiles` lists only the types with a files folder (fileLinkTypeOptions()); `typesLoaded` resolves once they are in.
 * @class GO.links.EntityGrid
 * @extends GO.list.CheckList
 */
class EntityGrid extends CheckList {
    static config = {
        /**
         * @member {String} className='GO.links.EntityGrid'
         * @protected
         */
        className   : 'GO.links.EntityGrid',
        baseCls     : ['go-link-entity-grid', 'go-check-list', 'neo-list'],
        displayField: 'title',
        // GOUI EntityTypeTable, ExtJS simpleSelect: a click adds a type
        clickToAdd  : true,
        /**
         * Only the types whose items have a files folder, plus File and Folder (loaded from the server)
         * @member {Boolean} supportsFiles=false
         */
        supportsFiles: false
    }

    /**
     * Resolves when the store holds the types
     * @member {Promise} typesLoaded
     */
    typesLoaded = Promise.resolve()

    /**
     * The error of a failed `supportsFiles` type load, null: none
     * @member {Error|null} typesError=null
     */
    typesError = null

    /**
     * @summary Fills the store with the link types.
     * @param {Object} config
     */
    construct(config) {
        super.construct({store: {module: Store, keyProperty: 'id', model: LinkTypeModel, data: config.supportsFiles ? [] : linkTypeOptions()}, ...config});

        let me = this;

        if (me.supportsFiles) {
            me.typesLoaded = fileLinkTypeOptions().then(data => { me.isDestroyed || (me.store.data = data) })
                .catch(e => { me.typesError = e })
        }
    }

    /**
     * @summary Fires entitiesChange when the checks change.
     */
    onConstructed() {
        super.onConstructed();

        let me = this;

        me.selectionModel.on('selectionChange', () => me.fire('entitiesChange', {entities: me.getEntities()}))
    }

    /**
     * @summary Destroys the store this list created.
     * @param {...*} args
     */
    destroy(...args) {
        const store = this.store;

        super.destroy(...args);
        store && !store.isDestroyed && store.destroy()
    }

    /**
     * @summary Icon and title of a type.
     * @param {Object} record
     * @returns {Object[]} vdom
     */
    createItemContent(record) {
        return [
            {tag: 'span', cls: ['go-check'], 'aria-hidden': true},
            {tag: 'i', cls: ['go-icon'], text: record.icon},
            {tag: 'span', cls: ['go-check-list-text'], html: escapeHtml(record.title)}
        ]
    }

    /**
     * @summary The checked types as a Search `entities` filter.
     * @param {Boolean} [all=false] every listed type instead of the checked ones
     * @returns {Object[]} [{name, filter}], empty when none is checked
     */
    getEntities(all = false) {
        const records = all ? this.store.items : this.getCheckedIds().map(id => this.store.get(id));

        return records.filter(Boolean).map(r => r.filter ? {name: r.entity, filter: r.filter} : {name: r.entity})
    }
}

/**
 * @summary Does a link target pass a type filter of EntityGrid?
 * @param {Object[]} entities [{name, filter}], empty: every type passes
 * @param {String} entity e.g. "Contact"
 * @param {String|null} filter the target's Search filter, e.g. "isOrganization"
 * @returns {Boolean}
 */
export function matchesEntities(entities, entity, filter) {
    return !entities.length || entities.some(e => e.name === entity && (!e.filter || e.filter === filter))
}

export default Neo.setupClass(EntityGrid);
