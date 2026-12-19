import client    from '../jmap/Client.mjs';
import GridPanel from '../grid/GridPanel.mjs';
import Card      from './Card.mjs';
import LogEntryGrid from './LogEntryGrid.mjs';
import {t} from '../Translate.mjs';

// GOUI LogEntryGrid in HistoryDetailPanel: grid rows, at most 40rem high
const MAX_HEIGHT = '40rem';

/**
 * "History" of an entity: community/history LogEntry rows in a grid, like GOUI's
 * HistoryDetailPanel with LogEntryGrid(forDetail): user, changes, action, date, IP,
 * request id; newest first, more rows load when scrolled to the end, push reloads.
 */
class HistoryPanel extends Card {
    static config = {
        className: 'GO.detail.HistoryPanel',
        cls      : ['go-history-panel'],
        title    : t('History'),
        stateId  : 'history-detail',
        capability: 'go:community:history'
        // no `watch`: the grid's JmapStore reloads on LogEntry changes itself
    }

    /**
     * @summary The grid of history entries of the card.
     */
    createBody() {
        return [{
            module   : LogEntryGrid,
            reference: 'grid',
            forDetail: true,
            cls      : ['go-history-grid'],
            hidden   : true,
            height   : GridPanel.CHROME_HEIGHT, // sized to the rows on load
            style    : {maxHeight: MAX_HEIGHT}
        }, {
            ntype    : 'component',
            reference: 'empty',
            cls      : ['go-empty'],
            hidden   : true,
            text     : t('No items to display')
        }]
    }

    onConstructed() {
        super.onConstructed();

        let me    = this,
            grid  = me.getReference('grid'),
            store = grid.store;

        store.on({
            load     : me.onStoreLoad,
            loadMore : me.onStoreLoad,
            loadError: ({error}) => me.showError(error),
            scope    : me
        });

        // GOUI reloads the history with its entity: a change of the shown entity's type
        // writes a log entry in the same request (LogEntry itself may not be pushed)
        me.removeEntityListener = client.on('stateChange', ({changed}) => {
            me.current && store.isLoaded && changed.includes(me.current.entity) && store.load({keepCount: true}).catch(() => {})
        });

    }

    destroy(...args) {
        // the grid destroys its LogEntry store
        this.removeEntityListener?.();
        super.destroy(...args)
    }

    /**
     * Card.reload() (setEntity): the store queries the shown entity
     */
    reload() {
        let me        = this,
            {current} = me;

        if (!current) {
            me.clearData();
            return
        }

        client.watch([current.entity]);

        me.getReference('grid').store
            .setFilter({entity: current.entity, entityId: current.entityId})
            .catch(() => {}) // loadError shows it
    }

    clearData() {
        let me   = this,
            grid = me.getReference('grid');

        grid.hidden = true;
        me.getReference('empty').hidden = true;
        // not loaded: a push does not query the item shown before (an empty store reloads also while hidden)
        grid.store.emptyScope()
    }

    /**
     * @summary Rows arrived: sizes the grid to them (CSS caps it at MAX_HEIGHT, then it scrolls).
     */
    onStoreLoad() {
        let me    = this,
            grid  = me.getReference('grid'),
            empty = me.getReference('empty'),
            store = grid.store,
            count = store.getCount();

        if (me.isDestroyed || !me.current) {
            return
        }

        grid.hidden  = !count;
        grid.fitToRows(Math.max(count, 1));
        empty.text   = t('No items to display');
        empty.hidden = !!count;
    }

    showError(e) {
        let me    = this,
            empty = me.getReference('empty');

        // the history module may be off or not allowed: show why instead of the grid
        me.getReference('grid').hidden = true;
        empty.text   = e?.message || String(e);
        empty.hidden = false
    }
}

export default Neo.setupClass(HistoryPanel);
