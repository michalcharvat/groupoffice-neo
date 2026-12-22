import Field        from '../../../../../../../../views/neo/src/form/Field.mjs';
import client       from '../../../../../../../../views/neo/src/jmap/Client.mjs';
import MenuList     from '../../../../../../../../views/neo/src/menu/List.mjs';
import {translator} from '../../../../../../../../views/neo/src/Translate.mjs';
import {escapeHtml, isLightColor} from '../../../../../../../../views/neo/src/Format.mjs';

const t = translator('community', 'calendar');

/**
 * @summary Calendars of a view (GOUI ViewWindow check list): every calendar the user can see, by name, with a coloured check
 * box; the first row checks all or none, a right click on a row offers select all, select none and deselect others.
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

    /**
     * @summary Loads every calendar the user can see, by name.
     */
    async load() {
        try {
            const {list} = await client.queryGet('Calendar', {sort: [{property: 'name'}], properties: ['id', 'name', 'color']});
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
     * @summary Every calendar is checked.
     * @returns {Boolean}
     */
    get allChecked() {
        const ids = this.value || [];

        return this.calendars.length > 0 && this.calendars.every(c => ids.includes(String(c.id)))
    }

    /**
     * @summary The "Select all" row, then one row per calendar: its coloured check box (black tick on a light colour) and name.
     * @returns {Object[]}
     */
    createControl() {
        const ids = this.value || [];

        return [{tag: 'ul', cls: ['go-cal-ids-list'], cn: [{
            tag: 'li', cls: ['go-cal-ids-row', 'go-cal-ids-all'], cn: [
                {tag: 'span', cls: ['go-check', this.allChecked ? 'go-checked' : null].filter(Boolean)},
                {tag: 'span', cls: ['go-cal-check-text'], text: t('Select all')}
            ]
        }, ...this.calendars.map(c => ({
            tag: 'li', cls: ['go-cal-ids-row'], 'data-cid': String(c.id), cn: [
                {tag: 'span', cls: ['go-check', 'go-cal-check', ids.includes(String(c.id)) ? 'go-checked' : null, isLightColor(c.color || '356772') ? 'go-dark-tick' : null].filter(Boolean), style: {color: '#' + (c.color || '356772')}},
                {tag: 'span', cls: ['go-cal-check-text'], html: escapeHtml(c.name)}
            ]
        }))]}]
    }

    /**
     * @summary Toggles the row's calendar, or all of them on the "Select all" row.
     * @param {Object} data
     */
    onRowClick(data) {
        if (data.path.some(n => n.cls?.includes('go-cal-ids-all'))) {
            // not loaded (yet): no list to choose from, the stored choice stays
            this.calendars.length && this.userChange(this.allChecked ? [] : this.calendars.map(c => String(c.id)));
            return
        }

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
                id && {text: t('Deselect others'), handler: () => me.userChange([id])}
            ].filter(Boolean)
        })
    }
}

export default Neo.setupClass(CalendarIdsField);
