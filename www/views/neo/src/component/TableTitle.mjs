import Component from '../../node_modules/neo.mjs/src/component/Base.mjs';
import {t}       from '../Translate.mjs';

/**
 * GOUI tabletitle(): title over a "<count> <entity>" line, in a grid toolbar. With a `store` the line
 * is its total after each load, also "0 items" (GOUI TableTitle). A GO.grid.GridPanel with
 * totalDisplay binds its store to the TableTitle of the toolbar above it.
 */
class TableTitle extends Component {
    static config = {
        className: 'GO.component.TableTitle',
        /**
         * @member {String} ntype='go-table-title'
         * @protected
         */
        ntype    : 'go-table-title',
        baseCls  : ['go-table-title'],
        /**
         * The count line: a word after the number ("tasks"), or (count) => text for languages that
         * need another word order or a singular; null for t('{count} items')
         * @member {String|Function|null} countEntityText=null
         */
        countEntityText: null,
        /**
         * The store whose total the subtitle shows after each load
         * @member {Neo.data.Store|null} store_=null
         */
        store_: null,
        /**
         * @member {String} subtitle_=''
         */
        subtitle_: '',
        /**
         * @member {String} title_=''
         */
        title_: '',
        _vdom: {cn: [
            {tag: 'h4', text: ''},
            {tag: 'small', text: ''}
        ]}
    }

    afterSetSubtitle(value) {
        this.vdom.cn[1].text = value;
        this.update()
    }

    afterSetTitle(value) {
        this.vdom.cn[0].text = value;
        this.update()
    }

    /**
     * @summary Moves the load listeners to the new store and shows its total when it has loaded.
     * @param {Neo.data.Store|null} value
     * @param {Neo.data.Store|null} oldValue
     * @protected
     */
    afterSetStore(value, oldValue) {
        const me = this;

        me.storeListeners ??= {load: me.updateCount, loadMore: me.updateCount, filter: me.updateCount, scope: me};
        // a store may outlive the title
        oldValue && !oldValue.isDestroyed && oldValue.un(me.storeListeners);
        value?.on(me.storeListeners);
        // no count of the old store; an unloaded one shows its count after its load
        value?.isLoaded ? me.updateCount() : oldValue && (me.subtitle = '')
    }

    /**
     * @summary The count line for `count` rows.
     * @param {Number} count
     * @returns {String}
     */
    getCountText(count) {
        const text = this.countEntityText;

        return typeof text === 'function' ? text(count) : text ? `${count} ${text}` : t('{count} items').replace('{count}', count)
    }

    /**
     * @summary Shows the store's total; a store loaded only in part keeps totalCount 0, its rows count then.
     * @protected
     */
    updateCount() {
        const {store} = this;

        store && !this.isDestroyed && (this.subtitle = this.getCountText(Math.max(store.totalCount || 0, store.count || 0)))
    }

    destroy(...args) {
        this.store = null;
        super.destroy(...args)
    }
}

export default Neo.setupClass(TableTitle);
