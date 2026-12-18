import AutocompleteField from '../../../../../../../../views/neo/src/form/AutocompleteField.mjs';
import GridField    from '../../../../../../../../views/neo/src/form/GridField.mjs';
import {escapeHtml} from '../../../../../../../../views/neo/src/Format.mjs';
import GridPanel    from '../../../../../../../../views/neo/src/grid/GridPanel.mjs';
import client       from '../../../../../../../../views/neo/src/jmap/Client.mjs';
import MenuList     from '../../../../../../../../views/neo/src/menu/List.mjs';
import {translator} from '../../../../../../../../views/neo/src/Translate.mjs';
import {participantStatusIcon} from '../../CalendarItem.mjs';

const t = translator('community', 'calendar');

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * @summary Participants of an event (GOUI ParticipantField) on core GO.form.GridField: a GO.form.AutocompleteField
 * that suggests users, contacts and resources (Principal) and takes a typed e-mail address, its "Add attendees"
 * button (GO.view.RecipientPicker), and a table of the participants with their status and a ⋮ (optional, remove,
 * write e-mail).
 *
 * Value: CalendarEvent.participants, {principalId|email: Participant}; each row keeps its participant whole.
 *
 * Events: beforeAdd {principal, empty}, change {value}, writeEmail {email}
 * @class GO.community.calendar.field.ParticipantField
 * @extends GO.form.GridField
 */
class ParticipantField extends GridField {
    static config = {
        className: 'GO.community.calendar.field.ParticipantField',
        cls      : ['go-cal-participants'],
        fields   : ['id', 'participant'],
        // rows come from the input above, they leave through the row ⋮
        mayAdd   : false,
        mayRemove: false,
        /**
         * Label of the input
         * @member {String} labelText=''
         */
        labelText: ''
    }

    /** @member {String|null} organizerId */
    organizerId = null
    /** @member {Object} busy id → true: the row is tinted red (not available) */
    busy = {}

    /**
     * @summary The table's columns and its busy tint.
     * @param {Object} config
     */
    construct(config) {
        let me = this;

        config.name ??= 'participants';
        config.columns = [{
            dataField: 'participant', text: '', width: 48,
            renderer : ({value: p}) => `<i class="go-icon">${p?.roles?.owner ? 'manage_accounts' : (p?.kind === 'resource' ? 'meeting_room' : (p?.name ? 'person' : 'contact_mail'))}</i>`
        }, {
            dataField: 'id', text: t('Participants'), flex: 1,
            renderer : ({record}) => {
                const p = record.participant || {};

                return `<div class="go-avatar-cell-text"><div>${escapeHtml(p.name || p.email || '')}</div>${p.name && p.email ? `<small>${escapeHtml(p.email)}</small>` : ''}`
                    + `${p.roles?.optional ? `<small>${escapeHtml(t('Optional'))}</small>` : ''}</div>`
            }
        }, {
            dataField: 'status', text: '', width: 48,
            renderer : ({record}) => {
                const [icon, text, cls] = participantStatusIcon(record.participant || {});
                return `<i class="go-icon ${escapeHtml(cls || '')}" title="${escapeHtml(text || '')}">${escapeHtml(icon)}</i>`
            }
        }, GridPanel.actionColumn({dataField: 'menu', icon: 'more_vert', title: t('More options'),
            hidden : () => me.readOnly,
            handler: (record, grid, buttonId) => me.showRowMenu(record, buttonId)})];

        config.gridConfig = {
            hideHeaders: true,
            rowLines   : 2,
            // GOUI checkAvailability(): busy participants in red
            rowCls     : record => me.busy[record.id] ? 'go-row-danger' : null
        };

        super.construct(config)
    }

    /**
     * @summary Adds the input with its suggestions and "Add attendees" above the table.
     */
    onConstructed() {
        super.onConstructed();

        let me = this;

        me.insert(0, {
            module        : AutocompleteField,
            reference     : 'input',
            flex          : 'none',
            labelText     : me.labelText,
            placeholder   : t('Invite people') + ' / ' + t('Resource request'),
            displayField  : 'name',
            limit         : 20,
            fetch         : text => ParticipantField.principals(text),
            menuItem      : p => ({text: p.name, detail: p.email || p.description || '', icon: p.type === 'resource' ? 'meeting_room' : 'person'}),
            buttons       : [{icon: 'person_add', title: t('Add attendees'), handler: () => me.openPicker()}],
            listeners     : {select: ({record}) => me.onPick(record)}
        })
    }

    /**
     * @summary Principals for a text; a typed e-mail address that none has is offered too, so Enter takes it.
     * @param {String} text
     * @returns {Promise<Object[]>} {id, name, email, type, description}
     */
    static async principals(text) {
        const {list} = await client.queryGet('Principal', {
            // permissionLevel 5: also resources of which the user may only see the free / busy information, to book them
            filter    : {text, preferUser: true, permissionLevel: 5},
            sort      : [{property: 'name'}],
            limit     : 20,
            properties: ['id', 'name', 'email', 'type', 'description']
        });

        const found = list.filter(p => p.email || p.type === 'resource');

        EMAIL.test(text) && !found.some(p => p.email?.toLowerCase() === text.toLowerCase()) && found.push({id: text, name: text, email: text});

        return found
    }

    /**
     * @summary Adds a typed address now: a Save right after typing (GO.form.Dialog flushFields()) does not wait for
     * the focus leave.
     * @returns {Promise<void>}
     */
    async flush() {
        this.addTypedText(true)
    }

    /**
     * @summary A picked principal (or typed address) joins; the input empties.
     * @param {Object} principal
     */
    onPick(principal) {
        this.addParticipant(principal);
        this.getReference('input').reset(null)
    }

    /**
     * @summary Leaving the field adds a typed e-mail address and clears the input, so Save does not drop it
     * (GOUI ParticipantField blur).
     * @param {Object} data
     */
    onFocusLeave(data) {
        super.onFocusLeave?.(data);
        // the click on a suggestion comes after the focus left the input: that pick wins over the typed text
        setTimeout(() => this.addTypedText(), 200)
    }

    /**
     * @summary Adds the typed e-mail address and clears the input, unless the focus is back in the field or in its
     * suggestions (unless `force`).
     * @param {Boolean} [force=false]
     */
    addTypedText(force = false) {
        let me    = this,
            input = me.getReference('input'),
            text  = input?.inputText.trim();

        if (!text || me.isDestroyed || (!force && (me.containsFocus || input.menu?.containsFocus))) {
            return
        }

        EMAIL.test(text) && me.addParticipant({id: text, email: text});
        input.reset(null)
    }

    /**
     * @summary "Add attendees": users and contacts with an e-mail address (GOUI RecipientPicker).
     */
    async openPicker() {
        let me = this;

        const {default: RecipientPicker} = await import('../../../../../../../../views/neo/src/view/RecipientPicker.mjs');

        if (me.isDestroyed) {
            return
        }

        Neo.create(RecipientPicker, {
            appName  : me.appName,
            windowId : me.windowId,
            listeners: {
                select: ({recipients}) => me.isDestroyed || me.addRecipients(recipients)
            }
        })
    }

    /**
     * @summary Adds the recipients with an e-mail address.
     * @param {Object[]} recipients RecipientPicker: {entity, id, name, email}
     */
    addRecipients(recipients) {
        recipients.filter(r => r.email).forEach(r => this.addParticipant({
            // Principal ids: a user's id, "Contact:<id>" for a contact
            id   : r.entity === 'Contact' ? 'Contact:' + r.id : String(r.id),
            name : r.name,
            email: r.email,
            type : 'individual'
        }))
    }

    /**
     * @summary The participants map of the rows.
     * @returns {Object|null} null for none
     */
    getSubmitValue() {
        const rows = super.getSubmitValue();
        // copies: a change of a participant must not change the form's original values
        return rows.length ? Object.fromEntries(rows.map(row => [row.id, Neo.clone(row.participant, true)])) : null
    }

    /**
     * @summary A participants map (or the rows) as rows.
     * @param {Object|Object[]|null} value
     * @param {Boolean} [reset=false]
     * @protected
     */
    applyValue(value, reset = false) {
        super.applyValue(Array.isArray(value) ? value
            : Object.entries(value || {}).map(([id, participant]) => ({id, participant: Neo.clone(participant, true)})), reset)
    }

    /**
     * @summary The participants map, {} for none.
     * @returns {Object}
     */
    get participants() {
        return this.getSubmitValue() || {}
    }

    /**
     * @summary The ⋮ of a participant: its address, optional, delete, write e-mail.
     * @param {Object} record
     * @param {String} target DOM id of the button
     */
    showRowMenu(record, target) {
        let me = this,
            id = record.id,
            p  = me.participants[id];

        p && MenuList.showAt({
            appName : me.appName,
            windowId: me.windowId,
            target,
            items   : [
                {text: p.email || '', disabled: true},
                {separator: true},
                {text: t('Optional'), checked: !!p.roles?.optional, handler: () => me.toggleOptional(id)},
                {text: t('Delete'), icon: 'delete', handler: () => me.removeParticipant(id)},
                {separator: true},
                {text: t('Write email'), icon: 'email', disabled: !p.email, handler: () => me.fire('writeEmail', {email: p.email})}
            ]
        })
    }

    /**
     * @summary Replaces the participants as a change of the user.
     * @param {Object|null} participants
     */
    setParticipants(participants) {
        this.applyValue(participants);
        this.onRowsChange()
    }

    /**
     * @summary Makes a participant optional or required.
     * @param {String} id
     */
    toggleOptional(id) {
        const all = this.participants,
              p   = all[id];

        p.roles = {...(p.roles || {})};
        p.roles.optional ? delete p.roles.optional : (p.roles.optional = true);
        this.setParticipants(all)
    }

    /**
     * @summary Removes a participant.
     * @param {String} id
     */
    removeParticipant(id) {
        const all = this.participants;

        delete all[id];
        id === this.organizerId && (this.organizerId = null);
        this.setParticipants(all)
    }

    /**
     * @summary Makes a principal the organizer (owner), first in the list.
     * @param {Object} p Principal
     */
    addOrganiser(p) {
        let me  = this,
            all = me.participants;

        me.organizerId && me.organizerId !== String(p.id) && delete all[me.organizerId];
        me.organizerId = String(p.id);

        me.setParticipants({
            [p.id]: {
                email              : p.email,
                name               : p.name,
                roles              : {attendee: true, owner: true},
                kind               : p.type || 'individual',
                participationStatus: 'accepted',
                expectReply        : false
            },
            ...Object.fromEntries(Object.entries(all).filter(([k]) => k !== String(p.id)))
        })
    }

    /**
     * @summary Adds a principal as attendee, unless it takes part already (also under another id).
     * @param {Object} principal {id, email, name, type}
     */
    addParticipant(principal) {
        let me  = this,
            all = me.participants;

        me.fire('beforeAdd', {principal, empty: !Object.keys(all).length});
        // beforeAdd may have added the organizer
        all = me.participants;

        // a person invited already under another id (a contact and the user); resources
        // carry their owner's address
        const email = principal.type !== 'resource' && principal.email?.toLowerCase();

        if (String(principal.id) === me.organizerId || all[principal.id] ||
            (email && Object.values(all).some(p => p.kind !== 'resource' && p.email?.toLowerCase() === email))) {
            return
        }

        me.setParticipants({
            ...all,
            [principal.id]: {
                email              : principal.email,
                name               : principal.name || principal.email,
                roles              : {attendee: true},
                kind               : principal.type ?? 'individual',
                participationStatus: 'needs-action',
                expectReply        : true
            }
        })
    }

    /**
     * @summary Marks participants that are busy in the period; a booked resource blocks saving (GOUI checkAvailability()).
     * @param {Object} busy id → true
     */
    setBusy(busy) {
        let me = this;

        me.busy = busy;
        // the rows again, so they read rowCls (no change: the participants are the same)
        me.applyValue(me.participants);
        me.getReference('input')?.set({error: me.bookedResource ? t('Resource already booked') : null})
    }

    /**
     * @summary A resource in the list is booked in the period.
     * @returns {Boolean}
     */
    get bookedResource() {
        return Object.keys(this.participants).some(id => id.startsWith('Calendar:') && this.busy[id])
    }

    /**
     * @summary Valid unless a listed resource is booked.
     * @returns {Boolean}
     */
    isValid() {
        return super.isValid() && !this.bookedResource
    }
}

export default Neo.setupClass(ParticipantField);
