import client from '../jmap/Client.mjs';

/**
 * @summary A nodeProvider of GO.tree.TreePanel over a JMAP entity (ExtJS go.tree.EntityLoader):
 * one level of Entity/query + get, one node per entity.
 *
 *     {module: TreePanel, nodeProvider: entityLoader({
 *         entity: 'NoteBook',
 *         filter: node => ({permissionLevel: 10}),        // or a fixed object
 *         sort  : [{property: 'name', isAscending: true}],
 *         node  : (data, parent) => ({children: []})      // extra node config: a leaf
 *     })}
 *
 * A node: {id: '<entity>-<id>', text: `text(data)` (default the name, plain text: the tree escapes it), entity, data}.
 * The entity's own id is `node.data.id`; the prefix keeps the ids of nodes of different entities
 * apart (header nodes, groups). `node(data, parent)` adds or overrides node keys (children,
 * icon, check, cls); the returned keys win.
 *
 * Without `children` from `node()` a node asks the provider again on expand, with that node as
 * the parent: give `filter(parent)` the parent's filter (e.g. {parentId: parent?.data.id ?? null})
 * or return `children: []` for a flat list.
 *
 * @param {Object}          config
 * @param {String}          config.entity      JMAP entity, e.g. 'AddressBook'
 * @param {Object|Function} [config.filter]    Entity/query filter, or (parent) => filter
 * @param {Object[]}        [config.sort]      Entity/query sort
 * @param {String[]}        [config.properties] Entity/get properties (default all)
 * @param {Number}          [config.limit]     page size; a level then ends in "Show more..."
 * @param {Function}        [config.text]      (data) => node text, plain text (default data.name)
 * @param {Function}        [config.node]      (data, parent) => extra node config
 * @returns {Function} (parent, {position}) => Promise<Object[]|{nodes, hasMore, consumed}>
 */
export function entityLoader({entity, filter, sort, properties, limit, text = data => data.name ?? '', node}) {
    return async (parent, {position = 0} = {}) => {
        const {list, total, ids} = await client.queryGet(entity, {
                  filter: typeof filter === 'function' ? filter(parent) : filter,
                  sort, properties, limit, position
              }),
              nodes = list.map(data => ({
                  id: entity + '-' + data.id,
                  text: String(text(data)),
                  entity,
                  data,
                  ...node?.(data, parent)
              }));

        // page by the query ids: /get leaves out ids it can't return (deleted or no access meanwhile)
        // shortcut: offset paging, a row deleted (or filtered out) before the current position between two pages
        // shifts the rest up and skips one row; upgrade to a sort-key cursor (anchor) when that matters
        return limit ? {nodes, hasMore: position + ids.length < total, consumed: ids.length} : nodes
    }
}
