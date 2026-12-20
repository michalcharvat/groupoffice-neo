import GridPanel     from '../../../../../views/neo/src/grid/GridPanel.mjs';
import JsonStore     from '../../../../../views/neo/src/data/JsonStore.mjs';
import {escapeHtml, sanitizeHtml} from '../../../../../views/neo/src/Format.mjs';
import {translator}  from '../../../../../views/neo/src/Translate.mjs';

const t = translator('legacy', 'summary');

/** classic: the store reloads every 3 minutes */
const RELOAD_INTERVAL = 3 * 60 * 1000;

/**
 * @summary "Announcements" portlet (GO.summary.AnnouncementsViewGrid, a GO.grid.GridPanel): the announcements the user
 * may read that are not past their "Show until" date, newest first, without a header row: the title in bold over its
 * content (classic row body preview), rows as tall as their content. Loading them marks them read
 * (summary/announcement/store with active=1), like the classic grid.
 *
 * @class GO.legacy.summary.AnnouncementsPortlet
 * @extends GO.grid.GridPanel
 */
class AnnouncementsPortlet extends GridPanel {
    static config = {
        /**
         * @member {String} className='GO.legacy.summary.AnnouncementsPortlet'
         * @protected
         */
        className: 'GO.legacy.summary.AnnouncementsPortlet',
        phoneList: false, // a table on a phone: a feed read in full (wrapped content), a tile would cut it to a line
        columns: [{
            dataField: 'title',
            text     : t('Announcements'),
            flex     : 1,
            // classic row body: the content below the title, as tall as it is
            wrapText : true,
            renderer : ({record}) => `<div><b>${escapeHtml(record.title)}</b></div>`
                + `<div class="go-announcement-content go-html-formatted">${sanitizeHtml(record.content || '')}</div>`
        }]
    }

    /**
     * @summary The grid's defaults: GO.grid.GridPanel reads autoHeight and the store from the instance config.
     * @param {Object} config
     */
    construct(config) {
        super.construct({
            cls        : ['go-announcements-portlet'],
            hideHeaders: true,
            autoHeight : true,
            emptyRow   : true,
            emptyText  : t('No announcements'),
            notifyLoadError: true,
            store      : {
                module    : JsonStore,
                url       : 'summary/announcement/store',
                baseParams: {active: 1},
                model     : {fields: ['id', 'user_name', 'due_time', 'ctime', 'mtime', 'title', 'content'].map(name => ({name}))}
            },
            ...config
        })
    }

    /**
     * @summary Loads, and again every 3 minutes (classic TaskMgr).
     */
    onConstructed() {
        super.onConstructed();

        let me = this;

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
     * @summary Reloads the announcements (the start page after "Manage announcements").
     * @returns {Promise<void>}
     */
    refresh() {
        return this.store.load().catch(() => {})
    }
}

export default Neo.setupClass(AnnouncementsPortlet);
