import GridPanel     from '../../../../../views/neo/src/grid/GridPanel.mjs';
import JsonStore     from '../../../../../views/neo/src/data/JsonStore.mjs';
import {escapeHtml}  from '../../../../../views/neo/src/Format.mjs';
import client        from '../../../../../views/neo/src/jmap/Client.mjs';
import {resolveRoute} from '../../../../../views/neo/src/links/linkTypes.mjs';
import {notifyError} from '../../../../../views/neo/src/Notify.mjs';
import {t as coreT, fmt, translator} from '../../../../../views/neo/src/Translate.mjs';
import EntitySelectDialog from '../../../../../views/neo/src/form/multiselect/Window.mjs';

const t = translator('legacy', 'summary');

/** classic: the store reloads every 15 minutes */
const RELOAD_INTERVAL = 15 * 60 * 1000;

/**
 * @summary The time of an event row: "-" for an all-day event (classic), else HH:mm of the wall time the server sends.
 * @param {Object} record
 * @returns {String}
 */
const timeOf = record => record.showWithoutTime ? '-' : String(record.start || '').slice(11, 16);

/**
 * @summary "Appointments" portlet (`www/modules/summary/CalendarPortlet.js`, an Ext.grid.GridPanel): the events of today and tomorrow
 * in the calendars chosen with "Settings" (su_visible_calendars; summary/calendar/portletGrid expands recurring
 * events), grouped by day ("Today (2 items)"), time, name and calendar, no header row. A click opens the event.
 *
 * @class GO.legacy.summary.CalendarPortlet
 * @extends GO.grid.GridPanel
 */
class CalendarPortlet extends GridPanel {
    static config = {
        /**
         * @member {String} className='GO.legacy.summary.CalendarPortlet'
         * @protected
         */
        className: 'GO.legacy.summary.CalendarPortlet',
        autoExpandColumn: 'title',
        columns: [{
            dataField: 'start',
            text     : coreT('Time'),
            width    : 100,
            cellAlign: 'right',
            renderer : ({record}) => escapeHtml(timeOf(record))
        }, {
            dataField: 'title',
            text     : coreT('Name'),
            // classic: the details as the row's tooltip
            renderer : ({record}) => `<span title="${escapeHtml(CalendarPortlet.details(record))}">${escapeHtml(record.title)}</span>`
        }, {
            dataField: 'calendar',
            text     : coreT('Calendar'),
            width    : 140
        }]
    }

    /**
     * @summary The grid's defaults: GO.grid.GridPanel reads groupBy, autoHeight and the store from the instance config.
     * @param {Object} config
     */
    construct(config) {
        super.construct({
            cls        : ['go-calendar-portlet'],
            // the time as the Time column shows it (a date only for another day), not the tile's own date format
            phoneList  : {tile: record => ({title: record.title, subtitle: record.calendar, trailing: timeOf(record)})},
            hideHeaders: true,
            autoHeight : true,
            emptyRow   : true,
            emptyText  : t('No appointments'),
            // classic GroupingView: a header per day with its count, the day column hidden
            groupBy      : 'day',
            groupRenderer: ({value, records}) => escapeHtml(`${value} (${fmt(coreT('{count} items'), {count: records.length})})`),
            notifyLoadError: true,
            store      : {
                module    : JsonStore,
                url       : 'summary/calendar/portletGrid',
                pageSize  : 0,
                scrollLoad: false,
                // the occurrences of a recurring event share its id: a row per start (the controller's own key)
                keyProperty: 'key',
                toRecord  : row => ({...row, key: row.start + '-' + row.id}),
                // the server sends today, then tomorrow; the sorter only marks the groups
                sorters   : [{property: 'day', direction: 'ASC'}],
                model     : {fields: ['key', 'id', 'eventId', 'title', 'start', 'end', 'duration', 'description', 'location',
                    'createdAt', 'showWithoutTime', 'calendar', 'day', 'contact_id'].map(name => ({name}))}
            },
            ...config
        })
    }

    /**
     * @summary Opens the clicked event, reloads after event changes and every 15 minutes, loads.
     */
    onConstructed() {
        super.onConstructed();

        let me = this;

        me.on('rowClick', ({record}) => me.openRecord(record));
        me.removeStateListener = client.on('stateChange', ({changed}) => changed?.includes('CalendarEvent') && me.refresh());
        client.watch(['CalendarEvent']);
        me.timer = setInterval(() => me.refresh(), RELOAD_INTERVAL);
        me.refresh()
    }

    /**
     * @summary Stops the push listener and the timer.
     * @param {...*} args
     */
    destroy(...args) {
        clearInterval(this.timer);
        this.removeStateListener?.();
        super.destroy(...args)
    }

    /**
     * @summary The classic tooltip of an event as plain text: start, end, calendar, location and description.
     * @param {Object} record
     * @returns {String}
     */
    static details(record) {
        return [
            coreT('Start') + ': ' + (record.showWithoutTime ? coreT('All day') : String(record.start || '').replace('T', ' ').slice(0, 16)),
            coreT('End') + ': ' + String(record.end || '').replace('T', ' ').slice(0, 16),
            record.duration && coreT('Duration') + ': ' + record.duration,
            record.calendar && coreT('Calendar') + ': ' + record.calendar,
            record.location && coreT('Location') + ': ' + record.location,
            record.description && '\n' + record.description
        ].filter(Boolean).join('\n')
    }

    /**
     * @summary Reloads the events (the start page after a change, the timer, a push).
     * @returns {Promise<void>}
     */
    refresh() {
        // shown by the grid's empty state, a push or the timer tries again
        return this.store.load().catch(() => {})
    }

    /**
     * @summary Opens an event row in the calendar, a birthday row (contact_id) as the contact (classic rowclick).
     * @param {Object|null} record
     */
    openRecord(record) {
        const route = record && (record.contact_id ? resolveRoute('Contact', record.contact_id) : resolveRoute('CalendarEvent', record.id));

        route && Neo.Main.setRoute({value: route, windowId: this.windowId})
    }

    /**
     * @summary Opens the dialog that picks the calendars of the portlet (classic gear: "Visible calendars").
     */
    async openSettings() {
        let me = this;

        try {
            const {results = []} = await client.legacy('summary/calendar/selectedStore', {limit: 1000}),
                  current = results.map(r => String(r.id ?? r.calendar_id));

            const ids = await EntitySelectDialog.ask({
                appName   : me.appName,
                windowId  : me.windowId,
                title     : t('Visible calendars'),
                entity    : 'Calendar',
                jmapFilter: {isSubscribed: true},
                value     : current
            });

            if (!ids) {
                return
            }

            const add    = ids.filter(id => !current.includes(String(id))),
                  remove = current.filter(id => !ids.map(String).includes(id));

            if (add.length || remove.length) {
                await client.legacy('summary/calendar/selectedStore', {
                    add        : JSON.stringify(add.map(Number)),
                    delete_keys: JSON.stringify(remove.map(Number)),
                    limit      : 1000
                });
                me.refresh()
            }
        } catch (e) {
            notifyError(me, e)
        }
    }
}

export default Neo.setupClass(CalendarPortlet);
