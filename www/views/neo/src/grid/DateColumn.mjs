import Column from './Column.mjs';
import {escapeHtml, formatDate, formatNumber, formatUserDateTime, smartDateTime, userFormat, valuta} from '../Format.mjs';
import {parseYmd} from '../DateUtil.mjs';

/**
 * @summary go.grid.DateColumn: a date or date-time in the user's format, right aligned.
 * @description `type: 'datecolumn'` in GO.grid.GridPanel. `dateOnly: true` shows a "Y-m-d" value as a date; otherwise
 * the value is an instant shown in the user's time zone, short ("Today 10:00", GO.Format smartDateTime) with the
 * full date-time as its title when `shortDate` is true, the full one otherwise. `shortDate: null` follows the user's
 * setting "Short date in lists". `smartDate: true` is GOUI's `datecolumn`: the smart date without the time ("Today",
 * "Monday", "17 Dec") with the full date (-time) as its title; GOUI ports also set `emptyText: '-'`. A column with its
 * own `renderer` keeps it.
 * @class GO.grid.DateColumn
 * @extends GO.grid.Column
 */
class DateColumn extends Column {
    static config = {
        className: 'GO.grid.DateColumn',
        cellAlign: 'right',
        /**
         * The value is a date ("Y-m-d"), not a date-time
         * @member {Boolean} dateOnly=false
         */
        dateOnly: false,
        /**
         * True: smart short date-time, false: the full one, null: the user's "Short date in lists"
         * @member {Boolean|null} shortDate=null
         */
        shortDate: null,
        /**
         * Smart date without the time, the full value as title (GOUI datecolumn)
         * @member {Boolean} smartDate=false
         */
        smartDate: false,
        /**
         * Shown for an empty value (GOUI datecolumn / datetimecolumn: '-')
         * @member {String} emptyText=''
         */
        emptyText: ''
    }

    /**
     * @summary Header defaults GO.grid.GridPanel.visibleColumns() puts under the config (ExtJS sets them in the
     * constructor): right aligned, 128dp for a date or short date-time, 190dp for a full one (GOUI DateColumn, DateTimeColumn).
     * @param {Object} config
     * @returns {Object}
     */
    static columnDefaults(config) {
        const short = config.shortDate ?? userFormat.shortDateInList;
        return {cellAlign: 'right', width: config.dateOnly || config.smartDate || short ? 128 : 190}
    }

    /**
     * @summary The date (dateOnly) or date-time in the user's format, emptyText when empty.
     * @param {Object} data
     * @param {GO.grid.DateColumn} data.column
     * @param {*} data.value
     * @returns {String}
     */
    cellRenderer({column, value}) {
        if (!value) {
            return escapeHtml(column.emptyText || '')
        }

        if (column.smartDate) {
            const date  = column.dateOnly ? parseYmd(value) : null,
                  title = column.dateOnly ? (date ? formatDate(date, userFormat.dateFormat) : '') : formatUserDateTime(value),
                  // a "Y-m-d" as a floating wall time: no time zone shift of the day
                  smart = column.dateOnly ? (date ? smartDateTime(formatDate(date, 'Y-m-d') + ' 00:00', false) : '') : smartDateTime(value, false);

            return smart ? `<span title="${escapeHtml(title)}">${escapeHtml(smart)}</span>` : ''
        }

        if (column.dateOnly) {
            const date = parseYmd(value);
            return date ? escapeHtml(formatDate(date, userFormat.dateFormat)) : ''
        }

        const full = formatUserDateTime(value);

        return (column.shortDate ?? userFormat.shortDateInList)
            ? `<span title="${escapeHtml(full)}">${escapeHtml(smartDateTime(value))}</span>`
            : escapeHtml(full)
    }
}

/**
 * @summary go.grid.NumberColumn: a number with the user's separators and `decimals` (2), right aligned.
 * `type: 'numbercolumn'` in GO.grid.GridPanel.
 * @class GO.grid.NumberColumn
 * @extends GO.grid.Column
 */
class NumberColumn extends Column {
    static config = {
        className: 'GO.grid.NumberColumn',
        cellAlign: 'right',
        /**
         * @member {Number} decimals=2
         */
        decimals: 2
    }

    /**
     * @summary Header defaults: right aligned (see DateColumn.columnDefaults()).
     * @returns {Object}
     */
    static columnDefaults() {
        return {cellAlign: 'right'}
    }

    /**
     * @summary The number with the user's separators and the column's decimals, '' when empty.
     * @param {Object} data
     * @param {GO.grid.NumberColumn} data.column
     * @param {*} data.value
     * @returns {String}
     */
    cellRenderer({column, value}) {
        return value == null || value === '' ? '' : escapeHtml(formatNumber(value, column.decimals) || String(value))
    }
}

/**
 * @summary go.grid.ValutaColumn: an amount with the user's currency and separators, right aligned.
 * `type: 'valutacolumn'` in GO.grid.GridPanel.
 * @class GO.grid.ValutaColumn
 * @extends GO.grid.NumberColumn
 */
class ValutaColumn extends NumberColumn {
    static config = {
        className: 'GO.grid.ValutaColumn'
    }

    /**
     * @summary The amount with the user's currency and separators, '' when empty.
     * @param {Object} data
     * @param {GO.grid.ValutaColumn} data.column
     * @param {*} data.value
     * @returns {String}
     */
    cellRenderer({column, value}) {
        return value == null || value === '' ? '' : escapeHtml(valuta(value, column.decimals) || String(value))
    }
}

const number_ = Neo.setupClass(NumberColumn),
      valuta_ = Neo.setupClass(ValutaColumn);

export {number_ as NumberColumn, valuta_ as ValutaColumn};
export default Neo.setupClass(DateColumn);
