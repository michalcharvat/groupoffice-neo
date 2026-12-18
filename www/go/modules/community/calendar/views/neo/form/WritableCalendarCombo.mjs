import LocalCombo    from '../../../../../../../views/neo/src/form/LocalCombo.mjs';
import {translator}  from '../../../../../../../views/neo/src/Translate.mjs';
import calendarData  from '../data.mjs';

const t = translator('community', 'calendar');

/**
 * @summary Pick the calendar of an event (GOUI `select` over `writeableCalendarStore`): the subscribed calendars the
 * user may add events to, in their sort order.
 *
 * The options come from `calendarData.writableCalendars` each time a value is set, not from a JMAP query: the
 * server has no filter that leaves out webcal calendars (read only, `mayWriteOwn` false). The event's own calendar
 * is added when the user may not add to it, so an existing event shows it.
 *
 *     {module: WritableCalendarCombo, reference: 'calendarField', width: 200}
 *
 * Value: the calendar id as string.
 *
 * @class GO.community.calendar.form.WritableCalendarCombo
 * @extends GO.form.LocalCombo
 */
class WritableCalendarCombo extends LocalCombo {
    static config = {
        /**
         * @member {String} className='GO.community.calendar.form.WritableCalendarCombo'
         * @protected
         */
        className    : 'GO.community.calendar.form.WritableCalendarCombo',
        name         : 'calendarId',
        labelText    : t('Calendar'),
        labelPosition: 'inline',
        required     : true,
        displayField : 'name',
        valueField   : 'id'
    }

    /**
     * @summary The options of the calendars the user may add to.
     * @param {Object} config
     */
    construct(config) {
        super.construct({store: {keyProperty: 'id', data: WritableCalendarCombo.options()}, ...config})
    }

    /**
     * @summary The writable calendars as options, plus the calendar `id` when it is not one of them.
     * @param {Number|String|null} [id]
     * @returns {Object[]} [{id, name}]
     */
    static options(id = null) {
        const list = calendarData.writableCalendars.map(c => ({id: String(c.id), name: c.name}));

        id = id === null || id === undefined || id === '' ? null : String(id);
        id && !list.some(c => c.id === id) && list.push({id, name: calendarData.getCalendar(id)?.name || t('Calendar')});

        return list
    }

    /**
     * @summary Refreshes the options from calendarData, so the value's calendar is one of them.
     * @param {Number|Object|String|null} value
     * @param {Number|Object|String|null} oldValue
     * @returns {Object|null}
     * @protected
     */
    beforeSetValue(value, oldValue) {
        if (this.store && value !== null && value !== undefined && typeof value !== 'object') {
            this.store.data = WritableCalendarCombo.options(value)
        }

        return super.beforeSetValue(value, oldValue)
    }
}

export default Neo.setupClass(WritableCalendarCombo);
