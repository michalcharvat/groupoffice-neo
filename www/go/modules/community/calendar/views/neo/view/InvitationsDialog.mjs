import Container    from '../../../../../../../views/neo/node_modules/neo.mjs/src/container/Base.mjs';
import Toolbar      from '../../../../../../../views/neo/node_modules/neo.mjs/src/toolbar/Base.mjs';
import Button       from '../../../../../../../views/neo/src/button/Button.mjs';
import {translator} from '../../../../../../../views/neo/src/Translate.mjs';
import Window, {headerTools} from '../../../../../../../views/neo/src/Window.mjs';
import CalendarItem from '../CalendarItem.mjs';
import RecurrenceField from '../../../../../../../views/neo/src/form/RecurrenceField.mjs';

const t = translator('community', 'calendar');

/**
 * @summary Open invitations (GOUI Main inbox button menu): each with Accept / Maybe / Decline.
 *
 *     Neo.create(InvitationsDialog, {appName, windowId, events})
 *
 * Events: answered {}
 */
class InvitationsDialog extends Window {
    static config = {
        className   : 'GO.community.calendar.InvitationsDialog',
        cls         : ['go-cal-invitations-dialog'],
        modal       : false,
        headerConfig: headerTools('close'),
        title       : t('Invitations'),
        wrapperStyle: {maxHeight: '70vh', width: '440px'},
        containerConfig: {layout: {ntype: 'vbox', align: 'stretch'}},
        /** @member {Object[]} events CalendarEvents (filter inbox) */
        events: []
    }

    /**
     * @summary The scrolling list of the invitations.
     * @param {Object} config
     */
    construct(config) {
        super.construct(config);

        this.items = [{
            module   : Container,
            reference: 'list',
            cls      : ['go-cal-invitations'],
            flex     : 1,
            layout   : {ntype: 'vbox', align: 'stretch'},
            items    : []
        }]
    }

    /**
     * @summary Lists the invitations once constructed.
     */
    onConstructed() {
        super.onConstructed();
        this.renderList()
    }

    /**
     * @summary One row per open invitation: title, owner, date span, recurrence and the answer buttons.
     */
    renderList() {
        let me   = this,
            list = me.getReference('list');

        list.removeAll();
        list.add(me.events.map(e => {
            const item  = new CalendarItem({key: String(e.id), data: e}),
                  owner = item.owner;

            return {
                ntype: 'container',
                cls  : ['go-cal-invitation'],
                flex : 'none',
                items: [{
                    ntype: 'component',
                    vdom : {cn: [
                        {cn: [
                            {tag: 'i', style: {color: '#' + item.color}, text: '●'},
                            {tag: 'strong', text: ' ' + item.title},
                            {tag: 'br'},
                            {tag: 'small', text: owner?.name || owner?.email || t('Unknown owner')}
                        ]},
                        {tag: 'h3', text: item.compactDate},
                        item.isRecurring && e.recurrenceRule ? {tag: 'small', text: RecurrenceField.toText(e.recurrenceRule, item.start)} : null
                    ].filter(Boolean)}
                }, {
                    module: Toolbar,
                    items : [['accepted', t('Accept')], ['tentative', t('Maybe')], ['declined', t('Decline')]].map(([status, text]) => ({
                        module : Button,
                        ui     : 'secondary',
                        text,
                        handler: () => me.onAnswer(e, status)
                    }))
                }]
            }
        }))
    }

    /**
     * @summary Answers an invitation; the last one closes the dialog.
     * @param {Object} event the CalendarEvent
     * @param {String} status accepted, tentative or declined
     */
    async onAnswer(event, status) {
        let me   = this,
            item = new CalendarItem({key: String(event.id), data: event});

        try {
            await item.updateParticipation(status, () => {
                me.events = me.events.filter(e => e !== event);
                me.fire('answered', {});

                if (!me.isDestroyed) {
                    me.events.length ? me.renderList() : me.close()
                }
            })
        } catch (e) {
            CalendarItem.ui.error(e)
        }
    }
}

export default Neo.setupClass(InvitationsDialog);
