import List      from '../../node_modules/neo.mjs/src/list/Base.mjs';
import Store     from '../../node_modules/neo.mjs/src/data/Store.mjs';
import {enableDragDrop} from '../component/dragDrop.mjs';
import {escapeHtml} from '../Format.mjs';
import {fmt, t}  from '../Translate.mjs';
import MenuList  from '../menu/List.mjs';
import SelectionModel from './SelectionModel.mjs';
import {getState, setState} from '../State.mjs';
import client  from '../jmap/Client.mjs';

// record id prefix of the "Show more..." rows; shortcut: a root node with the id "__more__" (or
// "__more__" + another node's id) would clash with a paging row, prefix such ids if that ever happens
const MORE = '__more__';
/** names in the ghost of a drag of several nodes, then "and N more" */
const GHOST_NAMES = 5;
/** ms between a change while searching and the search running again */
const SEARCH_DELAY = 300;
/** expanded ids kept in the State of a `stateId` tree, the most recent ones */
const MAX_SAVED_EXPANDED = 200;
/** ms between a change and the State write of a `stateId` tree */
const SAVE_DELAY = 500;

/**
 * @summary Copies of provider nodes with string ids, all levels.
 * @param {Object[]} children
 * @returns {Object[]}
 */
const copyNodes = children => children.map(child => ({
    ...child,
    id: String(child.id),
    ...(Array.isArray(child.children) ? {children: copyNodes(child.children)} : {})
}));

/**
 * @summary GOUI Tree (goui/script/component/tree): nodes load on demand from a nodeProvider,
 * expand/collapse with the caret, an optional checkbox per node.
 *
 * Named after Ext.tree.TreePanel; nodes come from a nodeProvider, not from an Ext TreeLoader.
 *
 * nodeProvider(node, {position}) returns the children of `node` (null = the root nodes), sync
 * or as a Promise. A node: {id, text, icon?, iconCls?, muted?, check?, children?, expanded?, cls?, badge?}
 * - iconCls: classes on the icon, a tone colours it: 'go-success', 'go-warning', 'go-danger', 'go-info'
 *   (a status per node, e.g. a trash folder in red)
 * - muted: the label greyed and italic (an inactive item that can still be selected)
 * - children: [] = a leaf, an array = known children, undefined = ask the provider on expand
 * - check: true/false shows a checkbox (GOUI TreeRecord.check)
 * - expanded: load and show the children at once
 * - badge: a count or text at the end of the row (ExtJS "badge red-fill"), hidden at 0;
 *   setBadge(id, badge) changes it
 * - labelStyle: a style object for the label, e.g. the colours of a select option {color, backgroundColor}
 *
 * Paging (ExtJS FolderTreeLoader position / pageSize): a provider may return
 * {nodes, hasMore, consumed?} instead of the array. With hasMore the level ends in a "Show more..."
 * row that asks the provider for the next page with `position` = the rows its pages consumed so far:
 * `consumed` per page (default nodes.length), e.g. the query ids when the get returned fewer rows.
 * A saved move of a node of a paged level (also within it) lowers its position by one (re-reading shown rows is harmless,
 * skipping one is not) and drops a page that was loading meanwhile; paging ends on a page that
 * doesn't move the position on, without `consumed` also on a page without a new node.
 *
 * openPath(ids) expands down a path of node ids (root first), loading levels and pages on
 * the way, and selects the last node (e.g. a deep link to a folder).
 *
 * Row menu: `nodeMenu: true` (or node => Boolean) shows a ⋮ icon per row; the icon and a
 * right click fire `menu` {node, target}. The listener builds the items and calls
 * showMenu(items, target).
 *
 * Expanded nodes are remembered across reload() (GOUI TreeStore.expandedRecordCache);
 * reloadNode(id) loads one node's children again the same way. An expand(id) whose node a
 * reload() or an ancestor's reloadNode() replaced while its children loaded expands the new
 * node when they are done (not when the search changed meanwhile).
 *
 * updateNode(id, data) changes a loaded node in place (a rename, icon, cls, badge, `children`)
 * without a reload; getNodes() lists the loaded nodes.
 *
 *     {module: Tree, defaultIcon: 'folder', nodeProvider: async node => {
 *         const {list} = await client.queryGet('Folder', {filter: {parentId: node?.id ?? null}});
 *         return list.map(f => ({id: f.id, text: f.name}))
 *     }}
 *
 * Events: expand / collapse ({node}), checkChange ({node, checked}), menu ({node, target}),
 * select via the list (itemClick {record}; getNode(record.id) gives the node).
 *
 * Drag and drop (GOUI Tree draggable / dropOn / dropBetween): `dragNodes` lets nodes be
 * dragged, `dropOn` / `dropBetween` accept drops on a node or before / after it. A node
 * resting under the pointer for a second expands. The tree only fires `drop`; the
 * listener saves the move (and reloads, or calls moveNode() for the local tree):
 *
 *     {module: Tree, dragNodes: true, dropOn: true, dropBetween: true, listeners: {
 *         drop: ({dragNode, node, position}) => {} // node null: dropped below the nodes
 *     }}
 *
 * `dragNode` is the dragged node of this tree, or null for rows of another component of the
 * same `dragGroup` (then `dragSource` is the {rootId, itemId, recordId} of WS/DragDrop; not
 * `source`, which neo's fire() overwrites with the tree's id). A node can't be dropped into
 * itself or its own subtree. `dragNodes`, `dropOn` and `dropBetween` can be switched after
 * construction (e.g. by a module setting read later).
 *
 * Multi-selection (`multiSelect`, GO.tree.SelectionModel): Ctrl / Cmd + click toggles a node,
 * Shift + click adds one; `selectionChange` {nodes} fires on every change, getSelectedNodes()
 * gives them. Dragging a selected node drags all selected nodes: the ghost shows up to five
 * names and "and N more", the selection is locked while dragging, and `drop` gets them all
 * as `dragNodes` (the topmost ones: a node whose ancestor is selected too goes with it). The
 * drop is refused when the target lies in the subtree of any of them. `dragNodes` is always
 * set ([dragNode] for a single drag).
 *
 * Search with hits in place (amd/pms component tree search): search(query) asks the
 * `searchProvider` (query) => node[] | {nodes} (sync or a Promise) for a FLAT list of the hits
 * and their ancestors, each node with `parentId` and `hit: true` on the hits. The tree nests
 * them: a node goes under its listed parent, which comes expanded with only the listed
 * children; a node without a listed child keeps its own `children` (a hit stays lazy and
 * expands through the nodeProvider); a node whose parent isn't listed (a parent the user may
 * not read) shows at the top level. Hits are bold (class "go-tree-hit"). An older answer is
 * dropped. While a search is shown, reload() runs it again, and reloadNode() / moveNode()
 * (live changes) run it again after 300 ms (scheduleSearch()) instead of patching the
 * search rows; the promise of reloadNode() settles with that run, so a caller sees a failed
 * search. resetSearch() (or search('')) loads the normal tree with the expanded nodes
 * of before the search and reveals the node selected during the search.
 *
 *     {module: Tree, searchProvider: async query => {
 *         const {list} = await client.queryGet('Folder', {filter: {treeSearch: query}});
 *         return list.map(f => ({id: f.id, parentId: f.parentId, text: f.name, hit: f.isHit}))
 *     }}
 *
 * Saved shape (`stateId`, classic tree state): the expanded node ids (the latest 200) and the
 * selected node id go to State (localStorage, written 500 ms after a change). After every load
 * of the normal tree (reload(), not a search) the saved ids are expanded level by level, then
 * the saved node is revealed (revealNode()) and selected, unless the user selected one
 * meanwhile. That selection fires `selectionChange` with `ignoreDetail: true` (classic
 * ignoreDetail): the module filters by it but does not open its detail. Saved ids of nodes
 * not loaded now (another vessel, a collapsed parent) are kept.
 *
 * Checked nodes (`stateId`, classic TreeStateTrait): the ids of checked nodes are saved too,
 * also of nodes not loaded now, and a node with a checkbox is born with its saved check when
 * it loads (a lazy level opened an hour later too). The saved ids decide over the provider's
 * `check` once a check was saved; before that the provider's values stand. getCheckedIds()
 * gives them all (the consumer's filter), soloNode(id) checks only one node and its subtree.
 * A consumer with header nodes gives them their own id prefix and filters them out.
 *
 * `checkCascade` (classic tree checkboxes): a click on a checkbox checks or unchecks the node
 * and its loaded subtree, then every ancestor is checked exactly when all its children with a
 * checkbox are; a node loaded under a checked node is born checked. Saved ids of nodes not
 * loaded that lie under an unchecked node are dropped too, found through `parentProvider`.
 * The gesture fires ONE `checkChange` {node, checked} (the clicked node) at its end.
 * `checkCascade: 'down'` (classic invoices book tree) cascades down only: the subtree follows
 * the click, the ancestors keep their own check, and with saved checks a node loaded later takes
 * its saved check, not its parent's.
 *
 * reloadBranches(ids) reloads several branches at once, a branch inside another one only
 * once: after a move elsewhere (a live change) pass the old and the new parent, null for the
 * root nodes. neo keeps no entity cache, so no parent has to be fetched again.
 *
 * Live changes (`reloadOnChanges`, classic TreeStateTrait.applyEntityChanges): the tree watches
 * the listed entities on the push stream and reloads on their changes (one reload at a time, a
 * push during it reloads once more), then fires `entitiesChanged` {entities}. An own `set` of a
 * watched entity reloads as soon as it answers, without waiting for its push.
 *
 *     {module: Tree, reloadOnChanges: ['AmdEquipmentGroup'], listeners: {entitiesChanged: () => grid.store.load()}}
 *
 * revealNode(id) opens the path to a node that may not be loaded yet: `parentProvider(id)`
 * returns the parent id of a node (null at the top, undefined when unknown or not readable),
 * sync or a Promise, asked for each ancestor that isn't loaded.
 *
 *     {module: Tree, stateId: 'pms-tree', parentProvider: async id => {
 *         const [component] = await client.get('AmdPmsComponent', [id], ['parentId']);
 *         return component ? component.parentId : undefined
 *     }}
 * @class GO.tree.TreePanel
 * @extends Neo.list.Base
 */
class TreePanel extends List {
    static config = {
        className    : 'GO.tree.TreePanel',
        ntype        : 'go-tree',
        baseCls      : ['go-tree', 'neo-list'],
        useInternalId: false,
        /**
         * Material icon for nodes without `icon`
         * @member {String|null} defaultIcon=null
         */
        defaultIcon: null,
        /**
         * (node|null) => node[] | Promise<node[]>
         * @member {Function|null} nodeProvider=null
         */
        nodeProvider: null,
        /**
         * Load the root nodes when created
         * @member {Boolean} autoLoad=true
         */
        autoLoad: true,
        /**
         * Nodes can be dragged; can be switched later
         * @member {Boolean} dragNodes_=false
         */
        dragNodes_: false,
        /**
         * Drops on a node are allowed; can be switched later
         * @member {Boolean} dropOn_=false
         */
        dropOn_: false,
        /**
         * Drops before / after a node are allowed (sorting); can be switched later
         * @member {Boolean} dropBetween_=false
         */
        dropBetween_: false,
        /**
         * Drags are accepted from components of the same group only (default: this tree)
         * @member {String|null} dragGroup=null
         */
        dragGroup: null,
        /**
         * A ⋮ icon and a right click on rows fire `menu`: true, or (node) => Boolean
         * @member {Boolean|Function} nodeMenu=false
         */
        nodeMenu: false,
        /**
         * Ctrl / Cmd + click toggles and Shift + click adds nodes to the selection; a drag of a
         * selected node drags all of them
         * @member {Boolean} multiSelect=false
         */
        multiSelect: false,
        /**
         * (query) => node[] | {nodes} | Promise: the hits and their ancestors as a flat list,
         * each node with `parentId` and `hit` (see search())
         * @member {Function|null} searchProvider=null
         */
        searchProvider: null,
        /**
         * State key of the expanded and selected nodes (see the class docs), null: not saved
         * @member {String|null} stateId=null
         */
        stateId: null,
        /**
         * A checkbox click checks the loaded subtree and syncs the ancestors (see the class docs);
         * 'down': the subtree only, the ancestors keep their check
         * @member {Boolean|String} checkCascade=false
         */
        checkCascade: false,
        /**
         * (id) => parent id | null (top level) | undefined (unknown), sync or a Promise; lets
         * revealNode() find nodes that aren't loaded
         * @member {Function|null} parentProvider=null
         */
        parentProvider: null,
        /**
         * Entity names (e.g. ['AmdEquipmentGroup']) whose server pushes reload the tree and fire
         * `entitiesChanged`, see onEntityChanges(); null: no push reloads
         * @member {String[]|null} reloadOnChanges=null
         */
        reloadOnChanges: null,
        selectionModel: {module: SelectionModel},
        store: {
            module     : Store,
            keyProperty: 'id',
            model      : {fields: [
                {name: 'id',    type: 'String'},
                {name: 'text',  type: 'String'},
                {name: 'level', type: 'Integer'},
                // what the row shows besides the text: a change repaints the row
                {name: 'state', type: 'String'}
            ]}
        }
    }

    /** root nodes */
    roots = []
    /** id → node */
    nodes = new Map()
    /** id → parent node (null for roots) */
    parents = new Map()
    /** ids of expanded nodes, kept across reload() */
    expandedIds = new Set()
    /** ids whose children are loading */
    loadingIds = new Set()
    /** ids whose loading children were changed by moveNode(): load them again */
    staleIds = new Set()
    /** load counter: a reload drops older answers */
    generation = 0
    /** children array (or roots) the provider has more pages of → `position` of its next page */
    moreLists = new WeakMap()
    /** pages of a provider that reports no `consumed`: their position counts the nodes, so a page without a new node ends paging */
    countedPages = new WeakSet()
    /** paged children array (or roots) → saved moves of its nodes, to drop a page that loaded meanwhile */
    moveCounts = new WeakMap()
    /** node or children array → the running load of its children or next page */
    pending = new Map()
    /** the last reload() */
    loadPromise = null
    /** nodes of this tree are being dragged: the selection is locked */
    dragging = false
    /** the search shown (or loading), null for the normal tree */
    searchQuery = null
    /** the search whose rows are shown */
    shownQuery = null
    /** expandedIds of before the search, restored by resetSearch() */
    savedExpanded = null
    /** scheduleSearch() timer */
    searchTimer = null
    /** {promise, resolve, reject} of the scheduled search run, null when none waits */
    searchWaiting = null
    /** stateId: {expandedIds, selectedId} as saved, null until read */
    savedState = null
    /** stateId: the pending State write */
    saveTimer = null
    /** the saved node is being selected: selectionChange gets ignoreDetail */
    restoringSelection = false
    /** restoreState() calls running (overlapping reloads): saveState() waits for their end */
    restoringState = 0
    /** stateId: the checked node ids, also of nodes not loaded; null while no check was saved */
    savedChecks = null
    /** stateId: checks changed before the State was read, id → checked */
    earlyChecks = new Map()
    /** count of check gestures: an older uncheck's lookup must not land after a newer gesture */
    checkGesture = 0
    /** id → the running reloadNode() */
    reloading = new Map()
    /** WS/DragDrop is set up (syncDragDrop()) */
    dragDropEnabled = false
    /** reloadOnChanges: removes the client stateChange and change listeners */
    offStateChange = null
    /** reloadOnChanges: the watched entities changed since the running push reload began, null while none runs */
    pushChanges = null
    /** reloadOnChanges: a push came during the running push reload, reload once more */
    pushAgain = false

    /**
     * @summary Loads the root nodes (autoLoad) and sets up the row menu and drag and drop.
     */
    onConstructed() {
        super.onConstructed();

        let me = this;

        me.autoLoad && me.reload().catch(e => console.error('Tree', e));

        const watched = me.reloadOnChanges;

        if (watched?.length) {
            // the push stream sends only watched types
            client.watch(watched);
            const offState = client.on('stateChange', ({changed = []} = {}) => {
                    const hits = changed.filter(name => watched.includes(name));
                    hits.length && me.onEntityChanges(hits)
                }),
                // an own set answers long before its push on a loaded host: reload now (its push reloads once more,
                // the push state cannot tell a foreign ACL change from the own set)
                offChange = client.on('change', ({entity, changes} = {}) => {
                    watched.includes(entity) && (changes?.created?.length || changes?.updated?.length || changes?.destroyed?.length) &&
                        me.onEntityChanges([entity])
                });

            me.offStateChange = () => {
                offState();
                offChange()
            }
        }

        if (me.nodeMenu) {
            // the cls tells the main thread to drop the browser's own context menu here
            me.cls = [...(me.cls || []), 'go-tree-menu'];
            Neo.main?.DomEvents?.registerPreventDefaultTargets({name: 'contextmenu', cls: ['go-tree-menu'], windowId: me.windowId});
            me.addDomListeners({contextmenu: me.onContextMenu, scope: me})
        }

        me.syncDragDrop()
    }

    /**
     * @summary Switches dragging on or off after construction (e.g. a module setting read later).
     * @param {Boolean} value
     * @param {Boolean} oldValue
     * @protected
     */
    afterSetDragNodes(value, oldValue) {
        this.isConstructed && this.syncDragDrop()
    }

    /**
     * @summary Switches drops on nodes on or off after construction.
     * @param {Boolean} value
     * @param {Boolean} oldValue
     * @protected
     */
    afterSetDropOn(value, oldValue) {
        this.isConstructed && this.syncDragDrop()
    }

    /**
     * @summary Switches drops between nodes on or off after construction.
     * @param {Boolean} value
     * @param {Boolean} oldValue
     * @protected
     */
    afterSetDropBetween(value, oldValue) {
        this.isConstructed && this.syncDragDrop()
    }

    /**
     * @summary Sets up WS/DragDrop the first time dragNodes, dropOn or dropBetween is on, and puts
     * the current ones on the root's data attributes, which the main thread reads on every drag.
     * @protected
     */
    syncDragDrop() {
        let me   = this,
            drop = me.dropOn || me.dropBetween;

        if (!me.dragDropEnabled) {
            if (!me.dragNodes && !drop) {
                return
            }

            me.dragDropEnabled = true;

            enableDragDrop(me, {
                group      : me.dragGroup || me.id,
                onHover    : ({targetId}) => (me.dropOn || me.dropBetween) && me.onDragHover(targetId),
                onDragStart: () => me.dragging = true,
                onDragEnd  : () => me.dragging = false,
                onDrop     : event => me.onNodeDrop(event)
            }).catch(e => console.error('Tree drag and drop', e))
        }

        const data = {...me.vdom.data};

        delete data.goDrag;
        delete data.goDrop;
        delete data.goDropPos;
        me.dragNodes && (data.goDrag = '.' + me.itemCls);
        drop && (data.goDrop = '.' + me.itemCls);
        me.dropBetween && (data.goDropPos = me.dropOn ? 'both' : 'between');
        me.vdom.data = data;
        me.update();

        me.dragNodes && me.multiSelect && me.updateDragGhost()
    }

    /**
     * @summary Destroys the scheduleSearch() timer with the tree.
     * @param {...*} args
     */
    destroy(...args) {
        let me = this;

        clearTimeout(me.searchTimer);
        me.settleSearchWaiting();
        me.offStateChange?.();

        // the last change must not be lost with the tree
        if (me.saveTimer) {
            clearTimeout(me.saveTimer);
            me.writeState(me.savedState)
        }

        super.destroy(...args)
    }

    /**
     * @summary Fires `selectionChange` {nodes} after neo's own handling, and updates the drag ghost.
     * @param {Object} data selectionChange of the selection model
     * @protected
     */
    onSelectionChange(data) {
        super.onSelectionChange(data);

        let me = this;

        me.dragNodes && me.multiSelect && me.updateDragGhost();
        me.saveState();
        me.fire('selectionChange', {nodes: me.getSelectedNodes(), ignoreDetail: me.restoringSelection})
    }

    /**
     * @summary The selected nodes, in the order they were selected; a selected id whose node is
     * gone (a reload, a search) is left out.
     * @returns {Object[]}
     */
    getSelectedNodes() {
        let me = this;

        return (me.selectionModel?.getSelection?.() || [])
            .map(itemId => me.getNode(me.nodeIdOf(itemId)))
            .filter(Boolean)
    }

    /**
     * @summary The nodes a drag of `node` moves: all selected (topmost) nodes when it is one of
     * them and `multiSelect` is on, else only `node`.
     * @param {Object} node the dragged node
     * @returns {Object[]}
     */
    dragNodesOf(node) {
        let me       = this,
            selected = me.multiSelect ? me.getSelectedNodes() : [];

        if (!selected.includes(node)) {
            return [node]
        }

        // a node whose ancestor is dragged as well moves with that ancestor
        return selected.filter(child => !selected.some(other => other !== child && me.isAncestor(other, child)))
    }

    /**
     * @summary Writes the names of the selected nodes for the ghost of a drag (WS/DragDrop
     * data-go-drag-ghost): up to five, then "and N more"; the addon shows it for a drag of a
     * selected row when there are two or more.
     * @protected
     */
    updateDragGhost() {
        let me     = this,
            nodes  = me.getSelectedNodes(),
            names  = nodes.slice(0, GHOST_NAMES).map(node => String(node.text ?? ''));

        nodes.length > GHOST_NAMES && names.push(fmt(t('and {count} more'), {count: nodes.length - GHOST_NAMES}));

        const ghost = JSON.stringify(nodes.length > 1 ? names : []);

        if (me.vdom.data?.goDragGhost !== ghost) {
            me.vdom.data = {...me.vdom.data, goDragGhost: ghost};
            me.update()
        }
    }

    /**
     * Expands a collapsed node the pointer rests on during a drag
     * @param {String} itemId
     * @protected
     */
    onDragHover(itemId) {
        const id = this.nodeIdOf(itemId);

        id !== null && this.expand(id).catch(e => console.error('Tree expand', e))
    }

    /**
     * Node id of a row's DOM id. neo's getItemRecordId() takes the part after the first "__",
     * which is wrong for ids that contain "__" themselves: strip this tree's prefix instead.
     * @param {String} itemId
     * @returns {String|null} null when it is no row of this tree
     */
    nodeIdOf(itemId) {
        const prefix = this.id + '__';

        return typeof itemId === 'string' && itemId.startsWith(prefix) ? itemId.slice(prefix.length) : null
    }

    /**
     * @summary Record id of a row's DOM id via nodeIdOf(): neo's own takes the part after the first
     * "__", so a click on node "a__b" would select another node.
     * @param {String} itemId
     * @returns {String|Number}
     */
    getItemRecordId(itemId) {
        return this.nodeIdOf(itemId) ?? super.getItemRecordId(itemId)
    }

    /**
     * @summary Turns a goDrop into the tree's `drop` {dragNode, dragNodes, node, position}, or
     * drops it when the target is gone, not allowed or in a dragged node's subtree.
     * @param {Object} event goDrop of WS/DragDrop
     * @protected
     */
    onNodeDrop(event) {
        let me       = this,
            onRoot   = event.targetId === me.id,
            node     = onRoot ? null : me.getNode(me.nodeIdOf(event.targetId)) || null,
            ownDrag  = event.source?.rootId === me.id,
            dragNode = ownDrag ? me.getNode(me.nodeIdOf(event.source.itemId)) || null : null,
            position = node ? event.position || 'on' : 'on',
            dragNodes = dragNode ? me.dragNodesOf(dragNode) : [];

        // a row that is gone meanwhile (reload) is no drop on the root
        if ((!onRoot && !node) || (ownDrag && !dragNode)) {
            return
        }

        if (node && ((position === 'on' && !me.dropOn) || (position !== 'on' && !me.dropBetween))) {
            return
        }

        // a node can't go into its own subtree
        if (node && dragNodes.some(dragged => me.isAncestor(dragged, node))) {
            return
        }

        me.fire('drop', {dragNode, dragNodes, node, position, dragSource: event.source, files: event.files, copy: event.copy})
    }

    /**
     * @param {Object} ancestor
     * @param {Object} node
     * @returns {Boolean} node is ancestor itself or in its subtree
     */
    isAncestor(ancestor, node) {
        for (let current = node; current; current = this.getParentNode(current.id)) {
            if (current === ancestor) {
                return true
            }
        }

        return false
    }

    /**
     * @summary Moves a node in the local tree, e.g. after its move was saved, without asking the
     * nodeProvider again (GOUI TreeStore move)
     *
     * @param {String|Number} id the node to move
     * @param {String|Number|null} targetId the node to put it on (into), before or after;
     *        null with "on" appends it to the root nodes
     * @param {String} [position='on'] on, before or after
     * @returns {Boolean} false when it can't move there
     */
    moveNode(id, targetId, position='on') {
        let me     = this,
            node   = me.getNode(id),
            target = targetId === null || targetId === undefined ? null : me.getNode(targetId);

        // the search rows are no tree to patch: the search runs again
        if (me.searchQuery !== null) {
            me.scheduleSearch().catch(e => console.error('Tree search', e));
            return true
        }

        if (!node || (targetId !== null && targetId !== undefined && !target) || (!target && position !== 'on') ||
            (target && me.isAncestor(node, target))) {
            return false
        }

        const parent   = position === 'on' ? target : me.getParentNode(target.id),
              siblings = list => list === null ? me.roots : list.children,
              from     = siblings(me.getParentNode(node.id));

        // a node whose children aren't loaded yet gets them from the provider on expand
        if (parent && !Array.isArray(parent.children)) {
            from.splice(from.indexOf(node), 1);
            me.shiftPosition(from);
            me.unregister(node);
            // a load running now may have started before the move was saved
            me.loadingIds.has(parent.id) && me.staleIds.add(parent.id);
            me.refresh();
            return true
        }

        from.splice(from.indexOf(node), 1);

        const to = siblings(parent);

        me.shiftPosition(from);
        // a page of the target level loading now may have been read before the move: it is read again
        to !== from && me.moreLists.has(to) && me.moveCounts.set(to, (me.moveCounts.get(to) || 0) + 1);

        to.splice(position === 'on' ? to.length : to.indexOf(target) + (position === 'after' ? 1 : 0), 0, node);
        me.parents.set(node.id, parent);
        me.refresh();
        return true
    }

    /**
     * @summary Forgets a node and its loaded subtree (what the index still points to).
     * @param {Object} node
     * @protected
     */
    unregister(node) {
        // a parallel reloadNode() (the new parent after a move) may have registered it again
        if (this.nodes.get(node.id) === node) {
            this.nodes.delete(node.id);
            this.parents.delete(node.id);
            this.expandedIds.delete(node.id)
        }

        this.pending.delete(node);
        Array.isArray(node.children) && node.children.forEach(child => this.unregister(child))
    }

    /**
     * @summary Loads the root nodes again (and the expanded nodes' children); while a search is
     * shown, runs the search again.
     * @returns {Promise<void>}
     */
    reload() {
        let me = this;

        if (me.searchQuery !== null) {
            me.loadPromise = me.loadSearch();
            // the scheduled run's waiters get this one (a newer search drops this answer: theirs then)
            me.settleSearchWaiting(me.loadPromise);
            return me.loadPromise
        }

        me.loadPromise = me.loadRoots();

        // outside loadPromise: restoreState() opens paths, and openPath() waits for loadPromise
        const generation = me.generation;

        return me.stateId ? me.loadPromise.then(() => me.restoreState(generation)) : me.loadPromise
    }

    /**
     * @summary A `reloadOnChanges` entity changed on the server: reloads the tree (reload() keeps
     * the expanded nodes and the selection, and runs a shown search again), then fires
     * `entitiesChanged` {entities} for the host, e.g. to refresh its own list. One push reload at a
     * time: pushes during it reload once more after it, and the event fires once with all of them.
     * @param {String[]} entities the changed watched entity names
     * @returns {Promise<void>}
     * @protected
     */
    async onEntityChanges(entities) {
        let me = this;

        if (me.pushChanges) {
            entities.forEach(name => me.pushChanges.add(name));
            me.pushAgain = true;
            return
        }

        me.pushChanges = new Set(entities);

        do {
            me.pushAgain = false;

            try {
                await me.reload()
            } catch (e) {
                // a push queued meanwhile still gets its reload
                console.error('Tree', e)
            }
        } while (me.pushAgain && !me.isDestroyed)

        // destroy() deletes the instance fields
        if (me.isDestroyed) {
            return
        }

        const changed = [...me.pushChanges];
        me.pushChanges = null;
        me.fire('entitiesChanged', {entities: changed})
    }

    /**
     * @summary The saved shape, cleaned (ids as strings, at most 200 expanded ones).
     * @param {Object} state as read from State
     * @returns {{expandedIds: String[], selectedId: String|null, checkedIds?: String[]}}
     */
    static cleanState(state) {
        const isId = id => id !== null && id !== undefined && id !== '',
              ids  = Array.isArray(state?.expandedIds) ? state.expandedIds : [];

        return {
            expandedIds: [...new Set(ids.filter(isId).map(String))].slice(-MAX_SAVED_EXPANDED),
            selectedId : isId(state?.selectedId) ? String(state.selectedId) : null,
            // absent: no check saved yet, the provider's checks stand
            ...(Array.isArray(state?.checkedIds) ? {checkedIds: [...new Set(state.checkedIds.filter(isId).map(String))]} : {})
        }
    }

    /**
     * @summary Reads the State of `stateId` ({} when nothing is stored).
     * @returns {Promise<Object>}
     * @protected
     */
    readState() {
        return getState(this.stateId, this.windowId)
    }

    /**
     * @summary Writes the State of `stateId`.
     * @param {Object} state
     * @returns {Promise<void>}
     * @protected
     */
    writeState(state) {
        this.saveTimer = null;
        return setState(this.stateId, state, this.windowId)
    }

    /**
     * @summary Replays the saved shape after a load of the normal tree: expands the saved ids
     * level by level, then reveals and selects the saved node (selectionChange with
     * ignoreDetail) unless a node is selected already. Stops when a newer load or a search
     * started.
     * @param {Number} generation the load it belongs to
     * @returns {Promise<void>}
     * @protected
     */
    async restoreState(generation) {
        let me    = this,
            stale = () => me.isDestroyed || generation !== me.generation || me.searchQuery !== null;

        if (stale()) {
            return
        }

        if (!me.savedState) {
            const state = await me.readState();

            if (me.isDestroyed) {
                return
            }

            if (!me.savedState) {
                me.savedState = TreePanel.cleanState(state);
                me.applySavedChecks()
            }
        }

        me.restoringState++;

        try {
            await me.replayState(stale)
        } finally {
            if (!me.isDestroyed) {
                me.restoringState--;
                // what changed meanwhile (the user's expands and clicks) is saved now
                me.saveState()
            }
        }
    }

    /**
     * @summary restoreState() without the guard: expands the saved ids, then reveals and
     * selects the saved node.
     * @param {Function} stale () => Boolean: a newer load, a search or destroy took over
     * @returns {Promise<void>}
     * @protected
     */
    async replayState(stale) {
        let me = this;

        // an expand loads the next level; a saved id nothing loads stops the loop
        for (let level = 0, progress = true; progress && level < 20 && !stale(); level++) {
            const ids = me.savedState.expandedIds.filter(id => me.getNode(id) && !me.expandedIds.has(id));

            progress = ids.length > 0;
            await Promise.all(ids.map(id => me.expand(id).catch(() => {})))
        }

        if (stale() || me.savedState.selectedId === null || me.getSelectedNodes().length) {
            return
        }

        const node = await me.revealNode(me.savedState.selectedId, {select: false});

        if (!node || stale() || me.getSelectedNodes().length) {
            return
        }

        me.restoringSelection = true;

        try {
            me.selectNode(node.id)
        } finally {
            me.restoringSelection = false
        }
    }

    /**
     * @summary Takes the expanded and selected nodes into the saved shape and writes it after
     * 500 ms; nothing without `stateId` or before the saved shape was read. While a search is
     * shown only the selection is taken (its expanded nodes are the search's). A cleared
     * selection keeps the saved id (a reload clears it too).
     */
    saveState() {
        let me    = this,
            saved = me.savedState;

        if (!me.stateId || !saved || me.restoringState) {
            return
        }

        if (me.searchQuery === null) {
            // saved ids of nodes not loaded now stay, the loaded ones follow the tree
            const kept = saved.expandedIds.filter(id => !me.getNode(id) && !me.expandedIds.has(id));

            saved.expandedIds = [...kept, ...me.expandedIds].slice(-MAX_SAVED_EXPANDED)
        }

        const selected = me.getSelectedNodes().pop();

        selected && (saved.selectedId = selected.id);
        me.savedChecks && (saved.checkedIds = [...me.savedChecks]);

        clearTimeout(me.saveTimer);
        me.saveTimer = setTimeout(() => me.isDestroyed || me.writeState(saved), SAVE_DELAY)
    }

    /**
     * @summary Expands down to a node and optionally selects it, also when it isn't loaded yet:
     * the ancestors that aren't loaded come from `parentProvider` (waits for a running reload()).
     * Gives up when a reload() or search() replaced the nodes meanwhile.
     * @param {String|Number} id
     * @param {Object} [options]
     * @param {Boolean} [options.select=true]
     * @returns {Promise<Object|null>} the node, null when it isn't in this tree
     */
    async revealNode(id, {select=true}={}) {
        let me   = this,
            path = [];

        await me.whenLoaded();

        if (me.isDestroyed) {
            return null
        }

        const generation = me.generation;

        // broken data (a cycle, an endless chain) must not loop
        for (let current = String(id); !path.includes(current) && path.length < 100;) {
            const node = me.getNode(current);

            if (node) {
                return me.openPath([...me.pathOf(node), ...path], {select})
            }

            path.unshift(current);

            if (!me.parentProvider) {
                return null
            }

            let parent;

            try {
                parent = await me.parentProvider(current)
            } catch (e) {
                return null
            }

            if (me.isDestroyed || parent === undefined || generation !== me.generation) {
                return null
            }

            if (parent === null || parent === '') {
                return me.openPath(path, {select})
            }

            current = String(parent)
        }

        return null
    }

    /**
     * @summary Waits until no reload() is running (a failed one counts as done).
     * @returns {Promise<void>}
     */
    async whenLoaded() {
        let loading;

        do {
            loading = this.loadPromise;
            await loading?.catch(() => {})
        } while (loading !== this.loadPromise)
    }

    /**
     * @summary Shows the hits of the searchProvider in their place (see the class docs); an
     * empty query is resetSearch().
     * @param {String} query
     * @returns {Promise<void>}
     */
    search(query) {
        let me = this;

        query = String(query ?? '').trim();

        if (!query) {
            return me.resetSearch()
        }

        // the shape to come back to; a search after a search keeps the first one's
        me.searchQuery === null && (me.savedExpanded = new Set(me.expandedIds));
        me.searchQuery = query;

        return me.reload()
    }

    /**
     * @summary A search is shown or loading.
     * @returns {Boolean}
     */
    isSearching() {
        return this.searchQuery !== null
    }

    /**
     * @summary Runs the shown search again after 300 ms, once for changes in a row (live updates
     * while searching); nothing without a search.
     * @returns {Promise<void>} settles with the search run (rejects when it fails), shared by the
     *          changes in a row; resolves at once without a search or when the search is left
     */
    scheduleSearch() {
        let me = this;

        clearTimeout(me.searchTimer);
        me.searchTimer = null;

        if (me.searchQuery === null) {
            me.settleSearchWaiting();
            return Promise.resolve()
        }

        const waiting = me.searchWaiting ??= (() => {
            const deferred = {};
            deferred.promise = new Promise((resolve, reject) => Object.assign(deferred, {resolve, reject}));
            return deferred
        })();

        me.searchTimer = setTimeout(() => {
            me.searchTimer = null;
            // reload() hands its run to the waiters (settleSearchWaiting()); an override's own wrapper
            // promise must not reject unhandled
            me.isDestroyed || me.searchQuery === null ? me.settleSearchWaiting() : me.reload().catch(() => {})
        }, SEARCH_DELAY);

        return waiting.promise
    }

    /**
     * @summary Settles the promise of scheduleSearch() with `promise` (a search run that covers
     * the scheduled one), or resolves it.
     * @param {Promise} [promise]
     * @protected
     */
    settleSearchWaiting(promise) {
        const waiting = this.searchWaiting;

        this.searchWaiting = null;
        waiting && (promise ? promise.then(waiting.resolve, waiting.reject) : waiting.resolve())
    }

    /**
     * @summary Leaves the search: loads the normal tree with the nodes expanded before the
     * search, then expands down to the node selected during the search (openPath()) so it shows.
     * @returns {Promise<void>}
     */
    async resetSearch() {
        let me = this;

        if (me.searchQuery === null) {
            return
        }

        const selected = me.getSelectedNodes().pop(),
              path     = selected ? me.pathOf(selected) : null;

        clearTimeout(me.searchTimer);
        me.searchTimer   = null;
        me.settleSearchWaiting();
        me.searchQuery   = null;
        me.expandedIds   = me.savedExpanded || new Set();
        me.savedExpanded = null;

        await me.reload();

        const generation = me.generation;

        // a newer search or reset loaded meanwhile: this path is not theirs
        path && !me.isDestroyed && me.searchQuery === null && generation === me.generation &&
            await me.openPath(path, {select: false})
    }

    /**
     * @summary The ids from the top-level node down to `node`.
     * @param {Object} node
     * @returns {String[]}
     */
    pathOf(node) {
        const ids = [];

        for (let current = node; current; current = this.getParentNode(current.id)) {
            ids.unshift(current.id)
        }

        return ids
    }

    /**
     * @summary Asks the searchProvider and nests its flat answer (see the class docs); an
     * answer older than the last reload() or search() is dropped.
     * @returns {Promise<void>}
     * @protected
     */
    async loadSearch() {
        let me         = this,
            generation = ++me.generation,
            query      = me.searchQuery,
            result;

        clearTimeout(me.searchTimer);
        me.searchTimer = null;

        result = await me.searchProvider?.(query) || [];

        if (me.isDestroyed || generation !== me.generation) {
            return
        }

        const flat   = (Array.isArray(result) ? result : result.nodes || []).map(node => ({
                  ...node,
                  id      : String(node.id),
                  parentId: node.parentId === null || node.parentId === undefined ? null : String(node.parentId)
              })),
              byId   = new Map(flat.map(node => [node.id, node])),
              listed = new Map(),
              roots  = [],
              // the same search again (live changes) keeps the nodes the user expanded in it
              expanded = new Set(query === me.shownQuery ? me.expandedIds : []);

        flat.forEach(node => {
            const parent = node.parentId !== null && node.parentId !== node.id ? byId.get(node.parentId) : undefined;

            parent ? (listed.get(parent) || listed.set(parent, []).get(parent)).push(node) : roots.push(node)
        });

        listed.forEach((children, parent) => {
            parent.children = children;
            expanded.add(parent.id)
        });

        me.roots       = roots;
        me.expandedIds = expanded;
        me.nodes.clear();
        me.parents.clear();
        me.register(roots, null);
        await me.populate(roots, generation);

        if (!me.isDestroyed && generation === me.generation) {
            me.shownQuery = query;
            me.refresh();
            me.fire('search', {query, nodes: roots})
        }
    }

    /**
     * @summary Loads the normal tree: the root nodes and the children of the expanded nodes.
     * @returns {Promise<void>}
     * @protected
     */
    async loadRoots() {
        let me         = this,
            generation = ++me.generation,
            roots      = await me.provide(null);

        if (me.isDestroyed || generation !== me.generation) {
            return
        }

        me.shownQuery = null;
        me.roots = roots;
        me.nodes.clear();
        me.parents.clear();
        me.register(roots, null);
        await me.populate(roots, generation);

        if (!me.isDestroyed && generation === me.generation) {
            me.refresh();
            me.fire('load', {nodes: roots})
        }
    }

    /**
     * @summary Loads the children of one node again, and of its expanded descendants (e.g. folders
     * created elsewhere). Descendants that are still there stay expanded. While a search is shown
     * the search runs again (scheduleSearch()), and the promise settles with that run.
     * @param {String|Number} id
     * @returns {Promise<void>}
     */
    async reloadNode(id) {
        let me         = this,
            node       = me.getNode(id),
            generation = me.generation;

        // the search rows show only the branches to the hits: the search runs again
        if (me.searchQuery !== null) {
            return me.scheduleSearch()
        }

        if (!node) {
            return
        }

        // a running load may predate the change: it loads again (expand() and below), wait for it
        if (me.loadingIds.has(node.id)) {
            me.staleIds.add(node.id);
            return me.reloading.get(node.id) || me.pending.get(node)
        }

        const done = me.reloadChildren(node, generation);

        me.reloading.set(node.id, done);

        try {
            await done
        } finally {
            // destroy() deletes the instance fields
            !me.isDestroyed && me.reloading.get(node.id) === done && me.reloading.delete(node.id)
        }
    }

    /**
     * @summary reloadNode() of a node not loading now: loads its children (again while a newer
     * reloadNode() asked meanwhile) and puts them in place of the old ones.
     * @param {Object} node
     * @param {Number} generation
     * @returns {Promise<void>}
     * @protected
     */
    async reloadChildren(node, generation) {
        let me = this,
            children;

        me.loadingIds.add(node.id);
        me.updateItem(node.id);

        try {
            do {
                me.staleIds.delete(node.id);
                children = await me.provide(node)
            } while (!me.isDestroyed && me.staleIds.has(node.id))
        } finally {
            // destroy() deletes the instance fields
            if (!me.isDestroyed) {
                me.loadingIds.delete(node.id);
                me.updateItem(node.id)
            }
        }

        // a reload() in between replaced the node
        if (me.isDestroyed || generation !== me.generation || me.getNode(node.id) !== node) {
            return
        }

        // forget the old subtree, but not which of its nodes were expanded (like reload())
        const expanded = new Set(me.expandedIds),
              known    = new Set();

        (function collect(list) {
            Array.isArray(list) && list.forEach(child => {
                known.add(child.id);
                collect(child.children)
            })
        })(node.children);

        Array.isArray(node.children) && node.children.forEach(child => me.unregister(child));
        expanded.forEach(childId => me.expandedIds.add(childId));

        // nodes shown before keep their state here: a provider's `expanded` may be older (saved later)
        (function local(list) {
            list.forEach(child => {
                known.has(child.id) && (child.expanded = expanded.has(child.id));
                Array.isArray(child.children) && local(child.children)
            })
        })(children);

        node.children = children;
        me.register(children, node);
        await me.populate(children, generation);

        !me.isDestroyed && generation === me.generation && me.refresh()
    }

    /**
     * @summary A saved move took a loaded node out of a paged level: its later rows move up one on
     * the server. (A node moved into a paged level may come again on a next page; it isn't added twice.)
     * @param {Object[]} list children array or roots
     * @protected
     */
    shiftPosition(list) {
        // the server row of a moved node isn't known: lowering the position only re-reads shown
        // rows (they aren't added twice), going too far would skip one
        const me = this;

        if (me.moreLists.has(list)) {
            me.moreLists.set(list, Math.max(0, me.moreLists.get(list) - 1));
            me.moveCounts.set(list, (me.moveCounts.get(list) || 0) + 1)
        }
    }

    /**
     * @param {Object|null} node
     * @param {Number} [position=0] rows of this level the provider consumed so far (paging)
     * @returns {Promise<Object[]>} the provider's nodes (copies), in moreLists with the next position when it has more
     * @protected
     */
    async provide(node, position=0) {
        const result = await this.nodeProvider?.(node, {position}) || [],
              list   = copyNodes(Array.isArray(result) ? result : result.nodes || []);

        const next = position + (result.consumed ?? list.length);

        // a page that doesn't move on ends paging, also the first one; destroy() deletes the instance fields
        if (!this.isDestroyed && !Array.isArray(result) && result.hasMore && next > position) {
            this.moreLists.set(list, next);
            result.consumed === undefined && this.countedPages.add(list)
        }

        return list
    }

    /**
     * Loads the next page of a level ("Show more...")
     * @param {String|Number|null} [id=null] the parent node, null for the root nodes
     * @returns {Promise<Boolean|undefined>} true when the level has a next page
     */
    async loadMore(id=null) {
        let me     = this,
            parent = id === null || id === undefined ? null : me.getNode(id),
            list   = parent ? parent.children : me.roots;

        if ((id !== null && id !== undefined && !parent) || !me.moreLists.has(list)) {
            return
        }

        if (me.pending.has(list)) {
            return me.pending.get(list)
        }

        const moreId     = me.moreId(parent),
              position   = me.moreLists.get(list),
              moves      = me.moveCounts.get(list),
              generation = me.generation,
              promise    = (async () => {
                  let page, advanced;

                  me.loadingIds.add(moreId);
                  me.updateItem(moreId);

                  try {
                      page = await me.provide(parent, position)
                  } finally {
                      // destroy() deletes the instance fields
                      if (!me.isDestroyed) {
                          me.loadingIds.delete(moreId);
                          me.updateItem(moreId)
                      }
                  }

                  // a reload() or reloadNode() replaced the level meanwhile
                  if (me.isDestroyed || generation !== me.generation || (parent ? parent.children : me.roots) !== list ||
                      (parent && me.getNode(parent.id) !== parent)) {
                      return
                  }

                  // a move out of the level while the page loaded (shiftPosition()): the provider may have
                  // read before or after it and the page may bring the moved node back, so it is dropped
                  // and read again from the shifted position
                  const moved = me.moveCounts.get(list) !== moves,
                        fresh = [];

                  // a node of this level shown already (moved there between pages) goes to its server
                  // place on the page; one shown on another level isn't added twice
                  moved || page.forEach(node => {
                      const shown = me.getNode(node.id);

                      if (!shown) {
                          fresh.push(node);
                          list.push(node)
                      } else if (list.includes(shown)) {
                          list.splice(list.indexOf(shown), 1);
                          list.push(shown)
                      }
                  });
                  // a page that moves on keeps paging, also when it brought shown nodes only or none
                  // (get dropped its ids); a page that doesn't move on ends it. Without `consumed` the
                  // position counts nodes, so there a page without a new node ends it (a provider
                  // repeating its last page would page forever)
                  advanced = moved || (me.moreLists.get(page) > position && (fresh.length > 0 || !me.countedPages.has(page)));
                  moved || (advanced ? me.moreLists.set(list, me.moreLists.get(page)) : me.moreLists.delete(list));
                  me.register(fresh, parent);

                  try {
                      await me.populate(fresh, generation)
                  } finally {
                      // also when an expanded child failed: the new nodes show, the old "Show more..." goes
                      !me.isDestroyed && generation === me.generation && me.refresh()
                  }

                  // a reload or updateNode() may have replaced the level while the children loaded
                  return advanced && !me.isDestroyed && (parent ? parent.children : me.roots) === list && me.moreLists.has(list)
              })();

        me.pending.set(list, promise);

        try {
            return await promise
        } finally {
            me.isDestroyed || me.pending.delete(list)
        }
    }

    /**
     * @param {Object|null} parent
     * @returns {String} record id of the "Show more..." row of a level
     * @protected
     */
    moreId(parent) {
        return MORE + (parent ? parent.id : '')
    }

    /**
     * @summary Expands the nodes of a path and selects the last one, loading lazy levels and
     * further pages on the way (waits for a running reload())
     * @param {Array<String|Number>} ids node ids from a root node down
     * @param {Object} [options]
     * @param {Boolean} [options.select=true] false only reveals the last node, the selection stays
     * @returns {Promise<Object|null>} the last node, null when a node isn't found under the
     *          previous one
     */
    async openPath(ids, {select=true}={}) {
        let me   = this,
            node = null;

        // a failed reload leaves the nodes it had: look in those
        await me.whenLoaded();

        for (let i = 0; i < ids.length; i++) {
            // destroy() deletes the instance fields
            if (me.isDestroyed) {
                return null
            }

            const id     = String(ids[i]),
                  parent = node;

            // the node may be on a later page of its level; stop when a page does not move on
            // (the level was replaced or removed meanwhile)
            for (let list = parent ? parent.children : me.roots; !me.isDestroyed && !me.getNode(id) && me.moreLists.has(list);) {
                if (!await me.loadMore(parent ? parent.id : null)) {
                    break
                }
            }

            if (me.isDestroyed) {
                return null
            }

            node = me.getNode(id) || null;

            if (!node || me.getParentNode(id) !== parent || (parent && me.getNode(parent.id) !== parent)) {
                return null
            }

            i < ids.length - 1 && await me.expand(node.id)
        }

        node && select && me.selectNode(node.id);
        return node
    }

    /**
     * @summary Selects (highlights) only this node, without firing the list's itemClick
     * @param {String|Number|null} id
     */
    selectNode(id) {
        let me     = this,
            record = id !== null && id !== undefined && me.store.get(String(id));

        if (record) {
            // a multi-selection model adds to the selection
            me.selectionModel.selectOnly ? me.selectionModel.selectOnly(record) : me.selectionModel.select(record)
        } else {
            me.selectionModel.deselectAll?.()
        }
    }

    /**
     * Sets node.badge; a subclass with its own badgeOf() field has its own setter (email setUnseen())
     * @param {String|Number} id
     * @param {Number|String|null} badge
     */
    setBadge(id, badge) {
        const node = this.getNode(id);

        if (node && node.badge !== badge) {
            node.badge = badge;
            this.updateItem(node.id)
        }
    }

    /**
     * @param {Object} node
     * @returns {Number|String|null|undefined} the badge of a row; subclasses map their own field
     */
    badgeOf(node) {
        return node.badge
    }

    /**
     * @param {Object} node
     * @returns {Boolean} the row shows a ⋮ icon and fires `menu`
     */
    hasNodeMenu(node) {
        const menu = this.nodeMenu;

        return typeof menu === 'function' ? !!menu(node) : !!menu
    }

    /**
     * Shows a menu below a DOM element (e.g. the `menu` event's target)
     * @param {Object[]} items GO.menu.List items
     * @param {String} target DOM id
     */
    showMenu(items, target) {
        items?.length && MenuList.showAt({appName: this.appName, windowId: this.windowId, target, items})
    }

    /**
     * @param {Object[]} path DOM event path
     * @returns {Object|null} the node of the row
     */
    nodeFromPath(path) {
        const itemNode = path.find(node => node.cls?.includes(this.itemCls)),
              id       = itemNode && this.nodeIdOf(itemNode.id);

        return id === null || id === undefined ? null : this.getNode(id) || null
    }

    /**
     * @param {Object} data contextmenu DOM event
     * @protected
     */
    onContextMenu(data) {
        const node = this.nodeFromPath(data.path || []);

        node && this.hasNodeMenu(node) && this.fire('menu', {node, target: data.path?.find(item => item.id)?.id})
    }

    /**
     * @summary Indexes loaded nodes by id and parent and gives them their saved check.
     * @param {Object[]} children
     * @param {Object|null} parent
     * @protected
     */
    register(children, parent) {
        children.forEach(child => {
            this.bornChecked(child, parent);
            this.nodes.set(child.id, child);
            this.parents.set(child.id, parent);
            Array.isArray(child.children) && this.register(child.children, child)
        })
    }

    /**
     * @summary Loads the children of expanded nodes (GOUI TreeStore.populateChildren())
     * @protected
     */
    async populate(children, generation) {
        let me = this;

        for (const child of children) {
            // a newer load took over: don't touch its expanded nodes
            if (me.isDestroyed || generation !== me.generation) {
                return
            }

            if (child.expanded || me.expandedIds.has(child.id)) {
                me.expandedIds.add(child.id);

                if (child.children === undefined) {
                    const loaded = await me.provide(child);

                    // a reloadNode() of an ancestor replaced the child meanwhile
                    if (me.isDestroyed || generation !== me.generation || me.getNode(child.id) !== child) {
                        return
                    }

                    child.children = loaded;

                    me.register(child.children, child)
                }

                await me.populate(child.children, generation)
            }
        }
    }

    /**
     * @summary Rebuilds the visible rows from the node tree
     * @protected
     */
    refresh() {
        let me   = this,
            rows = [],
            walk = (children, level, parent) => {
                children.forEach(node => {
                    rows.push({id: node.id, text: String(node.text ?? ''), level, state: me.rowState(node)});
                    me.expandedIds.has(node.id) && Array.isArray(node.children) && walk(node.children, level + 1, node)
                });

                if (me.moreLists.has(children)) {
                    const id = me.moreId(parent);
                    rows.push({id, text: t('Show more...'), level, state: me.loadingIds.has(id) ? 'loading' : ''})
                }
            };

        walk(me.roots, 0, null);
        me.store.data = rows;
        // selected nodes gone from the tree (a search, a reload) leave the ghost
        me.dragNodes && me.multiSelect && me.updateDragGhost()
    }

    /**
     * @param {String|Number} id
     * @returns {Object|undefined}
     */
    getNode(id) {
        return id === null || id === undefined ? undefined : this.nodes.get(String(id))
    }

    /**
     * @summary The loaded nodes (all levels, also of collapsed branches).
     * @returns {Object[]}
     */
    getNodes() {
        return [...this.nodes.values()]
    }

    /**
     * @summary Changes a loaded node in place and repaints the tree (a rename, an icon, a cls, a
     * badge or own properties); no reload, the row is not sorted again. `children` replaces the
     * loaded children (undefined: collapsed, asks the nodeProvider on the next expand; []: a leaf;
     * ignored while the node's children load, the load brings them); `check` goes through
     * setChecked(). While a search is shown its row is patched the same way.
     * @param {String|Number} id
     * @param {Object} data the properties to change; `id` is ignored
     * @returns {Boolean} false when the node isn't loaded
     */
    updateNode(id, data) {
        let me   = this,
            node = me.getNode(id);

        if (!node) {
            return false
        }

        const {id: ignored, children, ...changes} = data;

        // a running load (expand(), reloadNode()) brings the current children: it wins
        if ('children' in data && !me.loadingIds.has(node.id)) {
            Array.isArray(node.children) && node.children.forEach(child => me.unregister(child));
            node.children = Array.isArray(children) ? copyNodes(children) : children;

            if (Array.isArray(node.children)) {
                me.register(node.children, node);
                // `expanded` children and their lazy levels load as in reload()
                me.populate(node.children, me.generation).then(() => me.isDestroyed || me.refresh())
                    .catch(e => console.error('Tree', e))
            } else {
                me.expandedIds.delete(node.id)
            }
        }

        // a check of a node with a checkbox goes through the saved checks (stateId) too
        if (typeof changes.check === 'boolean' && node.check !== undefined) {
            me.setChecked(node.id, changes.check);
            delete changes.check
        }

        Object.assign(node, changes);
        me.refresh();
        return true
    }

    /**
     * @param {String|Number} id
     * @returns {Object|null}
     */
    getParentNode(id) {
        return this.parents.get(String(id)) || null
    }

    /**
     * @returns {Object[]} nodes with check === true
     */
    getChecked() {
        return [...this.nodes.values()].filter(node => node.check === true)
    }

    /**
     * @summary The checked node ids: with `stateId` also of nodes not loaded (the saved ones),
     * else those of getChecked().
     * @returns {String[]}
     */
    getCheckedIds() {
        return this.savedChecks ? [...this.savedChecks] : this.getChecked().map(node => node.id)
    }

    /**
     * @summary Gives a node with a checkbox its saved check, or the check of a checked parent
     * with `checkCascade`.
     * @param {Object} node
     * @param {Object|null} parent
     * @protected
     */
    bornChecked(node, parent) {
        const ids = this.savedChecks;

        if (node.check === undefined) {
            return
        }

        ids && (node.check = ids.has(node.id));

        // 'down': a checked parent says nothing about its children, the saved ids decide (classic: a new book starts unchecked)
        if (!node.check && this.checkCascade && parent?.check === true && !(ids && this.checkCascade === 'down')) {
            node.check = true;
            // in the filter now: saved with it (debounced, after a running restore)
            ids && (ids.add(node.id), this.saveState())
        }
    }

    /**
     * @summary Puts the saved checks on the loaded nodes when the State arrives after them, then
     * the checks clicked before.
     * @protected
     */
    applySavedChecks() {
        let me  = this,
            ids = me.savedState?.checkedIds;

        if (ids) {
            me.savedChecks = new Set(ids);
            (function walk(list, parent) {
                list.forEach(node => {
                    me.bornChecked(node, parent);
                    Array.isArray(node.children) && walk(node.children, node)
                })
            })(me.roots, null)
        }

        // checks clicked before the read win over the saved ones
        if (me.earlyChecks.size) {
            me.trackChecks();
            me.earlyChecks.forEach((checked, id) => {
                const node = me.getNode(id);
                node && (node.check = checked);
                me.savedChecks[checked ? 'add' : 'delete'](id)
            });
            me.earlyChecks.clear();
            me.saveState()
        }

        me.refresh()
    }

    /**
     * @summary The saved set of checked ids once the State was read, started from the loaded
     * checked nodes when no check was saved yet; null without `stateId`.
     * @returns {Set<String>|null}
     * @protected
     */
    trackChecks() {
        let me = this;

        if (me.stateId && me.savedState && !me.savedChecks) {
            me.savedChecks = new Set(me.getChecked().map(node => node.id))
        }

        return me.savedChecks
    }

    /**
     * @summary Sets the check of a node without events or a repaint, and in the saved set.
     * @param {Object} node
     * @param {Boolean} checked
     * @returns {Boolean} it changed
     * @protected
     */
    putCheck(node, checked) {
        if (node.check === undefined || node.check === checked) {
            return false
        }

        node.check = checked;
        this.savedChecks?.[checked ? 'add' : 'delete'](node.id);
        this.stateId && !this.savedState && this.earlyChecks.set(node.id, checked);
        return true
    }

    /**
     * @summary The `checkCascade` gesture: checks or unchecks a node and its loaded subtree,
     * syncs the ancestors, drops saved ids under an unchecked node that aren't loaded
     * (parentProvider), saves and fires one `checkChange` {node, checked}.
     * @param {String|Number} id
     * @param {Boolean} checked
     * @returns {Promise<void>}
     */
    async checkNode(id, checked) {
        let me   = this,
            node = me.getNode(id);

        if (!node || node.check === undefined) {
            return
        }

        const gesture = ++me.checkGesture;

        me.trackChecks();
        me.cascadeCheck(node, checked);
        me.checkCascade !== 'down' && me.syncAncestorChecks(node);
        me.refresh();
        me.saveState();

        const unloaded = !checked && me.parentProvider && me.savedChecks ? [...me.savedChecks].filter(id => !me.getNode(id)) : [];

        if (unloaded.length) {
            let under = [];

            try {
                under = await me.idsUnder(node, unloaded)
            } catch (e) {
                // the loaded nodes are unchecked all the same
                console.error('Tree checked ids under a node', e)
            }

            // a newer gesture took over (its own checkChange follows)
            if (me.isDestroyed || me.checkGesture !== gesture) {
                return
            }

            // a node loaded meanwhile (born with its saved check) is unchecked on screen too
            under.forEach(id => {
                const loaded = me.getNode(id);
                loaded ? me.putCheck(loaded, false) : me.savedChecks.delete(id)
            });
            me.refresh();
            me.saveState()
        }

        me.fire('checkChange', {node, checked})
    }

    /**
     * @summary Checks or unchecks a node and its loaded subtree, no events or repaint.
     * @param {Object} node
     * @param {Boolean} checked
     * @protected
     */
    cascadeCheck(node, checked) {
        this.putCheck(node, checked);
        Array.isArray(node.children) && node.children.forEach(child => this.cascadeCheck(child, checked))
    }

    /**
     * @summary Checks each ancestor of a node exactly when all its children with a checkbox are
     * checked (classic syncAncestorChecks), no events or repaint; not while searching, and not
     * above a level with more pages.
     * @param {Object} node
     * @returns {Object[]} the ancestors that changed, nearest first
     */
    syncAncestorChecks(node) {
        let me      = this,
            changed = [];

        // search rows and a level with more pages don't list all children
        if (me.searchQuery !== null) {
            return changed
        }

        for (let parent = me.getParentNode(node.id); parent; parent = me.getParentNode(parent.id)) {
            const boxes = (parent.children || []).filter(child => child.check !== undefined);

            // no early exit on an unchanged level: a level loaded later need not agree yet
            if (!boxes.length || me.moreLists.has(parent.children)) {
                break
            }

            me.putCheck(parent, boxes.every(child => child.check === true)) && changed.push(parent)
        }

        return changed
    }

    /**
     * @summary Which of the ids (nodes not loaded) lie under a node: walks their parents up
     * through `parentProvider` to a loaded node.
     * @param {Object} node
     * @param {String[]} ids
     * @returns {Promise<String[]>}
     * @protected
     */
    async idsUnder(node, ids) {
        let me      = this,
            parents = new Map();

        const parentOf = id => {
                  parents.has(id) || parents.set(id, Promise.resolve(me.parentProvider(id)));
                  return parents.get(id)
              },
              under = async id => {
                  for (let current = id, seen = new Set(); current !== null && current !== undefined && !seen.has(current);) {
                      seen.add(current);

                      const loaded = me.getNode(current);

                      if (loaded) {
                          // a reload meanwhile replaced the node object
                          const current = me.getNode(node.id);
                          return !!current && me.isAncestor(current, loaded)
                      }

                      const parent = await parentOf(current);

                      if (me.isDestroyed) {
                          return false
                      }

                      current = parent === null || parent === undefined ? null : String(parent)
                  }

                  return false
              },
              found = await Promise.all(ids.map(under));

        return ids.filter((id, i) => found[i])
    }

    /**
     * @summary "Show just this": unchecks every node (and the saved ids of nodes not loaded),
     * then checks the node and its loaded subtree; fires one `checkChange` {node, checked: true}.
     * @param {String|Number} id
     */
    soloNode(id) {
        let me   = this,
            node = me.getNode(id);

        if (!node || node.check === undefined) {
            return
        }

        me.checkGesture++;
        me.trackChecks()?.clear();
        me.nodes.forEach(other => me.putCheck(other, false));
        me.cascadeCheck(node, true);
        me.refresh();
        me.saveState();
        me.fire('checkChange', {node, checked: true})
    }

    /**
     * @summary Reloads several branches, one inside another only once (the outer one): e.g. the
     * old and the new parent after a move. null reloads the whole tree, undefined is skipped.
     * @param {Array<String|Number|null|undefined>} ids
     * @returns {Promise<void>}
     */
    async reloadBranches(ids) {
        let me  = this,
            set = new Set(ids.filter(id => id !== undefined).map(id => id === null ? null : String(id)));

        if (set.has(null)) {
            return me.reload()
        }

        const outer = [...set].filter(id => {
            for (let parent = me.getParentNode(id); parent; parent = me.getParentNode(parent.id)) {
                if (set.has(parent.id)) {
                    return false
                }
            }

            return true
        });

        await Promise.all(outer.map(id => me.reloadNode(id)))
    }

    /**
     * @summary Expands a node, loading its children first when they aren't known.
     * @param {String|Number} id
     * @returns {Promise<void>}
     */
    async expand(id) {
        let me   = this,
            node = me.getNode(id);

        if (!node || me.expandedIds.has(node.id)) {
            return
        }

        // another expand() loads the children: wait for it, retry included (openPath())
        if (me.pending.has(node)) {
            return me.pending.get(node).then(() => {})
        }

        // a node with known children expands while reloadNode() loads them again; an expand() of the
        // node this one replaced is still loading: it expands this one after (its retry)
        if (me.loadingIds.has(node.id) && node.children === undefined) {
            return [...me.pending].find(([key]) => key !== node && key.id === node.id)?.[1].then(() => {})
        }

        if (node.children === undefined) {
            const generation = me.generation,
                  query      = me.shownQuery,
                  // true: the children are in place, expand below; otherwise done (or given up)
                  promise    = (async () => {
                      let children;

                      me.loadingIds.add(node.id);
                      me.updateItem(node.id);

                      try {
                          do {
                              me.staleIds.delete(node.id);
                              children = await me.provide(node)
                          } while (!me.isDestroyed && me.staleIds.has(node.id))
                      } finally {
                          // destroy() deletes the instance fields
                          if (!me.isDestroyed) {
                              me.loadingIds.delete(node.id);
                              me.updateItem(node.id)
                          }
                      }

                      if (me.isDestroyed) {
                          return false
                      }

                      if (generation === me.generation && me.getNode(node.id) === node) {
                          node.children = children;
                          me.register(children, node);
                          return true
                      }

                      // a reload() or an ancestor's reloadNode() replaced the node meanwhile: expand
                      // the new one when they are done (not across a search change: resetSearch()
                      // restores the expanded nodes of before the search)
                      me.pending.delete(node);
                      await me.whenLoaded();
                      me.isDestroyed || await Promise.allSettled([...me.reloading.values()]);

                      if (!me.isDestroyed && me.shownQuery === query) {
                          await me.expand(id)
                      }

                      return false
                  })();

            me.pending.set(node, promise);

            try {
                if (!await promise || me.isDestroyed) {
                    return
                }
            } finally {
                me.isDestroyed || me.pending.get(node) !== promise || me.pending.delete(node)
            }
        }

        me.expandedIds.add(node.id);
        me.refresh();
        me.saveState();
        me.fire('expand', {node})
    }

    /**
     * @summary Collapses a node.
     * @param {String|Number} id
     */
    collapse(id) {
        let me   = this,
            node = me.getNode(id);

        if (node && me.expandedIds.delete(node.id)) {
            me.refresh();
            me.saveState();
            me.fire('collapse', {node})
        }
    }

    /**
     * @summary Checks or unchecks one node (no cascade) and fires `checkChange`.
     * @param {String|Number} id
     * @param {Boolean} checked
     */
    setChecked(id, checked) {
        let me   = this,
            node = me.getNode(id);

        if (node && node.check !== undefined && node.check !== checked) {
            me.trackChecks();
            me.putCheck(node, checked);
            me.updateItem(node.id);
            me.saveState();
            me.fire('checkChange', {node, checked})
        }
    }

    /**
     * Repaints one row
     * @param {String} id
     * @protected
     */
    updateItem(id) {
        const record = this.store.get(id),
              node   = this.getNode(id);

        // a changed record field repaints its row ("Show more..." rows have no node)
        record && (record.state = node ? this.rowState(node) : (this.loadingIds.has(id) ? 'loading' : ''))
    }

    /**
     * @param {Object} node
     * @returns {String} leaf / expanded / loading / checked / icon / badge state of a row
     * @protected
     */
    rowState(node) {
        let me = this;

        return [
            String(me.badgeOf(node) ?? ''),
            me.hasNodeMenu(node) ? 'menu' : '',
            me.isLeaf(node) ? 'leaf' : '',
            me.expandedIds.has(node.id) ? 'expanded' : '',
            me.loadingIds.has(node.id) ? 'loading' : '',
            node.check === undefined ? '' : (node.check ? 'checked' : 'unchecked'),
            node.icon || '',
            [node.iconCls ?? ''].flat().join(' '),
            node.muted ? 'muted' : ''
        ].join('|')
    }

    /**
     * @summary neo's createItem() plus the node's cls, and "go-tree-hit" on a search hit
     * @param {Object} record
     * @param {Number} index
     * @param {Number} [poolIndex=index]
     * @returns {Object|null}
     */
    createItem(record, index, poolIndex=index) {
        const item = super.createItem(record, index, poolIndex),
              cls  = this.getNode(record.id)?.cls;

        item && cls?.forEach(c => !item.cls.includes(c) && item.cls.push(c));
        item && this.isMoreId(record.id) && item.cls.push('go-tree-more');
        item && this.getNode(record.id)?.hit && item.cls.push('go-tree-hit');
        item && this.getNode(record.id)?.muted && item.cls.push('go-tree-muted');

        return item
    }

    /**
     * @param {String} id record id
     * @returns {Boolean} it is a "Show more..." row
     */
    isMoreId(id) {
        return typeof id === 'string' && id.startsWith(MORE) && !this.nodes.has(id)
    }

    /**
     * @param {Object} node
     * @returns {Boolean} no children and no next page of them (a page may bring none: get left its ids out)
     * @protected
     */
    isLeaf(node) {
        return Array.isArray(node.children) && !node.children.length && !this.moreLists.has(node.children)
    }

    /**
     * @summary The caret, icon, checkbox, label, badge and row menu of a node.
     */
    createItemContent(record) {
        let me       = this,
            node     = me.getNode(record.id) || {},
            level    = record.level || 0,
            isLeaf   = me.isLeaf(node),
            expanded = me.expandedIds.has(node.id),
            loading  = me.loadingIds.has(node.id),
            icon     = node.icon || me.defaultIcon,
            content  = [];

        for (let i = 0; i < level; i++) {
            content.push({tag: 'span', cls: ['go-tree-indent']})
        }

        if (me.isMoreId(record.id)) {
            const busy = me.loadingIds.has(record.id);

            content.push(
                {tag: 'span', cls: ['go-tree-caret', 'go-icon', 'go-tree-leaf', busy ? 'go-tree-loading' : ''].filter(Boolean), text: busy ? 'progress_activity' : ''},
                {tag: 'span', cls: ['go-tree-label'], text: record.text}
            );
            return content
        }

        content.push({
            tag : 'span',
            cls : ['go-tree-caret', 'go-icon', isLeaf ? 'go-tree-leaf' : '', loading ? 'go-tree-loading' : ''].filter(Boolean),
            text: isLeaf ? '' : (loading ? 'progress_activity' : (expanded ? 'expand_more' : 'chevron_right')),
            title: isLeaf ? null : (expanded ? t('Collapse') : t('Expand'))
        });

        icon && content.push({tag: 'i', cls: ['go-icon', 'go-tree-icon', ...[node.iconCls ?? []].flat().filter(c => /^[\w-]+$/.test(c))], text: icon});

        node.check !== undefined && content.push({tag: 'span', cls: ['go-check', node.check ? 'go-checked' : ''].filter(Boolean), role: 'checkbox', 'aria-checked': String(!!node.check)});

        content.push({tag: 'span', cls: ['go-tree-label'], style: node.labelStyle, html: escapeHtml(record.text)});

        const badge = me.badgeOf(node);

        // vdom text: neo escapes it
        badge !== undefined && badge !== null && badge !== '' && Number(badge) !== 0 &&
            content.push({tag: 'span', cls: ['go-tree-badge'], text: String(badge)});

        me.hasNodeMenu(node) && content.push({tag: 'i', cls: ['go-icon', 'go-row-menu'], text: 'more_vert', title: t('More options')});

        return content
    }

    /**
     * Caret, checkbox, row menu and "Show more..." clicks don't select the row
     */
    getInteractiveItemIndex(path) {
        if (path.some(node => ['go-tree-caret', 'go-check', 'go-row-menu', 'go-tree-more'].some(c => node.cls?.includes(c)))) {
            return undefined
        }

        return super.getInteractiveItemIndex(path)
    }

    /**
     * @summary Handles the clicks on "Show more...", the row menu, the caret and the checkbox
     * (checkNode() with `checkCascade`), else selects the row.
     * @param {Object} data
     */
    onClick(data) {
        let me       = this,
            caret    = data.path.find(node => node.cls?.includes('go-tree-caret')),
            check    = data.path.find(node => node.cls?.includes('go-check')),
            menuIcon = data.path.find(node => node.cls?.includes('go-row-menu')),
            itemNode = data.path.find(node => node.cls?.includes(me.itemCls)),
            id       = itemNode && me.nodeIdOf(itemNode.id);

        if (me.isMoreId(id)) {
            const parentId = id.slice(MORE.length);
            me.loadMore(parentId === '' ? null : parentId).catch(e => console.error('Tree load more', e));
            return
        }

        if (menuIcon) {
            const node = me.getNode(id);
            node && me.hasNodeMenu(node) && me.fire('menu', {node, target: menuIcon.id || itemNode.id});
            return
        }

        if (id !== undefined && id !== null && caret) {
            me.expandedIds.has(String(id)) ? me.collapse(id) : me.expand(id).catch(e => console.error('Tree expand', e));
            return
        }

        if (id !== undefined && id !== null && check) {
            const checked = !me.getNode(id)?.check;

            me.checkCascade ? me.checkNode(id, checked).catch(e => console.error('Tree check', e)) : me.setChecked(id, checked);
            return
        }

        super.onClick(data)
    }
}

export default Neo.setupClass(TreePanel);
