import ComboBox     from '../../../../../../../views/neo/src/form/ComboBox.mjs';
import {translator} from '../../../../../../../views/neo/src/Translate.mjs';

const t = translator('community', 'calendar');

/**
 * @summary Pick a Calendar of GroupOffice (no calendars of a DAV account), in the users' sort order.
 *
 * Narrow it with `jmapFilter`, keeping `davaccountId: null`:
 *
 *     {module: CalendarCombo, name: 'defaultCalendarId'}
 *     {module: CalendarCombo, jmapFilter: {davaccountId: null, isResource: false, permissionLevel: LEVEL_WRITE}}
 *
 * @class GO.community.calendar.form.CalendarCombo
 * @extends GO.form.ComboBox
 */
class CalendarCombo extends ComboBox {
    static config = {
        /**
         * @member {String} className='GO.community.calendar.form.CalendarCombo'
         * @protected
         */
        className    : 'GO.community.calendar.form.CalendarCombo',
        entity       : 'Calendar',
        name         : 'calendarId',
        labelText    : t('Calendar'),
        labelPosition: 'inline',
        properties   : ['id', 'name'],
        jmapFilter   : {davaccountId: null},
        jmapSort     : [{property: 'sortOrder'}, {property: 'name'}]
    }
}

export default Neo.setupClass(CalendarCombo);
