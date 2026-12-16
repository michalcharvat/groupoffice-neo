import Chips        from '../../../../../../../../views/neo/src/form/Chips.mjs';
import {translator} from '../../../../../../../../views/neo/src/Translate.mjs';
import calendarData from '../../data.mjs';

const t = translator('core', 'core');

/**
 * @summary Categories of an event (GOUI autocompletechips over CalendarCategory) on core GO.form.Chips: coloured
 * chips; offered are the categories for the event's calendar (global ones and its own) from the shared calendar data.
 *
 * Value: array of category ids.
 * @class GO.calendar.field.CategoryField
 * @extends GO.form.Chips
 */
class CategoryField extends Chips {
    static config = {
        className : 'GO.calendar.field.CategoryField',
        name      : 'categoryIds',
        colorField: 'color',
        /**
         * Categories of this calendar (and global ones) are offered
         * @member {String|null} calendarId_=null
         * @reactive
         */
        calendarId_: null
    }

    /**
     * @summary The label and the categories offered.
     * @param {Object} config
     */
    construct(config) {
        config.labelText ??= t('Categories');
        super.construct(config);
        this.afterSetCalendarId(this.calendarId)
    }

    /**
     * @summary Ids as strings, as the calendar data has them.
     * @param {Array|null} value
     * @returns {String[]}
     */
    beforeSetValue(value) {
        return super.beforeSetValue(Array.isArray(value) ? value.map(String) : [])
    }

    /**
     * @summary Every category, so each chip has its name and colour; only those of the calendar are offered.
     * @param {String|null} value
     * @param {String|null} oldValue
     */
    afterSetCalendarId(value, oldValue) {
        this.options = calendarData.categories.map(c => ({
            id     : String(c.id),
            name   : c.name,
            color  : c.color,
            enabled: !c.calendarId || !value || String(c.calendarId) === String(value)
        }))
    }
}

export default Neo.setupClass(CategoryField);
