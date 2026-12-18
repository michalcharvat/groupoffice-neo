/**
 * View model of one item in the calendar views (GOUI CalendarItem). A CalendarEvent gives
 * one item, or one per occurrence when it recurs; holidays, tasks and birthdays come as
 * items too (CalendarAdapter providers).
 *
 * The dialogs it opens (editor, detail, "this event / all events" questions) come from
 * CalendarItem.ui, set by the calendar main view, or from the item's own ui (ownUi).
 */
import client     from '../../../../../../views/neo/src/jmap/Client.mjs';
import {escapeHtml, smartDateTime, textToHtml, userFormat} from '../../../../../../views/neo/src/Format.mjs';
import RecurrenceField from '../../../../../../views/neo/src/form/RecurrenceField.mjs';
import {translator} from '../../../../../../views/neo/src/Translate.mjs';
import calendarData from './data.mjs';
import Recurrence   from './util/Recurrence.mjs';
import {addDays, addDuration, diffDays, diffDuration, format, formatTime, fromUserTime, parseDate, sameDay, toUserTime, ymd, ymdhis} from './util/date.mjs';
import {userNow} from '../../../../../../views/neo/src/DateUtil.mjs';
import {applyPatch} from '../../../../../../views/neo/src/util/Object.mjs';

const t = translator('community', 'calendar');

/** participationStatus → [icon, text, colour class] */
export const statusIcons = () => ({
    'accepted'    : ['check_circle', t('Accepted'), 'green'],
    'tentative'   : ['help', t('Maybe'), 'orange'],
    'declined'    : ['block', t('Declined'), 'red'],
    'needs-action': ['schedule', t('Awaiting reply'), 'orange']
});

/**
 * @param {Object} p Participant
 * @returns {String[]} [icon, text, colour class]
 */
export function participantStatusIcon(p) {
    if (p.scheduleStatus) {
        if (p.scheduleStatus === '1.0') {
            return ['pending', t('Invite not sent yet'), 'orange']
        }

        if (String(p.scheduleStatus)[0] !== '1') {
            return ['error', p.scheduleStatus, 'danger']
        }
    }

    const icons = statusIcons();
    return icons[p.participationStatus] || icons['needs-action']
}

// a JSON pointer segment (RFC 6901), as applyPatch() reads it
const pointer = key => String(key).replace(/~/g, '~0').replace(/\//g, '~1');

const clone = value => value === undefined ? undefined : JSON.parse(JSON.stringify(value));

let tempId = 0;

export default class CalendarItem {
    /** @member {CalendarItem|null} clipboard cut/copied item */
    static clipboard = null

    /**
     * Calendars the view shows (Main.applyCalendarFilter()), for categoryColor
     * @member {Number} visibleCalendarCount=0
     */
    static visibleCalendarCount = 0

    /**
     * Dialogs and messages, set by the calendar main view:
     * {openEditor(item, {onCancel}), openDetail(item), choose({title, text, icon, buttons}), confirm(text),
     *  error(e), mask(), unmask(), noWritableCalendar()}
     * @member {Object} ui
     */
    static ui = null

    /**
     * Dialogs and messages of this item when it is shown outside the calendar view (the
     * e-mail message view, notifications: windowUi() of ui.mjs); null uses CalendarItem.ui.
     * Set through the constructor config.
     * @member {Object|null} ownUi=null
     */
    ownUi = null

    /**
     * @returns {Object} the item's dialogs and messages
     */
    get ui() {
        return this.ownUi || CalendarItem.ui
    }

    /**
     * Provider of the item: 'event', 'holiday', 'task', 'birthday'
     * @member {String} provider
     */
    provider = 'event'

    /**
     * @param {Object} config
     * @param {String|null} config.key id, id/recurrenceId, '' for a new event, null for one from an invitation
     * @param {Object} config.data CalendarEvent (or what a provider makes of its record)
     * @param {String} [config.recurrenceId]
     * @param {Object} [config.override] recurrence override patch
     * @param {Date} [config.start] start, else from data
     * @param {String[]} [config.extraIcons]
     * @param {String} [config.defaultColor]
     * @param {Object} [config.cal] calendar, else found by data.calendarId
     * @param {Function} [config.open] replaces open() (tasks, birthdays)
     */
    constructor(config) {
        let me = this;

        Object.assign(me, config);

        me.uid      = 'ci' + (++tempId);
        me.patched  = applyPatch(clone(config.data) || {}, config.override);

        if (config.recurrenceId && !config.override?.start) {
            me.patched.start = config.recurrenceId
        }

        const allDay = !!me.data.showWithoutTime;

        if (!config.start) {
            me.start = parseDate(me.patched.start) || userNow();
            allDay && me.start.setHours(0, 0, 0, 0);

            // the stored zone is the event's, show the user's wall time
            if (me.data.timeZone && !allDay) {
                me.start = toUserTime(me.start, me.data.timeZone)
            }
        } else {
            me.start = new Date(config.start)
        }

        me.end = config.end ? new Date(config.end) : addDuration(me.start, me.patched.duration || 'PT1H');

        me.calendarIds = {[me.patched.calendarId]: true};

        if (!me.cal) {
            me.cal = calendarData.getCalendar(me.patched.calendarId);

            if (!me.cal) {
                // not subscribed: read only
                me.readOnly = true;
                me.cal      = {id: me.patched.calendarId, isVisible: true, myRights: {}}
            }
        }

        me.categories = (me.patched.categoryIds || []).map(id => calendarData.getCategory(id)).filter(Boolean);

        me.initStart = ymdhis(me.start);
        me.initEnd   = ymdhis(me.end);

        me.title      ??= me.patched.title || '';
        me.extraIcons = [...(config.extraIcons || [])];

        // "L…": an event from a linked calendar, not movable
        if (config.key && config.key[0] === 'L') {
            me.extraIcons.push('logout');
            me.readOnly = true;
            me.open = async () => {}
        }
    }

    /**
     * A CalendarEvent's items between from and until (GOUI CalendarItem.expand())
     * @param {Object} e CalendarEvent
     * @param {Date} from
     * @param {Date} until
     * @returns {Generator<CalendarItem>}
     */
    static *expand(e, from, until) {
        const start = parseDate(e.start),
              end   = addDuration(start, e.duration || 'PT1H');

        if (e.recurrenceRule) {
            const overrides = e.recurrenceOverrides || {};

            for (const recurrenceId in overrides) {
                const o = overrides[recurrenceId];

                if (o.excluded) {
                    continue
                }

                const oStart = parseDate(o.start ?? recurrenceId);

                // a day of margin in event time, the exact check in the user's time
                if (oStart < addDays(until, 1) && addDuration(oStart, o.duration ?? e.duration) > addDays(from, -1)) {
                    const item = new CalendarItem({key: e.id + '/' + recurrenceId, recurrenceId, override: o, data: e});

                    if (item.end > from && item.start < until) {
                        yield item
                    }
                }
            }

            // a day of margin: the zone conversion may move occurrences across the range edges
            const r = new Recurrence({dtstart: start, rule: e.recurrenceRule});

            for (const date of r.loop(addDays(from, -1 - Math.max(0, diffDays(start, end))), addDays(until, 1))) {
                // GO's recurrence ids always carry a time, also for all day events
                const recurrenceId = ymdhis(date);

                if (!(recurrenceId in overrides)) {
                    const item = new CalendarItem({key: e.id + '/' + recurrenceId, recurrenceId, data: e});

                    if (item.end > from && item.start < until) {
                        yield item
                    }
                }
            }
        } else if (end > addDays(from, -1) && start < addDays(until, 1)) {
            const item = new CalendarItem({key: String(e.id), data: e});

            if (item.end > from && item.start < until) {
                yield item
            }
        }
    }

    isNew() {
        return this.key === ''
    }

    isTimeModified() {
        return this.isNew() || this.initStart !== ymdhis(this.start) || this.initEnd !== ymdhis(this.end)
    }

    /**
     * Item of one override (invitation for an occurrence)
     * @param {String} recurrenceId
     * @returns {CalendarItem}
     */
    patchedInstance(recurrenceId) {
        const o = this.data.recurrenceOverrides?.[recurrenceId];

        if (!this.data.recurrenceRule || !o || o.excluded) {
            throw new Error('Not found')
        }

        return new CalendarItem({key: this.data.id + '/' + recurrenceId, recurrenceId, override: o, data: this.data, ownUi: this.ownUi})
    }

    get isRecurring() {
        return !!((this.key && this.key.includes('/')) || this.data.recurrenceRule)
    }

    get isOverride() {
        return !!(this.recurrenceId && this.data.recurrenceOverrides && this.recurrenceId in this.data.recurrenceOverrides)
    }

    get isDeclined() {
        return this.calendarPrincipal?.participationStatus === 'declined'
    }

    get isCancelled() {
        return this.patched.status === 'cancelled'
    }

    get isTentative() {
        return this.calendarPrincipal?.participationStatus === 'tentative'
    }

    get needsAction() {
        return this.calendarPrincipal?.participationStatus === 'needs-action' && !this.isOwner
    }

    /**
     * @returns {String} hex colour without #
     */
    get color() {
        return this.categoryColor || this.cal?.color || this.defaultColor || '356772'
    }

    /**
     * GOUI: with the preference "showCategoryColor", one visible calendar and exactly one
     * category, the event takes the category's colour
     * @returns {String|null}
     */
    get categoryColor() {
        const ids = this.patched?.categoryIds;

        if (!calendarData.prefs.showCategoryColor || CalendarItem.visibleCalendarCount !== 1 || this.provider !== 'event' || ids?.length !== 1) {
            return null
        }

        return calendarData.getCategory(ids[0])?.color || null
    }

    get participants() {
        return this.patched.participants
    }

    get owner() {
        return Object.values(this.participants || {}).find(p => p.roles?.owner)
    }

    /**
     * Days the item spans (an end at 00:00 does not count)
     * @returns {Number}
     */
    get dayLength() {
        return 1 + diffDays(this.start, new Date(this.end.getTime() - 1000))
    }

    /**
     * Material icons shown with the title
     * @returns {String[]}
     */
    get icons() {
        const e     = this.data,
              icons = [...this.extraIcons];

        e.recurrenceRule && icons.push('refresh');
        e.links && Object.keys(e.links).length && icons.push('attachment');
        e.alerts && Object.keys(e.alerts).length && icons.push('notifications');
        this.isTentative && icons.push('question_mark');
        e.participants && Object.keys(e.participants).length && icons.push('group');
        e.privacy && e.privacy !== 'public' && icons.push('lock');

        return icons
    }

    get isOwner() {
        if (!this.participants) {
            return true
        }

        const hasOwner = Object.values(this.participants).some(p => p.roles?.owner);
        return !hasOwner || !!this.calendarPrincipal?.roles?.owner
    }

    /**
     * @summary The user may only read the free / busy information of the calendar: the server sends the time only.
     * @returns {Boolean}
     */
    get isBusyOnly() {
        return this.cal?.myRights?.mayReadItems === false
    }

    /**
     * @summary The server left out the details: a busy only event, or a private event of someone else.
     * @returns {Boolean}
     */
    get detailsHidden() {
        return this.isBusyOnly || this.showsAsPrivate
    }

    /**
     * A private event of someone else: the server leaves out its details. Like CalendarEvent::showAsPrivate() on the
     * server: the owner of the calendar and the creator of the event see everything.
     * @returns {Boolean}
     */
    get showsAsPrivate() {
        const e = this.data;

        if (!e.id || !e.privacy || e.privacy === 'public' || e.createdBy == client.user.id) {
            return false
        }

        const ownerId = this.cal?.ownerId;
        return ownerId ? ownerId != client.user.id : e.createdBy != client.user.id
    }

    get mayChange() {
        // a private event of someone else is read only, as its details aren't shown
        return (this.isNew() || (!!this.cal.myRights?.mayWriteOwn && this.isOwner && !this.showsAsPrivate)) && !this.readOnly
    }

    /**
     * Change the calendar, delete one occurrence or the series
     * @returns {Boolean}
     */
    get mayMove() {
        return !!this.cal.myRights?.mayWriteAll && !this.readOnly && !this.showsAsPrivate
    }

    /**
     * The participant that is the calendar's owner (or the resource of a resource calendar)
     * @returns {Object|undefined}
     */
    get calendarPrincipal() {
        let me = this;

        if (me._calendarPrincipal) {
            return me._calendarPrincipal
        }

        const aliases = me.ownerAliases.map(a => String(a).toLowerCase());

        for (const id in me.participants || {}) {
            const p = me.participants[id];

            if (me.cal.groupId) {
                if (p.kind === 'resource' && id.slice('Calendar:'.length) == me.cal.id) {
                    return me._calendarPrincipal = p
                }
            } else if (p.kind !== 'resource' && p.email && aliases.includes(p.email.toLowerCase())) {
                return me._calendarPrincipal = p
            }
        }

        return undefined
    }

    /**
     * Owner of the calendar, the current user for shared calendars
     * @returns {String}
     */
    get ownerId() {
        return String(this.cal?.ownerId || client.user.id)
    }

    /**
     * @returns {String[]} e-mail addresses of the calendar owner
     */
    get ownerAliases() {
        const aliases = this.cal?.owner ? this.cal.owner.emailAliases : calendarData.user.emailAliases;
        return aliases?.length ? aliases : [calendarData.user.email].filter(Boolean)
    }

    /**
     * Tooltip / quick info as HTML (GOUI quickText)
     * @returns {String}
     */
    get quickText() {
        let me    = this,
            cal   = me.cal?.name ? `<sup style="color:#${escapeHtml(me.cal.color)}">${escapeHtml(me.cal.name)}</sup>` : '',
            lines = [`<h2 class="go-cal-quick-title">${escapeHtml(me.title)}</h2>${cal}`, ...me.humanReadableDate().filter(Boolean).map(escapeHtml)];

        if (me.isRecurring && me.data.recurrenceRule) {
            lines.push(escapeHtml(RecurrenceField.toText(me.data.recurrenceRule, me.start)))
        }

        if (me.participants) {
            lines.push('<hr>' + escapeHtml(t('Participants')));

            Object.values(me.participants).forEach(p => {
                const [icon, text, cls] = participantStatusIcon(p);
                lines.push(`<i class="go-icon ${cls}" title="${escapeHtml(text)}">${icon}</i> ${escapeHtml(p.name || p.email)}`)
            })
        }

        if (me.patched.location) {
            lines.push(`<div class="go-cal-pre">${escapeHtml(t('Location'))}: ${CalendarItem.locationHtml(me.patched.location)}</div>`)
        }

        if (me.categories.length) {
            lines.push('<div class="categories">' + me.categories.map(cat =>
                `<span><i class="cat" style="color:#${escapeHtml(cat.color)}"></i> ${escapeHtml(cat.name)}</span>`).join('') + '</div>')
        }

        if (me.patched.description) {
            lines.push(`<p class="go-cal-quick-desc">${textToHtml(me.patched.description)}</p>`)
        }

        if (me.data.createdAt) {
            lines.push('<hr>' + escapeHtml(t('Created at') + ': ' + smartDateTime(me.data.createdAt)));
            me.data.modifiedAt && lines.push(escapeHtml(t('Modified at') + ': ' + smartDateTime(me.data.modifiedAt)))
        }

        return lines.join('<br>')
    }

    /**
     * @summary A location as HTML (GOUI formatLocation()): its links clickable, else a maps: link to the place.
     * @param {String} location
     * @returns {String}
     */
    static locationHtml(location) {
        const encoded = escapeHtml(location),
              linked  = textToHtml(location);

        return linked !== encoded.replace(/\r?\n/g, '<br>') ? linked
            : `<a rel="noopener noreferrer" href="maps:q=${encodeURIComponent(location)}">${encoded}</a>`
    }

    /**
     * @summary Compact date span in the user's date and time format, e.g. "Wed, 04-11-2026, 8:15 - 10:00" (GOUI compactDate).
     * @returns {String}
     */
    get compactDate() {
        const withTime = !this.data.showWithoutTime,
              end      = new Date(this.end),
              day      = d => format(d, 'D') + ', ' + format(d, userFormat.dateFormat),
              time     = d => withTime ? ', ' + formatTime(d) : '';

        // the end of an event without time is exclusive
        withTime || end.setSeconds(end.getSeconds() - 1);

        let str = day(this.start) + time(this.start);

        if (!sameDay(this.start, end)) {
            str += ' - ' + day(end) + time(end)
        } else if (withTime) {
            str += ' - ' + formatTime(end)
        }

        return str
    }

    /**
     * Two lines: the date(s) and the time(s)
     * @returns {String[]}
     */
    humanReadableDate() {
        const start   = this.start,
              end     = new Date(this.end),
              allDay  = !!this.data.showWithoutTime,
              fullDay = this.data.duration === 'P1D',
              oneDay  = fullDay || sameDay(start, end) || (allDay && this.dayLength === 1);

        let line1 = format(start, 'l j F Y'),
            line2;

        if (!oneDay) {
            !allDay && (line1 += ', ' + formatTime(start));
            line1 += ' ' + t('until')
        }

        if (fullDay || (allDay && oneDay)) {
            line2 = t('All day')
        } else if (oneDay) {
            line2 = `${formatTime(start)} - ${formatTime(end)}`
        } else {
            allDay && end.setSeconds(end.getSeconds() - 1);
            line2 = format(end, 'l j F Y') + (allDay ? '' : ', ' + formatTime(end))
        }

        return [line1, line2]
    }

    /**
     * The event (or series) has ended
     * @returns {Boolean}
     */
    get isInPast() {
        return this.isInPastWith()
    }

    /**
     * @summary The event (or series) ends in the past with the changes being saved (GOUI: the dialog's end field
     * moves item.end before the schedule question).
     * @param {Object|false} [modified] changed CalendarEvent properties
     * @returns {Boolean}
     */
    isInPastWith(modified) {
        const e = {...this.data, ...(modified || {})};
        let last = this.end;

        if (modified && ('start' in modified || 'duration' in modified)) {
            const start = 'start' in modified
                ? (e.showWithoutTime ? parseDate(e.start) : toUserTime(parseDate(e.start), e.timeZone))
                : this.start;

            last = addDuration(start, e.duration || 'PT1H')
        }

        // the series' rule, or the one being added
        if (e.recurrenceRule) {
            if (e.recurrenceRule.count) {
                const r = new Recurrence({dtstart: parseDate(e.start), rule: e.recurrenceRule});
                let lastDate = null;

                for (const date of r.all()) {
                    lastDate = date
                }

                lastDate && (last = addDuration(lastDate, e.duration));
                e.showWithoutTime || (last = toUserTime(last, e.timeZone))
            } else if (e.recurrenceRule.until) {
                last = parseDate(e.recurrenceRule.until);
                String(e.recurrenceRule.until).length === 10 && (last = addDays(last, 1));
                last = addDuration(last, e.duration);
                e.showWithoutTime || (last = toUserTime(last, e.timeZone))
            } else {
                return false
            }
        }

        return last < userNow()
    }

    /**
     * Saves a changed time (drag & drop), opens the editor for a new event
     * @param {Function} [onCancel]
     */
    /**
     * @returns {Promise<GO.Window|undefined>|undefined} for a new event the editor (open())
     */
    save(onCancel) {
        let me = this;

        // the item shows the user's time, the event stores its own zone's
        const allDay   = !!me.data.showWithoutTime,
              start    = allDay ? ymd(me.start) : ymdhis(fromUserTime(me.start, me.data.timeZone)),
              duration = diffDuration(me.start, me.end);

        if (!me.isTimeModified()) {
            return
        }

        if (me.data.id) {
            me.patch({start, duration}, undefined, onCancel)
        } else {
            me.data.start    = start;
            me.data.duration = duration;
            const editor = me.open(onCancel);

            // the new event goes into a hidden calendar: show it
            if (me.cal && me.cal.isVisible === false && me.cal.id) {
                client.set('Calendar', {update: {[me.cal.id]: {isVisible: true}}}).catch(e => console.error(e))
            }

            return editor
        }
    }

    info() {
        return this.ui.openDetail(this)
    }

    /**
     * Editor for events the user may change, else the detail
     * @param {Function} [onCancel]
     * @param {Boolean} [forceWrite]
     */
    async open(onCancel, forceWrite) {
        let me = this,
            ui = me.ui;

        // a new event is always edited: without a calendar the user may write in (none
        // selected, none subscribed) it would be read only and open as an empty detail
        if (!me.isNew() && !forceWrite && !me.mayChange) {
            return ui.openDetail(me)
        }

        if (!calendarData.writableCalendars.length) {
            const calendar = await ui.noWritableCalendar();

            if (!calendar) {
                onCancel?.();
                return
            }

            me.cal = calendar;
            me.data.calendarId = calendar.id;
            me.readOnly = false
        } else if (!me.data.calendarId || (me.isNew() && !calendarData.writableCalendars.some(c => c.id === String(me.data.calendarId)))) {
            // a new event goes into a calendar the user may write in
            const writable = calendarData.writableCalendars,
                  calendar = writable.find(c => c.id === String(calendarData.prefs.defaultCalendarId)) || writable[0];

            me.cal = calendar;
            me.data.calendarId = calendar.id;
            me.readOnly = false
        }

        return ui.openEditor(me, {onCancel})
    }

    downloadIcs() {
        const name = `${this.cal.name || 'calendar'}_${format(this.start, 'Y-m-d\\THi')}_${this.title}.ics`;
        this.ui.download('community/calendar/ics/' + this.key, name)
    }

    /**
     * 'new' | 'update' | 'cancel' | 'delete' | 'status' when participants get an e-mail
     * @param {Object|false} modified false: deleting
     * @returns {String|undefined}
     */
    shouldSchedule(modified) {
        if (modified === false) {
            if (this.participants && Object.keys(this.participants).length && !this.isCancelled) {
                return this.isOwner ? 'cancel' : 'delete'
            }
            return undefined
        }

        if (!this.isOwner && Object.keys(modified).some(k => k.startsWith('participants'))) {
            return 'status'
        }

        if ((modified.participants && Object.keys(modified.participants).length) || (this.participants && Object.keys(this.participants).length)) {
            if (!this.key) {
                return 'new'
            }

            if (['start', 'duration', 'end', 'description', 'title', 'showWithoutTime', 'location', 'participants', 'recurrenceRule']
                .some(k => Object.prototype.hasOwnProperty.call(modified, k))) {
                return 'update'
            }
        }

        return undefined
    }

    /**
     * Asks whether participants get an e-mail ("Send" / "Save only"), or confirms a delete
     * @param {Object|false} modified false: deleting
     * @returns {Promise<{send: Boolean}|null>} null: cancelled
     */
    async confirmScheduleMessage(modified) {
        let me   = this,
            ui   = me.ui,
            type = me.shouldSchedule(modified);

        if (type) {
            const choice = await ui.choose({
                title  : t(type + 'ScheduleTitle'),
                icon   : 'email',
                text   : t(type + 'ScheduleText'),
                warning: me.isInPastWith(modified) ? t('This event is in the past!') : null,
                buttons: [
                    {text: t('Cancel'), value: null},
                    '->',
                    {text: t('Save only'), value: 'save'},
                    {text: t('Send'), value: 'send', primary: true}
                ]
            });

            if (!choice) {
                return null
            }

            modified && Object.assign(me.data, modified);
            return {send: choice === 'send'}
        }

        if (modified) {
            Object.assign(me.data, modified);
            return {send: false}
        }

        return await ui.confirm(t('Are you sure you want to delete the selected item?')) ? {send: false} : null
    }

    /**
     * CalendarEvent/set
     * @param {Object} args {create, update, destroy}
     * @param {Boolean} send sendSchedulingMessages
     * @param {Object} [ui] the item's ui (mask, error), default CalendarItem.ui
     * @returns {Promise<Object>}
     */
    static async set(args, send = false, ui = CalendarItem.ui) {

        ui?.mask();

        try {
            const response = await client.call('CalendarEvent/set', {...args, ...(send ? {sendSchedulingMessages: true} : {})}),
                  errors   = {...response.notCreated, ...response.notUpdated, ...response.notDestroyed},
                  first    = Object.values(errors)[0];

            if (first) {
                throw new Error(client.constructor.describeSetError(first))
            }

            return response
        } catch (e) {
            ui?.error(e);
            throw e
        } finally {
            ui?.unmask()
        }
    }

    static update(id, changes, send, ui = CalendarItem.ui) {
        return CalendarItem.set({update: {[id]: changes}}, send, ui)
    }

    /**
     * Saves changes, asking for recurring events which occurrences change (GOUI patch())
     * @param {Object} modified
     * @param {Function} [onFinish]
     * @param {Function} [onCancel]
     * @param {Boolean} [skipAsk] change the whole series without asking
     */
    async patch(modified, onFinish, onCancel, skipAsk = false) {
        let me = this;

        if (!me.isRecurring) {
            const answer = await me.confirmScheduleMessage(modified);

            if (!answer) {
                onCancel?.();
                return
            }

            await CalendarItem.update(me.data.id, modified, answer.send, me.ui).then(() => onFinish?.(), () => onCancel?.())
        } else if (me.isOverride) {
            await me.patchOccurrence(modified, onFinish, onCancel)
        } else if (skipAsk || !me.recurrenceId) {
            await me.patchSeries(modified, onFinish, onCancel)
        } else {
            const isFirstInSeries = me.data.start == me.recurrenceId,
                  choice          = await me.ui.choose({
                      title  : t('Do you want to edit a recurring event?'),
                      icon   : 'event_repeat',
                      text   : t('You will be editing a recurring event. Do you want to edit this occurrence only or all future occurrences?'),
                      buttons: ['->',
                          // the rule or privacy can only change for the series (from here on)
                          {text: t('This event'), value: 'this', primary: true, hidden: !!(modified.recurrenceRule || modified.privacy)},
                          {text: t('This and future events'), value: 'future', hidden: isFirstInSeries || !me.isOwner},
                          {text: t('All events'), value: 'all', hidden: !isFirstInSeries && me.isOwner}
                      ]
                  });

            switch (choice) {
                case 'this'  : await me.patchOccurrence(modified, onFinish, onCancel); break;
                case 'future': await me.patchThisAndFuture(modified, onFinish, onCancel); break;
                case 'all'   : await me.patchSeries(modified, onFinish, onCancel); break;
                default      : onCancel?.()
            }
        }
    }

    async patchSeries(modified, onFinish, onCancel) {
        const answer = await this.confirmScheduleMessage(modified);

        if (!answer) {
            onCancel?.();
            return
        }

        await CalendarItem.update(this.data.id, modified, answer.send, this.ui).then(() => onFinish?.(), () => onCancel?.())
    }

    /**
     * Saves the changes of one occurrence as a recurrence override
     */
    async patchOccurrence(modified, onFinish, onCancel) {
        let me    = this,
            patch = me.isOverride ? {...me.data.recurrenceOverrides[me.recurrenceId]} : {};

        let original;

        try {
            [original] = await client.get('CalendarEvent', [me.data.id]);
        } catch (e) {
            me.ui.error(e);
            onCancel?.();
            return
        }

        if (!original) {
            onCancel?.();
            return
        }

        const answer = await me.confirmScheduleMessage(modified);

        if (!answer) {
            onCancel?.();
            return
        }

        // GOUI: reminders are not saved per occurrence
        for (const name of ['start', 'duration', 'title', 'freeBusyStatus', 'location', 'status', 'description', 'categoryIds']) {
            // only what differs from the series (categoryIds: an array, compared by value)
            if (name in modified) {
                const differs = name === 'categoryIds'
                    ? JSON.stringify(modified[name] ?? []) !== JSON.stringify(original[name] ?? [])
                    : modified[name] != original[name];

                differs ? (patch[name] = modified[name]) : delete patch[name]
            }
        }

        if (modified.participants) {
            // the participant part of the patch is rebuilt completely
            Object.keys(patch).forEach(key => key.startsWith('participants/') && delete patch[key]);

            for (const key in modified.participants) {
                const p = modified.participants[key],
                      o = original.participants?.[key];

                if (o) {
                    for (const prop in p) {
                        if (prop === 'roles') {
                            if (p.roles?.optional != o.roles?.optional) {
                                patch[`participants/${pointer(key)}/${pointer(prop)}`] = p[prop]
                            }
                        } else if (p[prop] != o[prop]) {
                            patch[`participants/${pointer(key)}/${pointer(prop)}`] = p[prop]
                        }
                    }
                } else {
                    patch['participants/' + pointer(key)] = p
                }
            }

            Object.keys(original.participants || {}).forEach(key => {
                key in modified.participants || (patch['participants/' + pointer(key)] = null)
            })
        }

        const data = me.data.recurrenceOverrides
            ? {['recurrenceOverrides/' + me.recurrenceId]: patch}
            : {recurrenceOverrides: {[me.recurrenceId]: patch}};

        await CalendarItem.update(me.data.id, data, answer.send, me.ui).then(() => onFinish?.(), () => onCancel?.())
    }

    /**
     * Occurrences of the series before a date
     * @param {Date} date
     * @returns {Number}
     */
    occurrencesBefore(date) {
        let n = 0;

        for (const d of new Recurrence({dtstart: parseDate(this.data.start), rule: this.data.recurrenceRule}).all(date)) {
            if (d >= date) {
                break
            }
            n++
        }

        return n
    }

    /**
     * Overrides before `until` (the rest is dropped for "this and future")
     * @param {Date} until
     * @returns {Object}
     */
    removeFutureOverrides(until) {
        const result = {};

        Object.entries(this.data.recurrenceOverrides || {}).forEach(([recurrenceId, o]) => {
            parseDate(recurrenceId) < until && (result[recurrenceId] = o)
        });

        return result
    }

    /**
     * Ends the series the day before this occurrence and creates a new series from here
     * with the changes (JMAP calendars: splitting an event)
     */
    async patchThisAndFuture(modified, onFinish, onCancel) {
        let me    = this,
            rule  = clone(me.data.recurrenceRule),
            from  = parseDate(me.recurrenceId),
            until = addDays(from, -1),
            count = rule.count ? me.occurrencesBefore(from) : 0;

        rule.until = ymd(until);
        delete rule.count;

        const answer = await me.confirmScheduleMessage(modified);

        if (!answer) {
            onCancel?.();
            return
        }

        const update    = {recurrenceRule: rule},
              overrides = me.removeFutureOverrides(from);

        if (Object.keys(overrides).length !== Object.keys(me.data.recurrenceOverrides || {}).length) {
            update.recurrenceOverrides = overrides
        }

        const next = {...me.data, start: me.recurrenceId, ...modified};

        // a counted series: the new one has what is left of the count
        if (count && !modified.recurrenceRule && next.recurrenceRule) {
            next.recurrenceRule = {...next.recurrenceRule, count: Math.max(1, me.data.recurrenceRule.count - count)}
        }

        ['modifier', 'creator', 'id', 'uid', 'recurrenceOverrides', 'createdAt', 'modifiedAt', 'createdBy', 'modifiedBy', 'isOrigin']
            .forEach(key => delete next[key]);

        await CalendarItem.set({update: {[me.data.id]: update}, create: {next}}, answer.send, me.ui).then(() => onFinish?.(), () => onCancel?.())
    }

    /**
     * Sets the user's participation status (Accept / Maybe / Decline)
     * @param {'accepted'|'tentative'|'declined'} status
     * @param {Function} [onFinish]
     */
    async updateParticipation(status, onFinish) {
        let me        = this,
            principal = me.calendarPrincipal;

        if (!principal) {
            throw new Error('Not a participant')
        }

        const oldStatus = principal.participationStatus;
        principal.participationStatus = status;

        await me.patch({participants: me.participants}, onFinish, () => principal.participationStatus = oldStatus, false)
    }

    cut() {
        CalendarItem.clipboard = this
    }

    copy() {
        const data = {},
              keys = ['alerts', 'categoryIds', 'duration', 'description', 'freeBusyStatus', 'location', 'participants', 'privacy',
                      'showWithoutTime', 'start', 'status', 'timeZone', 'title', 'useDefaultAlerts', 'calendarId'];

        keys.forEach(key => {
            this.data[key] !== undefined && (data[key] = clone(this.data[key]))
        });

        CalendarItem.clipboard = new CalendarItem({data, key: ''})
    }

    /**
     * Start of the clipboard item pasted at a date (GOUI pasteGetStart())
     * @param {String} date "Y-m-d" (keeps the item's time) or "Y-m-dTH:i…"
     * @returns {Date}
     */
    static pasteGetStart(date) {
        let start = new Date(CalendarItem.clipboard.start);

        if (date.length === 10) {
            const day = parseDate(date);
            start.setFullYear(day.getFullYear(), day.getMonth(), day.getDate())
        } else {
            start = parseDate(date)
        }

        return start
    }

    /**
     * Opens the clipboard item in the editor at another date (GOUI paste())
     * @param {String} calendarId
     * @param {String} date "Y-m-d" (keeps the time) or "Y-m-dTH:i…"
     * @param {Boolean} [viewSupportsTime] the week view: a day makes it all day, a time makes it timed
     */
    static async paste(calendarId, date, viewSupportsTime = false) {
        const item = CalendarItem.clipboard;

        if (!item) {
            return
        }

        const start = CalendarItem.pasteGetStart(date);

        let allDay   = !!item.data.showWithoutTime,
            duration = item.data.duration || 'PT1H';

        if (viewSupportsTime) {
            const newAllDay = date.length === 10;

            newAllDay && !allDay && (duration = 'P1D');
            allDay = newAllDay
        }

        // a timed event pasted on a timed slot keeps its length; all day → timed: one hour
        !allDay && /^P\d+D$/.test(duration) && item.data.showWithoutTime && (duration = 'PT1H');

        const end = addDuration(start, duration);

        item.data.calendarId = calendarId || item.data.calendarId;
        item.pasteValues     = {start, end, calendarId: item.data.calendarId, showWithoutTime: allDay};

        await item.open()
    }

    /**
     * Delete (with the recurring questions), or decline an invitation
     */
    async remove() {
        let me = this,
            ui = me.ui;

        if (!me.mayChange && !me.mayMove) {
            if (me.cal.myRights?.mayWriteAll && !me.isOwner) {
                await me.updateParticipation('declined')
            }
            return
        }

        // GOUI: removing an invite declines it and keeps the event, so opening the invitation
        // again doesn't add it back (declined events are hidden unless "Show events that you
        // have declined" is on, where they can be deleted)
        if (!me.isOwner && me.calendarPrincipal && !me.isDeclined) {
            if (!me.isRecurring) {
                await me.updateParticipation('declined');
                return
            }

            const choice = await ui.choose({
                title  : t('This event is part of a recurring invite'),
                text   : t('Do you want to decline this occurrence or the entire series?'),
                buttons: [
                    {text: t('Decline this instance'), value: 'instance', primary: true},
                    '->',
                    {text: t('Decline entire series'), value: 'series'}
                ]
            });

            if (choice) {
                me.calendarPrincipal.participationStatus = 'declined';
                choice === 'instance'
                    ? await me.patchOccurrence({participants: me.participants})
                    : await me.patchSeries({participants: me.participants})
            }
            return
        }

        // an already declined recurring invite
        if (!me.isOwner && me.isRecurring) {
            await me.removeSeries();
            return
        }

        if (!me.isRecurring) {
            const answer = await me.confirmScheduleMessage(false);
            answer && await CalendarItem.set({destroy: [me.data.id]}, answer.send, me.ui).then(() => me.onRemoved?.(), () => {})
        } else if (me.mayChange) {
            const isFirstInSeries = me.data.start == me.recurrenceId,
                  choice          = await ui.choose({
                      title  : t('Do you want to delete a recurring event?'),
                      text   : t('You will be deleting a recurring event. Do you want to delete this occurrence only or all future occurrences?'),
                      buttons: [
                          {text: t('This event'), value: 'this', primary: true},
                          // not for recurring invitations
                          {text: t('This and future events'), value: 'future', hidden: isFirstInSeries || !me.isOwner},
                          '->',
                          {text: t('All events'), value: 'all'}
                      ]
                  });

            switch (choice) {
                case 'this'  : await me.removeOccurrence(); break;
                case 'future': await me.removeFutureEvents(); break;
                case 'all'   : await me.removeSeries(); break
            }
        }
    }

    async removeFutureEvents() {
        const answer = await this.confirmScheduleMessage(false);

        if (answer) {
            const from      = parseDate(this.recurrenceId),
                  rule      = {...this.data.recurrenceRule, until: ymd(addDays(from, -1))},
                  overrides = this.removeFutureOverrides(from),
                  update    = {recurrenceRule: rule};

            delete rule.count;

            // overrides after the end would still show
            Object.keys(overrides).length !== Object.keys(this.data.recurrenceOverrides || {}).length && (update.recurrenceOverrides = overrides);

            await CalendarItem.update(this.data.id, update, answer.send, this.ui).catch(() => {})
        }
    }

    async removeOccurrence() {
        const answer = await this.confirmScheduleMessage(false);

        if (answer) {
            // a series without exceptions has no map: a JSON pointer into it fails on the server. Asked from the
            // server, not the item: sending the whole map from a stale item would drop another client's exceptions
            const [current] = await client.get('CalendarEvent', [this.data.id], ['recurrenceOverrides']).catch(() => [this.data]),
                  data      = (current || this.data).recurrenceOverrides
                      ? {['recurrenceOverrides/' + this.recurrenceId]: {excluded: true}}
                      : {recurrenceOverrides: {[this.recurrenceId]: {excluded: true}}};

            await CalendarItem.update(this.data.id, data, answer.send, this.ui).catch(() => {})
        }
    }

    async removeSeries() {
        const answer = await this.confirmScheduleMessage(false);
        answer && await CalendarItem.set({destroy: [this.data.id]}, answer.send, this.ui).catch(() => {})
    }

    /**
     * Removes an exception (override or excluded occurrence)
     * @param {String} recurrenceId
     */
    undoException(recurrenceId) {
        delete this.data.recurrenceOverrides?.[recurrenceId];
        return CalendarItem.update(this.data.id, {['recurrenceOverrides/' + recurrenceId]: null}, false, this.ui)
    }
}
