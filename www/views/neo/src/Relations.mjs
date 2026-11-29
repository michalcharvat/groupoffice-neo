import client from './jmap/Client.mjs';

/**
 * The default relations of every entity: GO entities name their creator and modifier this way
 * @type {Object<String, Object>}
 */
const DEFAULTS = {
    creator : {store: 'Principal', fk: 'createdBy'},
    modifier: {store: 'Principal', fk: 'modifiedBy'}
};

/**
 * @summary Related entities of JMAP records, resolved by foreign key (ExtJS go.Relations, the
 * `relations` of go.Entities and Entity.findRelation()).
 *
 * A module declares the relations of its entities once, as the `relations` of the entities in its
 * ExtJS Module.js (`store` is the related entity, `fk` the property with its id or ids; nested
 * for a path such as "customFields.user"):
 *
 *     relations.register('AmdCrewMember', {
 *         vessel: {store: 'AmdVessel', fk: 'vesselId'},
 *         users : {store: 'Principal', fk: 'userIds'}    // an array of ids: an array of entities
 *     });
 *
 * GO.data.JmapStore and GO.detail.Panel take `relations: ['creator', 'vessel']` and put the related
 * entities on the records (`record.vessel.name`), as ExtJS stores with `type: 'relation'` fields and
 * go.detail.Panel `relations` did. `creator` and `modifier` (Principal by createdBy / modifiedBy)
 * need no declaration. A related entity that is deleted or not readable is null (left out of an
 * array). `{name: 'users', limit: 5}` resolves the first 5 ids only and puts the count of all in
 * `record._meta.users.total`.
 *
 * Unlike ExtJS there is no entity cache: get() asks the server each time, one Entity/get per
 * related entity for all records together.
 * @class GO.Relations
 */
class Relations {
    /** entity name → relation tree */
    #entities = new Map()

    /**
     * @summary Declares (adds to) the relations of an entity.
     * @param {String} entity e.g. 'Note'
     * @param {Object} relations name → {store, fk}, or name → nested relations for a path
     */
    register(entity, relations) {
        this.#entities.set(entity, merge(this.#entities.get(entity) || {}, relations))
    }

    /**
     * @summary A property value for Entity/set: the entities of relations named as their fk (get() put them in
     * place of the ids) back as ids, nested relations of another name left out. With `loaded`, such a value equal to
     * the loaded one is sent as the server had it (an unreadable entity resolved to null, a `limit` to its first ids).
     * @param {String} entity e.g. 'Note'
     * @param {String} name top level property, e.g. 'customFields'
     * @param {*} value
     * @param {Object} [loaded] {raw, resolved}: the record's JMAP data before and after get()
     * @returns {*}
     */
    toIds(entity, name, value, loaded) {
        return toIds(value, (this.#entities.get(entity) || {})[name], name, loaded?.raw?.[name], loaded?.resolved?.[name])
    }

    /**
     * @summary A relation of an entity by name or path (ExtJS Entity.findRelation()).
     * @param {String} entity
     * @param {String} path e.g. 'creator', 'customFields.user'
     * @returns {Object|null} {store, fk, path, name}: path is the part before the name ('' or 'customFields.')
     */
    find(entity, path) {
        const parts = path.split('.'),
              name  = parts.pop();

        let current = this.#entities.get(entity) || {};

        for (const part of parts) {
            current = current[part];

            if (!current || typeof current !== 'object') {
                return null
            }
        }

        const relation = current[name] || (parts.length ? null : DEFAULTS[name]);

        return relation?.store && relation.fk ? {...relation, name, path: parts.length ? parts.join('.') + '.' : ''} : null
    }

    /**
     * @summary The related entities of relations, e.g. to watch them for changes.
     * @param {String} entity
     * @param {Array<String|Object>} relations names or {name, limit}
     * @returns {String[]}
     */
    stores(entity, relations) {
        return [...new Set((relations || []).map(rel => this.find(entity, rel.name || rel)?.store).filter(Boolean))]
    }

    /**
     * @summary Puts the related entities on the records (plain JMAP data, changed in place).
     * @param {String} entity entity of the records
     * @param {Object[]} records
     * @param {Array<String|Object>} relations names or {name, limit}
     * @returns {Promise<Object<String, String[]>>} related entity → ids that were asked for (ExtJS watchRelations)
     */
    async get(entity, records, relations) {
        const wanted = {}, // store → Set of ids
              found  = {}, // store → Map id → entity
              list   = (relations || []).map(rel => {
                  const c        = typeof rel === 'string' ? {name: rel} : rel,
                        relation = this.find(entity, c.name);

                  if (!relation) {
                      throw new Error('Relation ' + c.name + ' not found for ' + entity)
                  }

                  return {...relation, limit: c.limit}
              });

        list.forEach(relation => records.forEach(record => visit(record, relation, holder => {
            const key = holder[relation.fk];

            keys(key, relation.limit).forEach(id => (wanted[relation.store] ??= new Set()).add(id))
        })));

        await Promise.all(Object.entries(wanted).map(async ([store, ids]) => {
            const map = found[store] = new Map();

            try {
                (await client.get(store, [...ids])).forEach(item => map.set(String(item.id), item))
            } catch (e) {
                // the related module is off or the user may not read it: as deleted
                console.warn('GO.Relations: cannot get ' + store, e)
            }
        }));

        list.forEach(relation => records.forEach(record => {
            const lookup = id => found[relation.store]?.get(String(id)) || null;

            visit(record, relation, holder => {
                const key = holder[relation.fk];

                if (Array.isArray(key)) {
                    if (relation.limit) {
                        record._meta = record._meta || {};
                        record._meta[relation.name] = {total: key.length}
                    }

                    holder[relation.name] = keys(key, relation.limit).map(lookup).filter(Boolean)
                } else {
                    holder[relation.name] = keys(key).length ? lookup(keys(key)[0]) : null
                }
            })
        }));

        return Object.fromEntries(Object.entries(wanted).map(([store, ids]) => [store, [...ids]]))
    }
}

/**
 * @param {*} key an id or an array of ids; an entity resolved before (a relation named as its fk) counts by its id
 * @param {Number} [limit]
 * @returns {String[]} the ids that are set
 */
function keys(key, limit) {
    const ids = (Array.isArray(key) ? key : [key]).map(id => id && typeof id === 'object' ? id.id : id)
        .filter(id => id !== null && id !== undefined && id !== '').map(String);

    return limit ? ids.slice(0, limit) : ids
}

/**
 * @param {*} value
 * @param {Object} [node] relation ({store, fk}) or nested relations of value
 * @param {String} name the property holding value
 * @param {*} [raw] the loaded value before get()
 * @param {*} [resolved] the loaded value after get()
 * @returns {*} value with resolved entities as ids (see Relations.toIds())
 */
function toIds(value, node, name, raw, resolved) {
    const id = item => item && typeof item === 'object' ? item.id : item;

    if (node?.store && node.fk === name) {
        // unchanged since the load: as the server had it, undefined (left out) when it had no such key
        if (resolved !== undefined && JSON.stringify(value) === JSON.stringify(resolved)) {
            return raw
        }

        return Array.isArray(value) ? value.map(id) : id(value)
    }

    if (!node || node.store || !value || typeof value !== 'object') {
        return value
    }

    if (Array.isArray(value)) {
        const index = (item, i) => !Array.isArray(resolved) ? -1
            : item?.id !== undefined && item.id !== null ? resolved.findIndex(row => row?.id === item.id)
            // a row without an id (new) is no loaded row; rows without ids match by position while none was added or removed
            : item && typeof item === 'object' && 'id' in item || resolved.length !== value.length ? -1 : i;

        return value.map((item, i) => {
            const j = index(item, i);

            return j < 0 ? toIds(item, node, name) : toIds(item, node, name, raw?.[j], resolved[j])
        })
    }

    return Object.fromEntries(Object.entries(value)
        .filter(([key]) => !node[key]?.store || node[key].fk === key)
        .map(([key, item]) => [key, toIds(item, node[key], key, raw?.[key], resolved?.[key])])
        .filter(([, item]) => item !== undefined))
}

/**
 * Calls fn with each object at the relation's path below record (an array on the path: each item)
 * @param {Object} record
 * @param {Object} relation {path}
 * @param {Function} fn
 */
function visit(record, relation, fn) {
    const walk = (holder, parts) => {
        if (Array.isArray(holder)) {
            holder.forEach(item => walk(item, parts))
        } else if (holder && typeof holder === 'object') {
            parts.length ? walk(holder[parts[0]], parts.slice(1)) : fn(holder)
        }
    };

    walk(record, relation.path ? relation.path.slice(0, -1).split('.') : [])
}

/**
 * @param {Object} target
 * @param {Object} source
 * @returns {Object} target with the relations of source added, nested paths merged
 */
function merge(target, source) {
    Object.entries(source).forEach(([name, value]) => {
        target[name] = value && !value.store && typeof value === 'object' && typeof target[name] === 'object'
            ? merge({...target[name]}, value)
            : value
    });

    return target
}

const relations = new Relations();

// the core entities (ExtJS go/core/views/extjs3/Module.js)
relations.register('Alert', {user: {store: 'Principal', fk: 'userId'}});
relations.register('Group', {users: {store: 'Principal', fk: 'users'}, user: {store: 'Principal', fk: 'isUserGroupFor'}});
relations.register('Link', {to: {store: 'Search', fk: 'toSearchId'}});
relations.register('AuthAllowGroup', {group: {store: 'Group', fk: 'groupId'}});

export default relations;
