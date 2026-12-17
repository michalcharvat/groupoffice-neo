import GridPanel       from '../../grid/GridPanel.mjs';
import ColumnRenderers from '../../grid/ColumnRenderers.mjs';
import Store           from '../../../node_modules/neo.mjs/src/data/Store.mjs';
import Page, {code, h3, p} from './Page.mjs';
import {age, duration, formatNumber, textToHtml, timeRemaining, userFormat, valuta} from '../../Format.mjs';
import {t} from '../../Translate.mjs';

const now  = Date.now(),
      DATA = [
          {id: 1, createdAt: new Date(now - 3600e3).toISOString(), smart: new Date(now - 3600e3).toISOString(), dueDate: '2026-03-04', amount: 1234567.891,
              price: 1500, enabled: 1, expires: '2000-01-01T00:00:00Z', minutes: 90, country: 'NL', note: 'A long note that is cut at a word'},
          {id: 2, createdAt: new Date(now - 40 * 86400e3).toISOString(), smart: new Date(now - 40 * 86400e3).toISOString(), dueDate: '2025-12-31', amount: -0.5,
              price: 9.99, enabled: 0, expires: new Date(now + 86400e3).toISOString(), minutes: 5, country: 'cz', note: 'Short'},
          {id: 3, createdAt: null, smart: null, dueDate: null, amount: null, price: null, enabled: 2, expires: null, minutes: null, country: 'ZZ', note: ''}
      ];

/**
 * @summary Dev demo: the GO formats in the user's settings (go.util.Format, go.grid.DateColumn / NumberColumn /
 * ValutaColumn, go.grid.ColumnRenderers, go.util.textToHtml). Change the separators, currency or "Short date in
 * lists" in My account → Look & feel to see them follow.
 */
class FormatDemo extends Page {
    static config = {
        className: 'GO.dev.demo.Format',
        heading  : t('Format')
    }

    /**
     * @summary The items of the page.
     */
    pageItems() {
        return [
            p(t('Numbers, amounts and dates follow the user\'s settings (My account → Look & feel).')),
            code([
                `userFormat      ${JSON.stringify(userFormat)}`,
                `formatNumber(1234567.891)  ${formatNumber(1234567.891)}`,
                `valuta(1500)         ${valuta(1500)}`,
                `duration(5400)       ${duration(5400)}`,
                `timeRemaining(3900)  ${timeRemaining(3900)}`,
                `age('1990-06-15')    ${age('1990-06-15')}`
            ].join('\n')),
            h3('textToHtml()'),
            p({html: textToHtml('Plain <b>text</b> with https://www.group-office.com and info@example.com,\non two lines.')}),
            h3(t('Columns')),
            {
                module : GridPanel,
                cls    : ['go-card'],
                style  : {margin: 0},
                height : 220,
                store  : {module: Store, data: DATA, model: {keyProperty: 'id', fields: Object.keys(DATA[0]).map(name => ({name}))}},
                columns: [
                    {dataField: 'createdAt', text: 'datecolumn', type: 'datecolumn'},
                    {dataField: 'dueDate', text: 'dateOnly', type: 'datecolumn', dateOnly: true},
                    // GOUI datecolumn: smart date without the time, the full date-time as title, '-' when empty
                    {dataField: 'smart', text: 'smartDate', type: 'datecolumn', smartDate: true, emptyText: '-'},
                    {dataField: 'amount', text: 'numbercolumn', type: 'numbercolumn', width: 140},
                    {dataField: 'price', text: 'valutacolumn', type: 'valutacolumn', width: 120},
                    {dataField: 'enabled', text: 'coloredYesNo', width: 110, renderer: ColumnRenderers.coloredYesNo},
                    {dataField: 'expires', text: 'dateExpired', width: 100, renderer: ColumnRenderers.dateExpired},
                    {dataField: 'minutes', text: 'duration', width: 90, renderer: ColumnRenderers.duration},
                    {dataField: 'country', text: 'countryCode', width: 130, renderer: ColumnRenderers.countryCode},
                    {dataField: 'note', text: 'Text', maxLength: 14, renderer: ColumnRenderers.Text}
                ]
            }
        ]
    }
}

export default Neo.setupClass(FormatDemo);
