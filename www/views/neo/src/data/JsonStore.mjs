import Store  from '../../node_modules/neo.mjs/src/data/Store.mjs';
import client from '../jmap/Client.mjs';
import {t}    from '../Translate.mjs';
import {setDataAndFireLoad} from './setData.mjs';

/**
 * @summary neo.mjs Store over a legacy controller action (ExtJS GO.data.JsonStore): the rows are in
 * `results`, their count in `total`.
 *
 * - `url` is the route, e.g. "files/folder/list"; `baseParams` go with every request (setFilter()
 *   merges them and loads from the start).
 * - Grid header sorting goes to the server as `sort` and `dir` (`sortMap` maps a field to the
 *   controller's sort name, `defaultSort` applies when no header was clicked).
 * - load() fetches the first `pageSize` rows, loadMore() appends the next ones (the grid calls it
 *   when scrolled to the end; ExtJS used a paging toolbar). With `pageSize` 0 everything loads at once.
 * - Everything of the answer except the rows is in `meta` (permission_level, feedback, …) and the
 *   `meta` event passes it before `load` fires.
 * - deleteRecords() sends `delete_keys` with a reload, like GO.grid.GridPanel deleteSelected(): the
 *   legacy store actions delete before they list.
 *
 *     Neo.create(JsonStore, {url: 'zpushadmin/device/store', model: {fields: [{name: 'id'}, {name: 'name'}]}})
 *
 * Subclasses change toRecord() (decode a row), canLoad() (load nothing until a scope is set) and
 * getParams(); a config may pass `toRecord` as well (neo assigns every config key).
 */
class JsonStore extends Store {
    static config = {
        className  : 'GO.data.JsonStore',
        keyProperty: 'id',
        /**
         * Grid header sorting goes to the server (see load())
         * @member {Boolean} remoteSort=true
         */
        remoteSort: true,
        /**
         * The grid calls loadMore() when scrolled to the end
         * @member {Boolean} scrollLoad=true
         */
        scrollLoad: true,
        /**
         * Rows per request, 0 for all
         * @member {Number} pageSize=50
         */
        pageSize: 50,
        /**
         * Legacy controller route, e.g. "files/folder/list"
         * @member {String|null} url=null
         */
        url: null,
        /**
         * Parameters of every request
         * @member {Object} baseParams={}
         */
        baseParams: {},
        /**
         * Response property with the rows
         * @member {String} root='results'
         */
        root: 'results',
        /**
         * Response property with the number of rows
         * @member {String} totalProperty='total'
         */
        totalProperty: 'total',
        /**
         * Grid field → controller sort, e.g. {internal_udate: 'arrival'}
         * @member {Object|null} sortMap=null
         */
        sortMap: null,
        /**
         * Sort when no header was clicked, e.g. {property: 'name', direction: 'ASC'}
         * @member {Object|null} defaultSort=null
         */
        defaultSort: null
    }

    /**
     * The last response without its rows
     * @member {Object} meta={}
     */
    meta = {}

    /**
     * @summary Whether a request makes sense now. false: load() empties the store and loadMore() fetches nothing.
     * @returns {Boolean}
     */
    canLoad() {
        return !!this.url
    }

    /**
     * @summary Merges parameters (undefined, null or '' removes one) and loads from the start
     * @param {Object} params
     * @returns {Promise<Object[]|null>}
     */
    setFilter(params) {
        let me = this;

        me.baseParams = {...me.baseParams, ...params};

        Object.keys(me.baseParams).forEach(key => {
            if (me.baseParams[key] === undefined || me.baseParams[key] === null || me.baseParams[key] === '') {
                delete me.baseParams[key]
            }
        });

        return me.load()
    }

    /**
     * @summary The controller sort of the grid sort.
     * @returns {Object} sort and dir of the last header click, else of defaultSort; {} without either
     */
    getSortParams() {
        // remoteSort false: the grid sorts on the client, a header field may be no server column
        const sorter = (this.remoteSort && (this.sorters || []).find(s => typeof s.property === 'string')) || this.defaultSort;

        return sorter
            ? {sort: this.sortMap?.[sorter.property] || sorter.property, dir: sorter.direction === 'DESC' ? 'DESC' : 'ASC'}
            : {}
    }

    /**
     * @summary The request parameters: baseParams, sort, paging and those of this request.
     * @param {Number} start
     * @param {Number} limit
     * @param {Object} [extra] parameters of this request only
     * @returns {Object} the request parameters
     */
    getParams(start, limit, extra={}) {
        return {...this.baseParams, ...this.getSortParams(), start, limit, ...extra}
    }

    /**
     * @summary Calls the controller.
     * @param {Object} params
     * @returns {Promise<Object>} the response; success: false throws
     * @protected
     */
    request(params) {
        return client.legacy(this.url, params)
    }

    /**
     * @summary The record data of a row (as is by default).
     * @param {Object} row a row of the response
     * @param {Object} response
     * @returns {Object} the record data
     */
    toRecord(row, response) {
        return row
    }

    /**
     * @summary The records of an answer.
     * @param {Object} response
     * @param {Boolean} first the first page (load()), not loadMore()
     * @returns {Object[]}
     * @protected
     */
    readRecords(response, first) {
        return (response[this.root] || []).map(row => this.toRecord(row, response))
    }

    /**
     * @summary Whether loadMore() has rows to fetch
     * @returns {Boolean}
     */
    hasMore() {
        return this.isLoaded && this.pageSize > 0 && this.count < (this.totalCount || 0)
    }

    /**
     * @summary Loads the first page; with `keepCount` as many rows as are loaded now
     * @param {Object} [opts]
     * @param {Object} [opts.params] parameters of this request only, e.g. delete_keys
     * @param {Boolean} [opts.keepCount]
     * @param {Function} [opts.onResponse] gets the answer of this request, also when a newer load replaced it
     * @returns {Promise<Object[]|null>} the records, null when a newer load replaced this one (also when it failed)
     */
    async load(opts={}) {
        let me         = this,
            limit      = opts.keepCount && me.pageSize ? Math.max(me.pageSize, me.count) : me.pageSize,
            generation = me.loadGeneration = (me.loadGeneration || 0) + 1,
            token      = me.loadToken = {};

        if (!me.canLoad()) {
            me.totalCount = 0;
            me.isLoading  = false;
            // also when the data was [] already: the rows added since go, a beforeLoad gets its load
            setDataAndFireLoad(me, []);
            // after the data: setting it marks the store loaded
            me.isLoaded   = false;
            return []
        }

        me.isLoading = true;
        // the grid hides its empty state until this load answers
        me.fire('beforeLoad', {});

        try {
            const response = await me.request(me.getParams(0, limit, opts.params));

            opts.onResponse?.(response);

            if (me.isDestroyed || generation !== me.loadGeneration) {
                return null
            }

            const records = me.readRecords(response, true);

            me.totalCount = Number(response[me.totalProperty]) || records.length;
            me.isLoading  = false;
            me.isLoaded   = true;
            me.setMeta(response);
            setDataAndFireLoad(me, records); // fires load, also for no rows
            return me.items
        } catch (e) {
            // a newer load owns the store: its caller reports, not this one
            if (generation !== me.loadGeneration || me.isDestroyed) {
                return null
            }
            me.fire('loadError', {error: e});
            throw e
        } finally {
            if (me.loadToken === token) {
                me.isLoading = false
            }
        }
    }

    /**
     * @summary Appends the next page
     * @param {Object} [params] parameters of this request only
     * @returns {Promise<Object[]|null>}
     */
    async loadMore(params) {
        let me = this;

        if (!me.hasMore() || me.isLoading || !me.canLoad()) {
            return null
        }

        let generation = me.loadGeneration,
            token      = me.loadToken = {};

        me.isLoading = true;

        try {
            const response = await me.request(me.getParams(me.count, me.pageSize, params));

            if (me.isDestroyed || generation !== me.loadGeneration) {
                return null
            }

            const records = me.readRecords(response, false);

            me.totalCount = Number(response[me.totalProperty]) || 0;
            me.isLoading  = false;
            me.setMeta(response);
            // new rows move the pages: skip what is loaded already; a continuation keeps the grid's scroll
            me.asContinuation(() => me.add(records.filter(record => !me.get(record[me.keyProperty]))));
            me.fire('loadMore', {records});
            return records
        } catch (e) {
            if (generation !== me.loadGeneration || me.isDestroyed) {
                return null
            }
            me.loadToken === token && (me.isLoading = false);
            me.fire('loadError', {error: e});
            throw e
        }
    }

    /**
     * @summary Deletes rows through the controller and reloads the loaded rows
     * @param {Array} keys record keys, or objects for a composite key
     * @param {Object} [opts]
     * @param {String} [opts.deleteParam='delete_keys']
     * @param {Object} [opts.params] more parameters of this request
     * @returns {Promise<Object[]|null>} the reloaded records; a delete the controller refused
     *     (deleteSuccess: false) throws its deleteFeedback
     */
    async deleteRecords(keys, {deleteParam='delete_keys', params={}}={}) {
        let answer = null;

        const records = await this.load({
            keepCount : true,
            params    : {...params, [deleteParam]: JSON.stringify(keys)},
            onResponse: response => {answer = response}
        });

        // the controller lists the rows also when the delete failed; a newer load may have replaced them
        if (answer?.deleteSuccess === false) {
            throw new Error(answer.deleteFeedback || t('Delete failed'))
        }

        return records
    }

    /**
     * @summary Keeps the answer without its rows in `meta` and fires `meta`.
     * @param {Object} response
     * @protected
     */
    setMeta(response) {
        const {[this.root]: rows, ...meta} = response;

        this.meta = meta;
        this.fire('meta', {meta, response})
    }
}

export default Neo.setupClass(JsonStore);
