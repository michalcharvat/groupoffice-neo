import GridPanel    from '../../../../../../../views/neo/src/grid/GridPanel.mjs';
import {setDataAndFireLoad} from '../../../../../../../views/neo/src/data/setData.mjs';
import {escapeHtml, formatUserDateTime} from '../../../../../../../views/neo/src/Format.mjs';
import {translator} from '../../../../../../../views/neo/src/Translate.mjs';
import Window, {headerTools} from '../../../../../../../views/neo/src/Window.mjs';
import {parseDate}  from '../util/date.mjs';

const t = translator('community', 'calendar');

/**
 * @summary The exceptions of a recurring event (GOUI EventWindow.openExceptionsWindow()): changed
 * and removed occurrences, each with a button that undoes it.
 *
 *     Neo.create(ExceptionsDialog, {appName, windowId, item, overrides})
 */
class ExceptionsDialog extends Window {
    static config = {
        className   : 'GO.community.calendar.ExceptionsDialog',
        cls         : ['go-cal-exceptions-dialog'],
        modal       : true,
        headerConfig: headerTools('close'),
        title       : t('Exceptions'),
        wrapperStyle: {height: '400px', width: '400px'},
        containerConfig: {layout: {ntype: 'vbox', align: 'stretch'}},
        /** @member {CalendarItem|null} item */
        item     : null,
        /** @member {Object} overrides recurrenceId → override */
        overrides: {}
    }

    /**
     * @summary The grid of the exceptions: when, changed or removed, and an undo button.
     * @param {Object} config
     */
    construct(config) {
        super.construct(config);

        let me = this;

        me.items = [{
            module   : GridPanel,
            reference: 'grid',
            flex     : 1,
            store    : {
                keyProperty: 'id',
                model      : {keyProperty: 'id', fields: ['id', 'when', 'excluded'].map(name => ({name}))}
            },
            columns: [
                {dataField: 'when', text: t('Date'), flex: 1, renderer: ({value}) => escapeHtml(value)},
                {dataField: 'excluded', text: t('Type'), width: 120, renderer: ({value}) => escapeHtml(t(value ? 'Excluded' : 'Override'))},
                GridPanel.actionColumn({icon: 'delete', title: t('Delete'), handler: record => me.onRemove(record.id)})
            ]
        }]
    }

    /**
     * @summary Lists the exceptions once constructed.
     */
    onConstructed() {
        super.onConstructed();
        this.renderList()
    }

    /**
     * @summary Fills the grid from `overrides`.
     */
    renderList() {
        setDataAndFireLoad(this.getReference('grid').store, Object.entries(this.overrides).map(([recurrenceId, o]) => ({
            id      : recurrenceId,
            when    : formatUserDateTime(parseDate(recurrenceId)),
            excluded: !!o?.excluded
        })))
    }

    /**
     * @summary Undoes the exception of one occurrence.
     * @param {String} rid recurrence id
     */
    async onRemove(rid) {
        let me = this;

        try {
            await me.item.undoException(rid);
            const overrides = {...me.overrides};
            delete overrides[rid];
            me.overrides = overrides;
            me.isDestroyed || me.renderList()
        } catch (e) {
            // CalendarItem showed it
        }
    }
}

export default Neo.setupClass(ExceptionsDialog);
