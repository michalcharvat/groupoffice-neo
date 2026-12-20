import GridPanel     from '../../../../../views/neo/src/grid/GridPanel.mjs';
import {setDataAndFireLoad} from '../../../../../views/neo/src/data/setData.mjs';
import {escapeHtml, formatUserDateTime, sanitizeHtml, smartDateTime} from '../../../../../views/neo/src/Format.mjs';
import client        from '../../../../../views/neo/src/jmap/Client.mjs';
import {notifyError} from '../../../../../views/neo/src/Notify.mjs';
import {t as coreT}  from '../../../../../views/neo/src/Translate.mjs';
import {withMask}    from '../../../../../views/neo/src/util/withMask.mjs';
import {parseFeed}   from '../rss.mjs';

/** classic: a feed reloads every 30 minutes */
const RELOAD_INTERVAL = 30 * 60 * 1000;

/**
 * @summary A feed's link when it is a web address: a "javascript:" link of a feed must not run in GroupOffice.
 * @param {String|null} url
 * @returns {String|null}
 */
export const webLink = url => url && /^https?:\/\//i.test(url.trim()) ? url.trim() : null;

/**
 * @summary The items of one RSS feed (GO.portlets.rssFeedPortlet, a GO.grid.GridPanel): title, author (hidden) and
 * date, newest first; with the feed's "summary" the item's text below its title (classic row body preview). A double
 * click opens the item's page; links in the text open in a new tab (sanitizeHtml()). The server fetches the feed
 * (summary/rssFeed/proxy, only public addresses).
 *
 *     {module: RssFeedGrid, feed: {id, title, url, summary}}
 *
 * @class GO.legacy.summary.RssFeedGrid
 * @extends GO.grid.GridPanel
 */
class RssFeedGrid extends GridPanel {
    static config = {
        /**
         * @member {String} className='GO.legacy.summary.RssFeedGrid'
         * @protected
         */
        className: 'GO.legacy.summary.RssFeedGrid',
        phoneList: false, // a table on a phone: a feed read in full ("Show summary" wraps the preview), a tile cuts it
        autoExpandColumn: 'title',
        /**
         * su_rss_feeds row {id, title, url, summary}
         * @member {Object|null} feed=null
         */
        feed: null
    }

    /**
     * @summary The grid's defaults: the columns depend on the feed's summary setting.
     * @param {Object} config
     */
    construct(config) {
        const preview = !!Number(config.feed?.summary);

        super.construct({
            cls       : ['go-rss-feed-grid'],
            autoHeight: true,
            emptyRow  : true,
            emptyText : coreT('No items to display'),
            columns   : [{
                dataField: 'title',
                text     : coreT('Title'),
                // the preview makes rows as tall as their text
                wrapText : preview,
                renderer : ({record}) => `<b>${escapeHtml(record.title)}</b>`
                    + (preview && record.description ? `<div class="go-hint go-html-formatted">${sanitizeHtml(record.description)}</div>` : '')
            }, {
                dataField: 'author',
                text     : coreT('Author'),
                width    : 100,
                hidden   : true,
                // a cell is innerHTML, the author comes from the feed
                renderer : ({value}) => value ? escapeHtml(value) : ''
            }, {
                dataField: 'date',
                text     : coreT('Date'),
                width    : 150,
                cellAlign: 'right',
                // an instant: as epoch ms the formatters show it in the user's time zone (a Date counts as wall time)
                renderer : ({value}) => value ? `<span title="${escapeHtml(formatUserDateTime(+value))}">${escapeHtml(smartDateTime(+value))}</span>` : ''
            }],
            store: {
                keyProperty: 'id',
                sorters    : [{property: 'date', direction: 'DESC'}],
                model      : {fields: [{name: 'id', type: 'String'}, {name: 'title'}, {name: 'author'}, {name: 'date'}, {name: 'link'}, {name: 'description'}]}
            },
            ...config
        })
    }

    /**
     * @summary Opens items, loads, and again every 30 minutes.
     */
    onConstructed() {
        super.onConstructed();

        let me = this;

        me.on('rowDoubleClick', ({record}) => me.openLink(record?.link));
        me.timer = setInterval(() => me.refresh(), RELOAD_INTERVAL);
        me.refresh()
    }

    /**
     * @summary Stops the timer.
     * @param {...*} args
     */
    destroy(...args) {
        clearInterval(this.timer);
        super.destroy(...args)
    }

    /**
     * @summary Fetches the feed and shows its items.
     * @returns {Promise<void>}
     */
    async refresh() {
        let me = this;

        try {
            // ExtJS rssFeedPortlet loadMask
            const {items} = parseFeed(await withMask(me, coreT('Loading...'), () => client.legacyText('summary/rssFeed/proxy', {feed: me.feed.url})));

            me.isDestroyed || setDataAndFireLoad(me.store, items.map((item, i) => ({...item, id: String(i)})))
        } catch (e) {
            me.isDestroyed || notifyError(me, e)
        }
    }

    /**
     * @summary Opens a web link of the feed in a new tab.
     * @param {String|null} url
     */
    openLink(url) {
        const link = webLink(url);

        link && Neo.Main.windowOpen({url: link, windowId: this.windowId, windowName: '_blank', windowFeatures: 'noopener,noreferrer'})
    }
}

export default Neo.setupClass(RssFeedGrid);
