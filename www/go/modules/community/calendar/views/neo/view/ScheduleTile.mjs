import ListTile from '../../../../../../../views/neo/src/list/ListTile.mjs';
import {userNow} from '../../../../../../../views/neo/src/DateUtil.mjs';
import {dayNumber, format} from '../util/date.mjs';

/**
 * @summary A row of a GO.community.calendar.DayList: the ListTile slots of the list's `tile`, plus the day (weekday and date,
 * today highlighted) on the first row of a day and the calendar colour as a bar. Month headers and the empty row
 * of today are styled by their kind (go-cal-row-month, go-cal-row-empty).
 * @class GO.community.calendar.ScheduleTile
 * @extends GO.list.ListTile
 */
class ScheduleTile extends ListTile {
    static config = {
        /**
         * @member {String} className='GO.community.calendar.ScheduleTile'
         * @protected
         */
        className: 'GO.community.calendar.ScheduleTile'
    }

    /**
     * @summary Paints the ListTile slots, then the day badge, the row kind and the colour.
     * @param {Object} front vdom of the front
     * @param {Object|null} record
     */
    paintFront(front, record) {
        super.paintFront(front, record);

        const row     = record && this.list?.rowOf?.(record),
              kind    = row?.kind || 'event',
              showDay = !!row?.first,
              // built once: a recycled row only changes texts (GO.list.SwipeItem)
              badge   = front.cn[2] ??= {cls: ['go-cal-day-badge'], cn: [{tag: 'span'}, {tag: 'em'}]},
              [weekday, date] = badge.cn;

        weekday.text = showDay ? format(row.day, 'D') : '';
        date.text    = showDay ? format(row.day, 'j') : '';
        badge.cls    = ['go-cal-day-badge', showDay && dayNumber(row.day) === dayNumber(userNow()) ? 'today' : null].filter(Boolean);
        badge.removeDom = kind === 'month';

        front.cls   = ['go-swipe-front', 'go-cal-row-' + kind, row?.item?.isDeclined || row?.item?.isCancelled ? 'declined' : null].filter(Boolean);
        front.style = {'--go-cal-color': row?.item ? '#' + row.item.color : null}
    }
}

export default Neo.setupClass(ScheduleTile);
