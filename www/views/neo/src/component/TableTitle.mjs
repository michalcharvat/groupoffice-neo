import Component from '../../node_modules/neo.mjs/src/component/Base.mjs';
import {t}       from '../Translate.mjs';

/**
 * GOUI tabletitle(): title over a "<count> <entity>" line, in a grid toolbar. With a `store` the line is
 * "<totalCount> <countEntityText>" after each load and filter, also at 0 (GOUI TableTitle). A GO.grid.GridPanel
 * with totalDisplay binds its store to the title of its toolbar.
 */
class TableTitle extends Component {
    static config = {
        className: 'GO.component.TableTitle',
        ntype    : 'go-table-title',
        baseCls  : ['go-table-title'],
        /**
         * The text after the count, or (count) => text for languages that need another word order or a singular
         * @member {String|Function} countEntityText=t('items')
         */
        countEntityText: t('items'),
        /**
         * Store whose total the subtitle shows; null: set subtitle yourself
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

    /**
     * @summary Moves the load listeners to the new store and shows its count once loaded.
     * @param {Neo.data.Store|null} value
     * @param {Neo.data.Store|null} oldValue
     */
    afterSetStore(value, oldValue) {
        const me = this;

        me.storeListeners ??= {load: me.updateCount, loadMore: me.updateCount, filter: me.updateCount, scope: me};
        oldValue && !oldValue.isDestroyed && oldValue.un(me.storeListeners);
        value?.on(me.storeListeners);
        // no count of the previous store
        value?.isLoaded ? me.updateCount() : oldValue && (me.subtitle = '')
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
     * @summary Removes the store listeners.
     * @param {...*} args
     */
    destroy(...args) {
        this.store = null;
        super.destroy(...args)
    }

    /**
     * @summary The count line for `count` rows.
     * @param {Number} count
     * @returns {String}
     */
    getCountText(count) {
        const text = this.countEntityText;

        return typeof text === 'function' ? text(count) : `${count} ${text}`
    }

    /**
     * @summary "<totalCount> <countEntityText>", at least the loaded rows (a plain store keeps totalCount 0).
     */
    updateCount() {
        const {store} = this;

        store && !this.isDestroyed && (this.subtitle = this.getCountText(Math.max(store.totalCount || 0, store.count || 0)))
    }
}

export default Neo.setupClass(TableTitle);
