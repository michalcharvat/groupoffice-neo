import EmptyState    from '../../../../../views/neo/src/component/EmptyState.mjs';
import TabContainer  from '../../../../../views/neo/node_modules/neo.mjs/src/tab/Container.mjs';
import client        from '../../../../../views/neo/src/jmap/Client.mjs';
import {notifyError} from '../../../../../views/neo/src/Notify.mjs';
import {translator}  from '../../../../../views/neo/src/Translate.mjs';
import RssFeedGrid   from './RssFeedGrid.mjs';

const t = translator('legacy', 'summary');

/**
 * @summary "News" portlet (classic portlet-rss-reader: an Ext.TabPanel of GO.portlets.rssFeedPortlet grids): a tab
 * per RSS feed of the user (su_rss_feeds, summary/rssFeed/store) with the feed's GO.legacy.summary.RssFeedGrid; without
 * feeds one tab that says how to add them. "Settings" manages the feeds.
 *
 * @class GO.legacy.summary.RssPortlet
 * @extends Neo.tab.Container
 */
class RssPortlet extends TabContainer {
    static config = {
        /**
         * @member {String} className='GO.legacy.summary.RssPortlet'
         * @protected
         */
        className: 'GO.legacy.summary.RssPortlet',
        cls      : ['go-rss-portlet'],
        items    : []
    }

    /**
     * @summary Loads the feeds.
     */
    onConstructed() {
        super.onConstructed();
        this.refresh()
    }

    /**
     * @summary A tab per feed, the first one active; the tabs of before are replaced.
     * @returns {Promise<void>}
     */
    async refresh() {
        let me = this;

        try {
            const {results = []} = await client.legacy('summary/rssFeed/store');

            if (me.isDestroyed) {
                return
            }

            // a new card at the same index is only shown by a change of activeIndex
            me.activeIndex = null;

            while (me.getCount()) {
                me.removeAt(0, true, true)
            }

            me.add(results.length ? results.map(feed => ({
                module: RssFeedGrid,
                header: {text: feed.title || feed.url},
                feed
            })) : [{
                module: EmptyState,
                header: {text: t('News')},
                icon  : 'rss_feed',
                text  : t('No RSS feeds have been added.<br />Click the settings button in the top right corner of this window to add feeds.').replace(/<br\s*\/?>/g, ' ')
            }]);

            me.activeIndex = 0
        } catch (e) {
            me.isDestroyed || notifyError(me, e)
        }
    }

    /**
     * @summary The feeds dialog (classic gear); a save shows the feeds again.
     */
    async openSettings() {
        let me = this;

        const {default: FeedsDialog} = await import('./FeedsDialog.mjs');

        Neo.create(FeedsDialog, {appName: me.appName, windowId: me.windowId}).on('saved', () => me.refresh())
    }
}

export default Neo.setupClass(RssPortlet);
