import client from '../jmap/Client.mjs';
import relations from '../Relations.mjs';
import RecordFactory from '../../node_modules/neo.mjs/src/data/RecordFactory.mjs';
import Store  from '../../node_modules/neo.mjs/src/data/Store.mjs';
import {setDataAndFireLoad} from './setData.mjs';

/**
 * @summary neo.mjs Store backed by a Group Office JMAP entity.
 *
 * load() runs Entity/query + Entity/get for the current page. When the server pushes a state change of the entity
 * the store asks what changed since its records (Entity/changes, GOUI JmapDataSource) and gets only the changed
 * records (pushUpdate()): a create, a destroy, an updated record not on the page or a change of a filter or sort field
 * queries the ids again and gets only those not loaded; the page is then replaced as a refresh load (beforeLoad, load
 * with keepPosition: the grid keeps selection and scroll). When the changes can't be read (cannotCalculateChanges,
 * hasMoreChanges), the answers are of a newer state than the changes, a `watch` or related type changed, rows are made
 * by `toRecords`, the load state is not known or the last load failed, the page reloads.
 *
 * `scopeKeys`: filter keys of which one must hold a value (PHP empty(): not 0, '0', '', false,
 * null, []). Without one load() empties the store, drops the answer of a running load and stops
 * push reloads until the next scoped load; loadMore() fetches nothing. For server filters that
 * add no condition for an empty value, where an unscoped query (a header sort, a push reload, a
 * search before the scope is known) would list every scope's rows (amd/pms: `vessel`,
 * `componentIn`):
 *
 *     Neo.create(JmapStore, {entity: 'AmdPmsJob', scopeKeys: ['componentIn', 'vessel']})
 *
 * `relations`: related entities put on the records before they are shown (GO.Relations, ExtJS
 * fields of `type: 'relation'`); a change of a related entity reloads the page as well:
 *
 *     Neo.create(JmapStore, {entity: 'LogEntry', relations: ['creator']})  // record.creator.name
 *
 * Editing (ExtJS go.data.Store.save()): with `trackChanges` the store remembers the fields changed by
 * record.set() since the last load (an editing grid, GO.grid.CheckColumn); save() writes them with
 * Entity/set update. A push reload waits while changes are unsaved, so it can't throw them away. Off by
 * default: views set display fields on their records (names of creators) that are no changes.
 * With `relations`, related entities put in place of their ids are sent as ids again (GO.Relations.toIds()).
 *
 *     store: {module: JmapStore, entity: 'Unit', trackChanges: true, …}
 *     grid.on('afterEdit', () => store.save().catch(e => notifyError(e)))
 *
 * `toRecords`: rows made from the queried entities, e.g. one row per attachment of a message. Paging
 * (pageSize, loadMore(), keepCount) then counts entities, not rows, and totalCount is the entities' total.
 * Not with trackChanges (its changes are keyed by row):
 *
 *     toRecords(list) {return list.flatMap(m => m.attachments.map((a, i) => ({id: m.id + ':' + i, ...a})))}
 *
 * Own changes (GOUI DataSourceStore): an Entity/set made by this store (save()) or by an `origin` that holds all its
 * components (client.set(entity, args, origin), GO.form.Dialog `origin`) patches the records in place instead of a
 * reload, when it only updated records of which the patch is known and the store was at the set's oldState. A push
 * whose state the store already holds (that of its own change, or of a reload after it) reloads nothing.
 *
 * Hidden: a push while none of the store's components is visible (GO tabs and cards unmount the inactive ones) marks
 * the store dirty; it reloads once when one becomes visible. An empty store reloads right away: its components may be
 * hidden because it is empty. `reloadWhenHidden` reloads right away, for a store that more than its components depend
 * on (a count on a button).
 */
class JmapStore extends Store {
    static config = {
        className: 'GO.data.JmapStore',
        /**
         * Grid header sorting goes to the server (see load())
         * @member {Boolean} remoteSort=true
         */
        remoteSort: true,
        /**
         * Off: neo's collection would re-sort loaded rows locally by the raw field (a relation id where the
         * server sorted by the related name), undoing the server's order. Set true for local ordering.
         * @member {Boolean} autoSort=false
         */
        autoSort: false,
        /**
         * JMAP entity name, e.g. "Note"
         * @member {String|null} entity=null
         */
        entity: null,
        /**
         * JMAP filter object passed to Entity/query
         * @member {Object} jmapFilter={}
         */
        jmapFilter: {},
        /**
         * JMAP sort, e.g. [{property: 'name', isAscending: true}]
         * @member {Object[]} jmapSort=[]
         */
        jmapSort: [],
        /**
         * Extra Entity/query arguments next to filter and sort, e.g. {viewType: 'combo'}
         * (classic go.data.Store baseParams)
         * @member {Object|null} queryArgs=null
         */
        queryArgs: null,
        /**
         * Properties to fetch with Entity/get, null for all
         * @member {String[]|null} properties=null
         */
        properties: null,
        /**
         * Reload when the server reports a change of these entities (default: entity)
         * @member {String[]|null} watch=null
         */
        watch: null,
        /**
         * GOUI scrollLoad: load() fetches the first pageSize records, loadMore() appends
         * the next ones (the grid calls it when scrolled to the end)
         * @member {Boolean} scrollLoad=false
         */
        scrollLoad: false,
        /**
         * Server sort property per field when they differ, e.g. {createdBy: 'creator'}. A list sorts by each in
         * turn: {tasklistId: ['tasklist', 'tasklistId']} keeps two lists of the same name apart (group headers).
         * Not "sortProperties": neo.collection.Base owns that name and resets it on every sort
         * @member {Object|null} serverSortProperties=null
         */
        serverSortProperties: null,
        /**
         * Appended to a non-empty sort of a paged store (pageSize) unless the sort holds it, so rows
         * with equal sort values keep one order across pages. null for entities whose table has no
         * id column (e.g. Token, OauthAccessToken) or a CalendarEvent store sorted by start only, or their own unique column
         * @member {String|null} sortTieBreaker='id'
         */
        sortTieBreaker: 'id',
        /**
         * Filter keys of which one must hold a value, else nothing is queried (see the class docs)
         * @member {String[]|null} scopeKeys=null
         */
        scopeKeys: null,
        /**
         * Relations of the entity to resolve on the records (GO.Relations), e.g. ['creator', {name: 'users', limit: 5}]
         * @member {Array<String|Object>|null} relations=null
         */
        relations: null,
        /**
         * Remember the fields record.set() changes, for save() (see the class docs)
         * @member {Boolean} trackChanges=false
         */
        trackChanges: false,
        /**
         * (list) => Object[]: the rows of the queried entities (after relations), called on the store;
         * null: one row per entity (see the class docs)
         * @member {Function|null} toRecords=null
         */
        toRecords: null,
        /**
         * Reload on a push also when none of the store's components is visible (see the class docs)
         * @member {Boolean} reloadWhenHidden=false
         */
        reloadWhenHidden: false
    }

    /**
     * The entity state the loaded records are at (Entity/get), moved on by a patched own change
     * @member {String|null} loadedState=null
     */
    loadedState = null

    /**
     * States the loaded records moved past by patched own changes: a push of one came late and brings nothing new
     * @member {Set<String>} passedStates
     */
    passedStates = new Set()

    /**
     * A push came while no component was visible: reload when one becomes visible
     * @member {Boolean} dirty=false
     */
    dirty = false

    /**
     * Entities behind the loaded rows (toRecords): where loadMore() continues the query
     * @member {Number} entityCount=0
     */
    entityCount = 0

    /**
     * Fields changed since the last load(): record id → Set of top level field names
     * @member {Map<String, Set<String>>} changes
     */
    changes = new Map()

    /**
     * Counts tracked record changes: a push reload started before one drops its answer
     * @member {Number} changeCount=0
     */
    changeCount = 0

    /**
     * Counts dropChanges(): a failed save restores its changes only when none happened meanwhile
     * @member {Number} dropCount=0
     */
    dropCount = 0

    /**
     * A push reload was skipped while changes were unsaved or a save ran
     * @member {Boolean} pushPending=false
     */
    pushPending = false

    /**
     * trackChanges with relations: record id → {raw, resolved} copies of its JMAP data before and after GO.Relations
     * put the related entities on it, so save() sends a relation value the user did not change as the server had it
     * @member {Map<String, Object>} relationData
     */
    relationData = new Map()

    /**
     * The running save(): the next one waits for it
     * @member {Promise|null} saving=null
     */
    saving = null

    /**
     * @summary Follows server changes of the entity, `watch` and the related entities, and tracks record changes (trackChanges).
     * @param {Object} config
     */
    construct(config) {
        super.construct(config);

        // a static config's filter object is shared by every store of the class: an in-place change (Object.assign) must stay in this one
        this.jmapFilter = {...this.jmapFilter};

        let me    = this,
            watch = [...new Set([...me.watch || [me.entity], ...relations.stores(me.entity, me.relations)])];

        client.watch(watch);
        // the types whose change reloads this store (GO.list.PhoneList's pull to refresh checks them)
        me.watchedTypes = watch;

        me.on('recordChange', me.onTrackedRecordChange, me);
        me.removeChangeListener = client.on('change', event => me.isDestroyed || me.onClientChange(event));

        me.removeStateListener = client.on('stateChange', ({changed, states}) => {
            const types = changed.filter(e => watch.includes(e));

            if (!types.length) {
                return
            }

            const state = states?.[me.entity];

            if (me.showsCurrentQuery() && types.length === 1 && types[0] === me.entity && me.loadedState !== null &&
                state !== undefined && (state === me.loadedState || me.passedStates.has(state))) {
                // the records are at this state or past it: the push of an own change (patched or reloaded after it),
                // or a late one from before it
                return
            }

            // a change of another watched type (a relation): which records show it is not known
            const own = types.length === 1 && types[0] === me.entity;

            if (me.isLoaded) {
                // a store without rows reloads anyway: a component hidden until the store has rows (a card or grid
                // hidden while empty) would never show, so the reload that shows it would never come; allItems: the
                // rows a local filter hides count
                if (!me.reloadWhenHidden && (me.allItems || me).getCount() > 0 && me.isHidden()) {
                    me.postponeReload(!own);
                    return
                }

                // a pull to refresh waits for it
                me.pushLoad = own ? me.pushUpdate() : me.pushReload()
            } else if (me.isLoading) {
                // the first load may have queried before this change: load() reloads once after it
                me.pushPending = true
            }
        })
    }

    destroy(...args) {
        this.removeStateListener?.();
        this.removeChangeListener?.();
        this.cancelPostponedReload();
        super.destroy(...args)
    }

    /**
     * @summary The components showing this store (a grid and its body, a list, a combo's picker).
     * @returns {Neo.component.Base[]}
     * @protected
     */
    boundComponents() {
        return Neo.manager.Component.items.filter(c => c.store === this && !c.isDestroyed)
    }

    /**
     * @summary Whether the store has components and none of them is visible (GOUI DataSourceStore hasVisibleComponent()).
     * @returns {Boolean}
     * @protected
     */
    isHidden() {
        const components = this.boundComponents();

        return components.length > 0 && !components.some(c => JmapStore.shows(c))
    }

    /**
     * @summary Whether a component shows: it and its parents mounted, not hidden and no inactive card (GO's module
     * tabs and dialog cards keep their inactive cards in the DOM, `removeInactiveCards: false`, hidden by CSS).
     * @param {Neo.component.Base} component
     * @returns {Boolean}
     */
    static shows(component) {
        for (let c = component; c; c = c.parent) {
            if (!c.mounted || c.hidden || c.wrapperCls?.includes('neo-inactive-item')) {
                return false
            }
        }

        return true
    }

    /**
     * @summary Marks the store dirty and reloads it once when one of its components becomes visible: watches what
     * shows() reads on the components and their parents.
     * @param {Boolean} [full] a change of another type than the entity: the whole page reloads
     * @protected
     */
    postponeReload(full = false) {
        let me = this;

        me.dirty = true;
        me.dirtyFull ||= full;

        if (me.visibilityCleanups) {
            return
        }

        const check = () => {
            if (me.dirty && !me.isDestroyed && !me.isHidden()) {
                const full = me.dirtyFull;

                me.cancelPostponedReload();
                me.pushLoad = full ? me.pushReload() : me.pushUpdate()
            }
        };

        const watched = new Set();

        me.boundComponents().forEach(c => {
            for (; c; c = c.parent) {
                watched.add(c)
            }
        });

        me.visibilityCleanups = [...watched].flatMap(c => ['mounted', 'hidden', 'wrapperCls'].map(name => me.observeConfig(c, name, check)))
    }

    /**
     * @summary Drops a reload postponeReload() waits with: a load runs anyway.
     * @protected
     */
    cancelPostponedReload() {
        this.dirty = this.dirtyFull = false;
        this.visibilityCleanups?.forEach(fn => fn?.());
        this.visibilityCleanups = null
    }

    /**
     * @summary Patches the records with an own change instead of reloading (GOUI DataSourceStore onDSChange()); other
     * changes wait for their push.
     * @param {Object} event client 'change': {entity, changes, origin, patches, serverUpdated}
     * @protected
     */
    onClientChange({entity, changes, origin, patches, serverUpdated, sent}) {
        let me = this;

        // showsCurrentQuery(): not the rows of a query whose reload failed (the push retries it)
        if (entity !== me.entity || !me.showsCurrentQuery() || !me.isOwnChange({changes, origin, patches})) {
            return
        }

        // save() of this store: its records show the sent values already (relations resolved), only the server's are new
        const fromSave = origin === me && !!sent && sent === me.lastSent,
              values   = {};

        // a load replaced the records while the save ran: they show the old values, the push reloads
        if (fromSave && me.dropCount !== me.lastSentDrops) {
            return
        }

        // the list may change: membership (filter) or order (sort), also by an id that is not loaded (it may come in);
        // a relation id the record shows resolved
        // updated[id] null: no server diff, or the user can no longer read it (moved to another container): unknown
        if (changes.updated.some(id => serverUpdated[id] === null || me.affectsQuery(Object.keys(patches[id])) || !me.isPatchable(patches[id]))) {
            return
        }

        for (const id of changes.updated) {
            const record = me.findRecord(id);

            if (!record) {
                continue
            }

            // a field edited again while the save ran keeps the newer value, the next save sends it
            const edited = me.changes.get(record[me.getKeyProperty()]) || new Set();

            values[id] = {record, patch: Object.fromEntries(Object.entries(fromSave ? serverUpdated[id] || {} : patches[id])
                .filter(([key]) => !edited.has(key)))}
        }

        me.patching = true;

        try {
            Object.values(values).forEach(({record, patch}) => Object.keys(patch).length && record.set(patch))
        } finally {
            me.patching = false
        }

        // the last 50, as the client's #passedStates: a push later than that reloads
        me.passedStates.size >= 50 && me.passedStates.delete(me.passedStates.values().next().value);
        me.passedStates.add(changes.oldState);
        me.loadedState = changes.newState
    }

    /**
     * @summary Whether changed fields can move records in or out of the query or change their order: a field the
     * filter or the sort uses; any field when a filter key is no field of the records (a text search, a derived filter
     * such as hasEmailAddresses) or the server's default order applies (no sort).
     * @param {String[]} fields
     * @returns {Boolean}
     * @protected
     */
    affectsQuery(fields) {
        const me     = this,
              keys   = new Set(),
              map    = me.serverSortProperties || {},
              sample = (me.allItems || me).getAt?.(0),
              walk   = value => value && typeof value === 'object' && (Array.isArray(value) ? value.forEach(walk) :
                  Object.entries(value).forEach(([key, v]) => {key !== 'operator' && key !== 'conditions' && keys.add(key); walk(v)})),
              sort   = me.getJmapSort();

        walk(me.getJmapFilter());

        // a filter or sort that is no field of the records (text, hasEmailAddresses, a sort by the related `category`)
        // may depend on any field, and so does the server's default order (no sort)
        const unknown = key => !me.model?.getField?.(key) && sample?.[key] === undefined,
              sorted  = new Set(sort?.map(s => s.property.split('.')[0]));

        if (!sort?.length || [...keys].some(unknown) || [...sorted].some(unknown)) {
            return true
        }

        return fields.some(field => keys.has(field) || sorted.has(field) || [].concat(map[field] || []).some(property => sorted.has(property)))
    }

    /**
     * @summary A loaded record by entity id (a key of the set response, always a string).
     * @param {String} id
     * @returns {Object|null}
     * @protected
     */
    findRecord(id) {
        const items = this.allItems || this;

        return items.get(id) || items.get(Number(id)) || null
    }

    /**
     * @summary Whether record.set() can apply a patch: top level properties, none of them the id of a relation the
     * store resolves (the record shows the related entity).
     * @param {Object} patch
     * @returns {Boolean}
     * @protected
     */
    isPatchable(patch) {
        const fks = (this.relations || []).map(rel => relations.find(this.entity, rel.name || rel)).filter(Boolean)
            .map(rel => (rel.path + rel.fk).split('.')[0]);

        return Object.keys(patch).every(key => !key.includes('/') && !fks.includes(key))
    }

    /**
     * @summary The change was made by this store or a component holding all of its components, and nothing else
     * changed since the store loaded (GOUI DataSourceStore isOwnChange(), isOnlyPatched()).
     * @param {Object} event
     * @returns {Boolean}
     * @protected
     */
    isOwnChange({changes, origin, patches}) {
        let me = this;

        if (!origin || !patches || !me.loadedState || changes.oldState !== me.loadedState || !changes.newState || me.toRecords) {
            return false
        }

        // only updates of which the patch is known: a create or destroy changes the list
        if (changes.created?.length || changes.destroyed?.length || !(changes.updated || []).every(id => id in patches)) {
            return false
        }

        if (origin === me) {
            return true
        }

        // every component must belong to the origin, else another one would keep showing old data
        const components = me.boundComponents();

        return components.length > 0 && components.every(c => c === origin ||
            (origin.id && Neo.manager.Component.hasParent(c.id, origin.id)))
    }

    /**
     * @summary Remembers the fields a record.set() changed, for save().
     * @param {Object} data
     * @param {Object[]} data.fields {name, oldValue, value}
     * @param {Object} data.record
     * @protected
     */
    onTrackedRecordChange({fields, record}) {
        let me = this;

        // a dotted field (customFields.x) is sent as its whole top level property; a calculated one is no property
        const names = (fields || []).filter(({name}) => !me.model?.getField?.(name)?.calculate).map(({name}) => name.split('.')[0]);

        // patching an own change: the server's values, no edit
        if (!me.trackChanges || !names.length || me.patching) {
            return
        }

        // the native key: an untyped id field keeps a number
        const id = record[me.getKeyProperty()];

        me.changeCount++;
        me.changes.has(id) || me.changes.set(id, new Set());
        names.forEach(name => me.changes.get(id).add(name))
    }

    /**
     * @summary Forgets the changes: the records they were made on are replaced (load(), emptyScope()).
     * @protected
     */
    dropChanges() {
        this.changes.clear();
        this.dropCount++
    }

    /**
     * @summary Reloads after a server change, unless changes are unsaved or a save runs: then once the save is done
     * and nothing is left to save.
     * @returns {Promise<Object[]|null>|undefined} the reload; undefined when it waits for a save
     * @protected
     */
    pushReload() {
        let me = this;

        if (me.changes.size || me.saving) {
            me.pushPending = true;
            return
        }

        me.pushPending = false;
        // failures fire loadError; keep what was scrolled into view
        const promise = me.load({keepCount: true, push: true});

        promise.catch(() => {});
        return promise
    }

    /**
     * @summary Follows a push of the entity with only the changed records (see the class docs): Entity/changes since
     * the loaded state, Entity/get of the updated records on the page; Entity/query of the ids when the list may
     * change, then Entity/get of the ids not loaded; the page is replaced as a refresh load. Falls back to pushReload() when the changes can't be followed.
     * A push while it runs is followed once it is done.
     * @returns {Promise<Object[]|null>|undefined} the records; null when a load replaced the update
     * @protected
     */
    pushUpdate() {
        let me = this;

        if (me.updating) {
            me.updatePending = true;
            return me.updating
        }

        // shortcut: toRecords rows and unsaved edits reload the page (pushReload() waits for the save); so does a failed
        // load (its page is not the one the store shows) and a page that is not the one loaded
        if (!me.loadedState || me.toRecords || me.changes.size || me.saving || me.loadFailed || !me.showsCurrentQuery() ||
            (!me.scrollLoad && me.pageSize && me.loadedPosition !== (me.currentPage - 1) * me.pageSize)) {
            return me.pushReload()
        }

        // done, in the same microtask (a push right after pushLoad must start a new pass); a push that came meanwhile is
        // followed from the state this one left
        const settle = () => {
            me.updating === run && (me.updating = null);

            if (me.updatePending && !me.isDestroyed) {
                me.updatePending = false;
                return me.pushUpdate()
            }
        };

        const run = me.updating = me.followChanges().then(items => settle() || items, e => settle() || Promise.reject(e));

        run.catch(() => {});
        return run
    }

    /**
     * @summary pushUpdate() itself.
     * @returns {Promise<Object[]|null>}
     * @protected
     */
    async followChanges() {
        let me          = this,
            generation  = me.loadGeneration = (me.loadGeneration || 0) + 1,
            // owner of isLoading, as in load(): no loadMore() appends to the page while it changes
            token       = me.loadToken = {},
            changeCount = me.changeCount,
            fetched     = new Map(),
            data        = new Map(),
            // the states the answers were read at: all must be the changes' newState
            states      = new Set(),
            // the reload stale() started for an edit made meanwhile
            abandoned   = null;

        // a load replaced the update, or a record was edited meanwhile: then the page reloads after its save, as load() does
        const stale = () => {
            if (me.isDestroyed || generation !== me.loadGeneration) {
                return true
            }

            if (changeCount !== me.changeCount) {
                me.isLoading = false;
                abandoned    = me.pushReload();
                return true
            }

            return false
        };

        // Entity/get of ids, relations resolved; false when the server left some out (deleted, no longer readable)
        const fetch = async ids => {
            if (!ids.length) {
                return true
            }

            const {list, state} = await client.call(me.entity + '/get', {ids, properties: me.properties});

            states.add(state);
            (await me.resolveRelations(list)).forEach((value, id) => data.set(id, value));
            list.forEach(entity => fetched.set(String(entity.id), entity));
            return list.length === ids.length
        };

        // the whole page instead: the answers do not fit together
        const reload = () => {
            me.isLoading = false;
            return me.pushReload()
        };

        me.cancelPostponedReload();
        me.updatePending = false;
        me.isLoading     = true;

        try {
            const changes   = await client.changes(me.entity, me.loadedState),
                  created   = changes.created || [],
                  destroyed = changes.destroyed || [],
                  updated   = new Set((changes.updated || []).map(String));

            if (stale()) {
                return abandoned
            }

            const keys  = (me.allItems || me).items.map(item => String(me.getKey(item)));
            let   query = created.length > 0 || destroyed.length > 0 || [...updated].some(id => !me.findRecord(id)),
                  ids   = keys,
                  total = me.totalCount;

            if (!query) {
                const complete = await fetch([...updated]);

                if (stale()) {
                    return abandoned
                }

                // the fields that differ from the records: of the filter or the sort, the list may change
                const fields = [...fetched].flatMap(([id, entity]) => {
                    const record = me.findRecord(id),
                          raw    = RecordFactory.isRecord(record) ? record.toJSON() : record;

                    return Object.keys(entity).filter(key => JSON.stringify(entity[key]) !== JSON.stringify(raw[key]))
                });

                // no field differs: the order and the membership stay (no changes at all, too)
                query = !complete || (fields.length > 0 && me.affectsQuery(fields))
            }

            // as load(), also without changes: a refresh, the grid remembers its rows' keys; a listener may change the query
            // (a date filter) or start a load
            me.fire('beforeLoad', {});

            if (stale()) {
                return abandoned
            }

            if (me.queryKey() !== me.loadedQueryKey) {
                return reload()
            }

            if (query) {
                const position = me.loadedPosition || 0,
                      answer   = await client.query(me.entity, {
                          filter   : me.getJmapFilter(),
                          sort     : me.getJmapSort(),
                          position,
                          limit    : (me.scrollLoad ? Math.max(me.pageSize, me.loadedCount()) : me.pageSize) || undefined,
                          queryArgs: me.queryArgs
                      });

                if (stale()) {
                    return abandoned
                }

                ids   = answer.ids.map(String);
                total = answer.total;
                states.add(answer.queryState);

                // the page shrank away: load() goes to the last page
                if (!ids.length && position > 0 && total > 0) {
                    return reload()
                }

                await fetch(ids.filter(id => !fetched.has(id) && (!keys.includes(id) || updated.has(id))));

                if (stale()) {
                    return abandoned
                }
            }

            // read at a newer state than the changes: the order or the records may be of another state than the one stored
            if ([...states].some(state => state !== changes.newState)) {
                return reload()
            }

            // Entity/get may leave out ids of the query, as in load(); an updated one is gone (deleted, no longer readable).
            // shortcut: shown records go back in as their data (toJSON()), fine while no JmapStore model field has a
            // non-idempotent convert; keep the raw answers per id if one gets one
            const records = ids.map(id => fetched.get(id) ?? (updated.has(id) ? null : me.findRecord(id))).filter(Boolean)
                .map(record => RecordFactory.isRecord(record) ? record.toJSON() : record),
                  keep    = new Set(records.map(record => String(record[me.getKeyProperty()])));

            data.forEach((value, id) => me.relationData.set(id, value));
            [...me.relationData.keys()].forEach(id => keep.has(id) || me.relationData.delete(id));
            me.totalCount   = total;
            me.entityCount  = ids.length;
            me.loadedState  = changes.newState;
            me.passedStates = new Set();
            // neo skips data equal to the last it got, though records were patched since (onClientChange()): empty the
            // store first, as part of the update (see load())
            me.clear();
            me.isLoading    = false;
            // a refresh: the grid keeps its position and selection
            setDataAndFireLoad(me, records, {}, true);
            return me.items
        } catch (e) {
            if (stale()) {
                return abandoned
            }

            // the changes could not be read or followed: the whole page, as before
            e?.type === 'cannotCalculateChanges' || console.warn('JmapStore push update', e);
            return reload()
        } finally {
            me.loadToken === token && (me.isLoading = false)
        }
    }

    /**
     * @summary Whether record.set() changed records that save() hasn't written yet.
     * @returns {Boolean}
     */
    hasChanges() {
        return this.changes.size > 0
    }

    /**
     * @summary Writes the changed fields of the changed records with Entity/set update (ExtJS go.data.Store.save()).
     * A failed save keeps the changes for the next one; a save waits for the running one, so the last edit wins.
     * @returns {Promise<Object|null>} the set response, null without changes
     */
    save() {
        const run = (this.saving || Promise.resolve()).catch(() => {}).then(() => this.saveChanges());

        this.saving = run;
        run.finally(() => {
            if (this.saving === run) {
                this.saving = null;
                // a server change skipped while saving
                this.pushPending && !this.isDestroyed && this.isLoaded && this.pushReload()
            }
        }).catch(() => {});

        return run
    }

    /**
     * @summary Sends the changes save() collected (one Entity/set at a time).
     * @returns {Promise<Object|null>}
     * @protected
     */
    async saveChanges() {
        let me      = this,
            dropped = me.dropCount,
            pending = new Map(me.changes),
            update  = {},
            shown   = {};

        pending.forEach((fields, id) => {
            // also a record a local filter hides
            const record = me.allItems?.get(id) || me.get(id),
                  loaded = me.relationData.get(String(id));

            if (record) {
                update[id] = Object.fromEntries([...fields].map(name => [name, relations.toIds(me.entity, name, record.get(name), loaded)]));
                loaded && (shown[id] = {loaded, values: structuredClone(Object.fromEntries([...fields].map(name => [name, record.get(name)])))})
            }
        });

        // the saved values are the server's now: the next save compares with them
        // a store destroyed meanwhile (its grid closed) keeps nothing: the request's result still stands
        const saved = ids => me.isDestroyed || ids.forEach(id => {
            const loaded = me.relationData.get(String(id));

            // not when a load replaced the data meanwhile
            if (loaded && loaded === shown[id]?.loaded) {
                Object.assign(loaded.raw, structuredClone(update[id]));
                Object.assign(loaded.resolved, shown[id].values)
            }
        });

        me.changes.clear();

        if (!Object.keys(update).length) {
            return null
        }

        try {
            // this store is the origin: its own change patches it (onClientChange()) instead of a reload
            me.lastSent      = update;
            me.lastSentDrops = me.dropCount;
            const response = await client.set(me.entity, {update}, me);

            saved(Object.keys(update));
            return response
        } catch (e) {
            saved(Object.keys(e.response?.updated || {}));
            // changed again meanwhile: keep both; not when a load or a lost scope dropped the edited records, nor the
            // records the server updated (a partly failed set)
            dropped === me.dropCount && !me.isDestroyed && pending.forEach((fields, id) => e.response?.updated && Object.hasOwn(e.response.updated, id) ||
                me.changes.set(id, new Set([...fields, ...(me.changes.get(id) || [])])));
            throw e
        }
    }

    /**
     * Filters of named sources (setFilter(source, filter)), ANDed with jmapFilter and each other
     * @member {Object} sourceFilters={}
     */
    sourceFilters = {}

    /**
     * @summary Sets a filter and reloads from page 1.
     *
     * - `setFilter(filter)`: merges the conditions into jmapFilter (a key set to undefined or '' is removed).
     * - `setFilter(source, filter)`: replaces the filter of one source (classic FilterTrait setFilter(cmpId, filter)),
     *   ANDed with jmapFilter and the other sources, so a search box, a west filter and a custom filter that use
     *   the same key do not overwrite each other. null, undefined or an empty filter removes the source.
     *
     *     store.setFilter('search', {text: 'foo'});
     *     store.setFilter('west', {categoryId: 3});   // AND
     *     store.setFilter('search', null);             // drops the search
     *
     * @param {String|Object} source name of the source, or the filter (merged into jmapFilter)
     * @param {Object|null} [filter] the source's filter: conditions, or an operator group
     * @returns {Promise}
     */
    setFilter(source, filter) {
        let me = this;

        if (typeof source === 'string') {
            const clean = JmapStore.cleanFilter(filter);

            me.sourceFilters = {...me.sourceFilters};

            Object.keys(clean).length ? me.sourceFilters[source] = clean : delete me.sourceFilters[source]
        } else {
            me.jmapFilter = JmapStore.cleanFilter({...me.jmapFilter, ...source})
        }

        me._currentPage = 1; // silent, load() follows
        return me.load()
    }

    /**
     * @summary A filter without its empty conditions
     * @param {Object|null} [filter]
     * @returns {Object} the filter without the keys set to undefined or ''
     */
    static cleanFilter(filter) {
        return Object.fromEntries(Object.entries(filter || {}).filter(([, value]) => value !== undefined && value !== ''))
    }

    /**
     * @summary The filter for Entity/query. Conditions that are operator groups themselves
     * (e.g. {savedFilter: {operator: 'AND', conditions: [...]}}) are ANDed with the rest.
     *
     * GO's `text` filter joins the search words as w0, w1, … per condition, so two
     * `text` conditions in one query fail ("Not unique table/alias 'w0'"), e.g. the
     * search box plus a saved filter with a query. Every `text` that is ANDed anyway
     * is merged into one: GO matches all words of a text, so the result is the same.
     *
     * The filters of named sources (setFilter(source, filter)) are ANDed as groups of their own.
     * @returns {Object}
     */
    getJmapFilter() {
        let flat   = {},
            groups = [],
            texts  = [];

        const isGroup = value => value && typeof value === 'object' && !Array.isArray(value) && value.operator;

        [this.jmapFilter, ...Object.values(this.sourceFilters)].forEach((filter, i) => {
            if (isGroup(filter)) {
                groups.push(filter);
                return
            }

            const own = i ? {} : flat;

            Object.entries(filter).forEach(([key, value]) => isGroup(value) ? groups.push(value) : own[key] = value);
            i && Object.keys(own).length && groups.push({operator: 'AND', conditions: [own]})
        });

        groups = groups.map(group => JmapStore.extractAndTexts(group, texts)).filter(group => !JmapStore.isEmptyCondition(group));

        if (texts.length) {
            flat.text = [flat.text, ...texts].filter(text => text !== undefined && text !== null && text !== '').join(' ')
        }

        return groups.length ? {operator: 'AND', conditions: [flat, ...groups]} : flat
    }

    /**
     * Moves the `text` of conditions that are ANDed with the query (not below an
     * OR / NOT group) to `texts`
     * @param {Object} filter condition or operator group
     * @param {String[]} texts collects the removed texts
     * @returns {Object} the filter without them
     */
    static extractAndTexts(filter, texts) {
        if (!filter || typeof filter !== 'object') {
            return filter
        }

        if (filter.operator) {
            if (filter.operator !== 'AND' || !Array.isArray(filter.conditions)) {
                return filter
            }

            return {
                ...filter,
                conditions: filter.conditions
                    .map(condition => JmapStore.extractAndTexts(condition, texts))
                    .filter(condition => !JmapStore.isEmptyCondition(condition))
            }
        }

        if (!('text' in filter)) {
            return filter
        }

        const {text, ...rest} = filter;

        text !== undefined && text !== null && text !== '' && texts.push(String(text));

        return rest
    }

    /**
     * @param {Object} condition
     * @returns {Boolean} an empty condition or AND group (matches everything)
     */
    static isEmptyCondition(condition) {
        if (!condition || typeof condition !== 'object') {
            return false
        }

        return condition.operator
            ? condition.operator === 'AND' && Array.isArray(condition.conditions) && condition.conditions.length === 0
            : Object.keys(condition).length === 0
    }

    /**
     * @summary Sort of the last grid header click mapped through serverSortProperties, else jmapSort; paged stores get sortTieBreaker appended.
     * @returns {Object[]}
     */
    getJmapSort() {
        const sorters = (this.sorters || []).filter(s => typeof s.property === 'string'),
              map     = this.serverSortProperties || {};

        const sort = sorters.length
                ? sorters.flatMap(s => [].concat(map[s.property] || s.property).map(property => ({property, isAscending: s.direction !== 'DESC'})))
                : this.jmapSort,
              tie  = this.sortTieBreaker;

        // an empty sort keeps the server's defaultSort, which a lone id would replace
        if (!this.pageSize || !tie || !sort?.length || sort.some(s => s.property === tie)) {
            return sort
        }

        return [...sort, {property: tie, isAscending: sort[sort.length - 1].isAscending !== false}]
    }

    /**
     * @summary No `scopeKeys`, or one of them holds a value the server applies.
     * @returns {Boolean}
     */
    hasScope() {
        // a source that is an AND group (also nested) scopes by its conditions
        const ands    = filter => filter?.operator === 'AND' ? (filter.conditions || []).flatMap(ands) : [filter || {}],
              filters = [this.jmapFilter || {}, ...Object.values(this.sourceFilters).flatMap(ands)];

        // as PHP's empty() of the server filters: 0, '0' and [] are no scope either
        return !this.scopeKeys?.length || this.scopeKeys.some(key => filters.some(filter => {
            const value = filter[key];

            return !(Array.isArray(value) ? value.length === 0 : [undefined, null, '', 0, '0', false].includes(value))
        }))
    }

    /**
     * @summary Empties the store and drops a running load's answer; no push reloads until the
     * next load.
     * @protected
     */
    emptyScope() {
        let me = this;

        me.loadGeneration = (me.loadGeneration || 0) + 1;
        me.loadToken  = {};
        me.isLoading  = false;
        me.totalCount = 0;
        me.entityCount = 0;
        // a push queued or postponed for the scope before must not load it again
        me.updatePending = false;
        me.cancelPostponedReload();
        me.dropChanges();
        setDataAndFireLoad(me, []);
        // after the data: neo's afterSetData() sets isLoaded
        me.isLoaded   = false
    }

    /**
     * @summary Puts the related entities of `relations` on loaded records (GO.Relations.get()).
     * @param {Object[]} list JMAP data
     * @returns {Promise<Map<String, Object>>} trackChanges: the data for relationData
     * @protected
     */
    async resolveRelations(list) {
        const data = new Map();

        if (this.relations?.length && list.length) {
            const raw = this.trackChanges && structuredClone(list);

            await relations.get(this.entity, list, this.relations);
            raw && list.forEach((item, i) => data.set(String(item.id), {raw: raw[i], resolved: structuredClone(item)}))
        }

        return data
    }

    /**
     * @summary Identifies the query (filter, sort, queryArgs) the loaded records belong to.
     * @returns {String|null}
     * @protected
     */
    queryKey() {
        // a filter that can't be built: null, so loadMore() reloads and load() reports the error (loadError)
        try {
            // object keys sorted: the same filter built in another order is the same query; arrays keep their order (sort precedence).
            // queryArgs spread like Client.queryGet() sends them
            return JSON.stringify([this.getJmapFilter(), this.getJmapSort(), {...this.queryArgs}], (key, value) =>
                value && typeof value === 'object' && !Array.isArray(value)
                    ? Object.fromEntries(Object.keys(value).sort().map(k => [k, value[k]]))
                    : value)
        } catch (e) {
            return null
        }
    }

    /**
     * @summary Whether the store holds the records of its current query (filter, sort, queryArgs):
     * loaded, not loading, and not left over from another query after a failed or emptied load.
     * A direct clear() is not tracked: neo's own setData() runs it on every load.
     * @returns {Boolean}
     */
    showsCurrentQuery() {
        // isLoaded: emptyScope() keeps loadedQueryKey but drops the records
        return !this.isLoading && this.isLoaded && this.queryKey() !== null && this.queryKey() === this.loadedQueryKey
    }

    /**
     * @summary The loaded entities: the rows (records a local filter hides too), with toRecords those they came from.
     * @returns {Number}
     * @protected
     */
    loadedCount() {
        return this.toRecords ? this.entityCount : (this.allItems || this).count
    }

    /**
     * @summary Whether loadMore() has records to fetch (records a local filter hides count as loaded).
     * @returns {Boolean}
     */
    hasMore() {
        // also after a failed load of another query: loadMore() reloads, the old total doesn't count
        return this.scrollLoad && this.isLoaded && (this.loadedCount() < (this.totalCount || 0) || this.queryKey() !== this.loadedQueryKey)
    }

    /**
     * @summary scrollLoad: appends the next pageSize records (nothing without a scope)
     * @returns {Promise<Object[]|null>} the added records
     */
    loadMore() {
        const me      = this,
              running = me.isLoading,
              promise = me.fetchMore();

        // the request this call started (isLoading is set before fetchMore()'s first await): load() awaits it
        !running && me.isLoading && (me.moreRequest = {token: me.loadToken, promise});
        return promise
    }

    /**
     * @summary The running loadMore() request, if it still owns isLoading
     * @returns {Promise<Object[]|null>|null}
     * @protected
     */
    runningMore() {
        return this.isLoading && this.moreRequest?.token === this.loadToken ? this.moreRequest.promise : null
    }

    /**
     * @summary loadMore() without remembering its request
     * @returns {Promise<Object[]|null>}
     * @protected
     */
    async fetchMore() {
        let me = this;

        if (!me.hasMore() || me.isLoading || !me.hasScope()) {
            return null
        }

        // a failed load (e.g. an aborted header sort) left the records of another query: position = count would skip rows.
        // As a push load: unsaved edits of those records wait for their save
        if (me.queryKey() !== me.loadedQueryKey) {
            return me.load({push: true})
        }

        let generation = me.loadGeneration,
            position   = me.loadedCount(),
            token      = me.loadToken = {};

        me.isLoading = true;

        try {
            const {list, total, ids, state} = await client.queryGet(me.entity, {
                filter    : me.getJmapFilter(),
                sort      : me.getJmapSort(),
                position,
                limit     : me.pageSize,
                properties: me.properties,
                queryArgs : me.queryArgs
            });

            const data = await me.resolveRelations(list);

            // a load() (filter, sort, push) replaced the records meanwhile; it owns isLoading
            if (me.isDestroyed || generation !== me.loadGeneration) {
                return null
            }

            const records = me.toRecords ? me.toRecords(list) : list;

            // the query may overlap after a change on the server: the loaded records stay
            const added = records.filter(record => !(me.allItems || me).get(record[me.getKeyProperty()]));

            added.forEach(record => data.has(String(record.id)) && me.relationData.set(String(record.id), data.get(String(record.id))));
            me.totalCount  = total;
            // pages of two states: no own change check until the next load
            state !== me.loadedState && (me.loadedState = null, me.passedStates = new Set());
            // the query's ids: Entity/get may leave out some of them
            me.entityCount = position + (ids || list).length;
            // before add(): the grid asks for more (scrollEdge) while it renders the new rows
            me.isLoading   = false;
            // a continuation keeps the grid's scroll
            me.asContinuation(() => me.add(added));
            me.fire('loadMore', {records});
            // a loadMore listener may have started the next page already: chain onto it
            return me.toRecords && !added.length && (ids || list).length && me.hasMore() ? me.runningMore() || me.loadMore() : records
        } catch (e) {
            if (generation === me.loadGeneration && !me.isDestroyed) {
                me.loadToken === token && (me.isLoading = false);
                me.fire('loadError', {error: e})
            }
            throw e
        }
    }

    /**
     * @summary Loads the current page; without a scope (scopeKeys) empties the store instead.
     * @param {Object} opts
     * @param {Boolean} [opts.keepCount] scrollLoad: reload as many records as are loaded now
     * @param {Boolean} [opts.push] a push reload: dropped when a tracked record changed meanwhile
     * @returns {Promise<Object[]|null>}
     */
    async load(opts={}) {
        // a grid applies its saved sort first (GridPanel sets loadHold): the latest load asked meanwhile runs, once
        // (an empty scope empties at once, see below; it supersedes the held ones too)
        const asked = this.heldLoads = (this.heldLoads || 0) + 1;

        while (this.loadHold && this.hasScope()) {
            const hold = this.loadHold;

            await hold;
            // another grid of the store may have set its own hold meanwhile
            this.loadHold === hold && (this.loadHold = null);

            if (asked !== this.heldLoads || this.isDestroyed) {
                return null
            }
        }

        if (!this.hasScope()) {
            this.emptyScope();
            return []
        }

        // a push load must not replace unsaved or saving edits: pushReload() runs it again after the save
        if (opts.push && (this.changes.size || this.saving)) {
            this.pushReload();
            return null
        }

        let me         = this,
            changes    = me.changeCount,
            scrollLoad = me.scrollLoad,
            pageSize   = scrollLoad && opts.keepCount && me.pageSize ? Math.max(me.pageSize, me.loadedCount()) : me.pageSize,
            position   = pageSize && !scrollLoad ? (me.currentPage - 1) * pageSize : 0,
            generation = me.loadGeneration = (me.loadGeneration || 0) + 1,
            // owner of isLoading: a loadMore() started by the load event takes it over
            token      = me.loadToken = {},
            replacing  = false,
            // toRecords: the first page had entities but no rows, loadMore() continues after the try
            continuation = false,
            // a push that came while the first load ran: its reload
            replay;

        // this load queries after any push so far, unless a save needs the reload after it
        !me.changes.size && !me.saving && (me.pushPending = false);
        me.cancelPostponedReload();
        me.isLoading = true;
        me.fire('beforeLoad', {});

        try {
            // after beforeLoad, whose listeners may change filter or sort: the key of this very request.
            // Inside try: if building it throws, finally still clears isLoading
            const queryKey = me.queryKey();

            const {list, total, ids, state} = await client.queryGet(me.entity, {
                filter    : me.getJmapFilter(),
                sort      : me.getJmapSort(),
                position,
                limit     : pageSize || undefined,
                properties: me.properties,
                queryArgs : me.queryArgs
            });

            const data = await me.resolveRelations(list);

            // destroyed, or a newer load (paging, search, push) was started meanwhile
            if (me.isDestroyed || generation !== me.loadGeneration) {
                return null
            }

            // a push reload must not throw away an edit made while it ran: it runs again after the save
            if (opts.push && me.changeCount !== changes) {
                me.pushReload();
                return null
            }

            // the page shrank away (e.g. its last note was deleted): go to the last page. By the query's ids:
            // Entity/get may leave out all of them, and a page that stays the same would load forever
            if (!(ids || list).length && position > 0 && total > 0 && Math.ceil(total / pageSize) !== me.currentPage) {
                me._currentPage = Math.ceil(total / pageSize);
                return me.load(opts)
            }

            const records = me.toRecords ? me.toRecords(list) : list;

            // before the load event: scrollLoad may ask for more right away
            me.totalCount  = total;
            me.entityCount = (ids || list).length;
            me.isLoading   = false;
            me.isLoaded    = true;
            me.loadFailed  = false;
            replacing      = true;
            // the server's records replace the edited ones (not on neo's load event: sorting and adding fire it too).
            // neo ignores data equal to the last data it got, edited records or not: empty the store first, as
            // part of the load: isLoading holds back neo's load event of the removal, not its mutate event
            if (me.trackChanges) {
                me.isLoading = true;

                try {
                    me.clear()
                } finally {
                    me.isLoading = false
                }
            }

            // a refresh of the query on screen keeps the grid's position; a push that won over a filter change does not
            const refresh = !!opts.keepCount && queryKey !== null && queryKey === me.loadedQueryKey && position === me.loadedPosition;

            me.dropChanges();
            me.relationData   = data;
            me.loadedState    = state ?? null;
            me.passedStates   = new Set();
            me.loadedQueryKey = queryKey;
            me.loadedPosition = position;
            // fires the load event, also for an empty list or records equal to the old ones
            setDataAndFireLoad(me, records, {}, refresh);
            // a push that came while the first load ran
            replay = me.pushPending && !me.isDestroyed && me.pushReload();
            // entities without rows: the grid asks for more only on new rows. The replay may bring rows this
            // response's total did not count yet
            continuation = !!(me.toRecords && !records.length && (replay || me.entityCount && me.hasMore()));

            if (!continuation) {
                return me.items
            }
        } catch (e) {
            // the old records may be gone already: they belong to no query
            replacing && (me.loadedQueryKey = null);

            // the server refused the sort (a removed custom field column, ExtJS StoreTrait): the same load again
            // unsorted (its options: a push one keeps unsaved edits), the grid saves the cleared sort. shortcut: dbException too, as GO's
            // EntityController knows only MySQL's "order clause" (MariaDB 11 says "ORDER BY"); a sorted load that
            // fails for another reason loses its sort and shows the error of the unsorted one. Drop it once upstream matches both
            if (['unsupportedSort', 'dbException'].includes(e?.type) && me.sorters?.length && generation === me.loadGeneration && !me.isDestroyed) {
                console.warn('GO.data.JmapStore: clearing the sort the server refused', me.entity, me.getJmapSort());
                // remoteSort off: neo's sorters setter would start a load without the options
                me.remoteSort = false;

                try {
                    me.sorters = []
                } finally {
                    me.remoteSort = true
                }

                me.fire('unsupportedSort', {error: e});
                return me.load(opts)
            }

            if (generation === me.loadGeneration && !me.isDestroyed) {
                me.loadFailed = true;
                me.fire('loadError', {error: e});

                // a push came while the first load ran: try once more, pushes are ignored until a load succeeds
                if (me.pushPending && !me.isLoaded) {
                    me.pushPending = false;
                    me.load(opts).catch(() => {})
                }
            }
            throw e
        } finally {
            if (me.loadToken === token) {
                me.isLoading = false;
                // also after a load that ended without load or loadError (a push dropped for an edit made meanwhile)
                me.isDestroyed || me.fire('loadEnd', {})
            }
        }

        // awaited: its error reaches the caller; null when a newer load replaced it. The push replay continues
        // itself; a load listener (the grid's scroll edge) may have started the continuation already
        const more = replay || me.runningMore() || me.loadMore();

        return (await more) && me.items
    }
}

export default Neo.setupClass(JmapStore);
