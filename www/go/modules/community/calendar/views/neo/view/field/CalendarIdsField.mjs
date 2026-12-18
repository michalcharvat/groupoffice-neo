import Field        from '../../../../../../../../views/neo/src/form/Field.mjs';
import client       from '../../../../../../../../views/neo/src/jmap/Client.mjs';
import MenuList     from '../../../../../../../../views/neo/src/menu/List.mjs';
import {translator} from '../../../../../../../../views/neo/src/Translate.mjs';
import {escapeHtml, isLightColor} from '../../../../../../../../views/neo/src/Format.mjs';

const t = translator('community', 'calendar');

/**
 * Calendars of a view (GOUI ViewWindow check list): every calendar the user can see with
 * a coloured check box, a right click on a row offers select all, select none and deselect others.
 * Value: array of calendar ids.
 */
class CalendarIdsField extends Field {
    static config = {
        className: 'GO.community.calendar.field.CalendarIdsField',
        baseCls  : ['go-field', 'go-cal-ids']
    }

    /** @member {Object[]} calendars */
    calendars = []

    construct(config) {
        super.construct(config);
        this.addDomListeners([
            {click      : this.onRowClick,       delegate: '.go-cal-ids-row', scope: this},
            {contextmenu: this.onRowContextMenu, delegate: '.go-cal-ids-row', scope: this}
        ]);
        Neo.main.DomEvents.registerPreventDefaultTargets({name: 'contextmenu', cls: ['go-cal-ids-row'], windowId: this.windowId});
        this.load()
    }

    async load() {
        try {
            const {list} = await client.queryGet('Calendar', {sort: [{property: 'sortOrder'}, {property: 'name'}], properties: ['id', 'name', 'color']});
            this.calendars = list;
            this.isDestroyed || this.renderControl()
        } catch (e) {
            console.error(e)
        }
    }

    beforeSetValue(value) {
        return Array.isArray(value) ? value.map(String) : []
    }

    /**
     * @summary One row per calendar: its coloured check box (black tick on a light colour) and name.
     * @returns {Object[]}
     */
    createControl() {
        const ids = this.value || [];

        return [{tag: 'ul', cls: ['go-cal-ids-list'], cn: this.calendars.map(c => ({
            tag: 'li', cls: ['go-cal-ids-row'], 'data-cid': String(c.id), cn: [
                {tag: 'span', cls: ['go-check', 'go-cal-check', ids.includes(String(c.id)) ? 'go-checked' : null, isLightColor(c.color || '356772') ? 'go-dark-tick' : null].filter(Boolean), style: {color: '#' + (c.color || '356772')}},
                {tag: 'span', cls: ['go-cal-check-text'], html: escapeHtml(c.name)}
            ]
        }))}]
    }

    onRowClick(data) {
        const id  = data.path.find(n => n.data?.cid)?.data.cid,
              ids = this.value || [];

        id && this.userChange(ids.includes(id) ? ids.filter(v => v !== id) : [...ids, id])
    }

    /**
     * @summary GOUI ViewWindow: Select all, Select none, Deselect others (keeps the row's calendar).
     */
    onRowContextMenu(data) {
        let me = this;
        const id = data.path.find(n => n.data?.cid)?.data.cid;

        MenuList.showAt({
            appName : me.appName,
            windowId: me.windowId,
            target  : {x: data.clientX, y: data.clientY, width: 1, height: 1},
            align   : {edgeAlign: 't0-t0', offset: [0, 0]},
            items   : [
                {text: t('Select all'), handler: () => me.userChange(me.calendars.map(c => String(c.id)))},
                {text: t('Select none'), handler: () => me.userChange([])},
                {text: t('Deselect others'), handler: () => id && me.userChange([id])}
            ]
        })
    }
}

export default Neo.setupClass(CalendarIdsField);
