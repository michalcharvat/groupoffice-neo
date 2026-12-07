import Container      from '../../../../../../../../views/neo/node_modules/neo.mjs/src/container/Base.mjs';
import BoolCheckBox   from '../../../../../../../../views/neo/src/form/BoolCheckBox.mjs';
import client         from '../../../../../../../../views/neo/src/jmap/Client.mjs';
import {notifyError}  from '../../../../../../../../views/neo/src/Notify.mjs';
import {translator}   from '../../../../../../../../views/neo/src/Translate.mjs';

const t = translator('community', 'calendar');

/**
 * @summary The switch that publishes a calendar or resource as ICS file, with its public URL (GOUI PublishField).
 *
 * Switching saves right away (GOUI): the server makes the publish key. The owner dialog passes the loaded calendar:
 *
 *     {module: PublishField, reference: 'publishField', flex: 'none'}
 *     me.form.on('load', ({data}) => me.getReference('publishField').setCalendar(data, !!data.myRights?.mayAdmin))
 *
 * Hidden for a new calendar; users who may not administer it see only the URL of a published one.
 *
 * @class GO.calendar.field.PublishField
 * @extends Neo.container.Base
 */
class PublishField extends Container {
    static config = {
        /**
         * @member {String} className='GO.calendar.field.PublishField'
         * @protected
         */
        className: 'GO.calendar.field.PublishField',
        cls      : ['go-cal-publish'],
        layout   : {ntype: 'vbox', align: 'stretch'},
        hidden   : true,
        items    : [{
            module    : BoolCheckBox,
            reference : 'publishSwitch',
            valueLabel: t('Publish calendar as ICS file'),
            flex      : 'none'
        }, {
            ntype    : 'component',
            reference: 'publishHint',
            cls      : ['go-hint'],
            text     : t('Only events from the first day of last month onward are published'),
            flex     : 'none'
        }, {
            ntype    : 'component',
            reference: 'publishUrl',
            cls      : ['go-cal-publish-url'],
            flex     : 'none',
            hidden   : true
        }]
    }

    /** @member {Object|null} calendar the loaded Calendar (id, publishKey) */
    calendar = null
    /** @member {Boolean} editable */
    editable = false
    /** @member {Boolean} silent set while the switch shows a loaded value */
    silent = false

    /**
     * @summary Saves the publish state when the user flips the switch.
     */
    onConstructed() {
        super.onConstructed();
        this.getReference('publishSwitch').on('change', ({value}) => this.onPublish(!!value))
    }

    /**
     * @summary Shows the switch and URL of a loaded calendar.
     * @param {Object} calendar Calendar with id and publishKey
     * @param {Boolean} editable the user may administer it
     */
    setCalendar(calendar, editable) {
        let me  = this,
            key = calendar?.publishKey;

        me.calendar = calendar;
        me.editable = editable;
        // the switch for its admins once saved, the URL for everyone who sees a published one
        me.hidden   = !calendar?.id || (!editable && !key);

        const publishSwitch = me.getReference('publishSwitch');
        publishSwitch.hidden = !editable;
        me.getReference('publishHint').hidden = !editable;

        me.silent = true;
        publishSwitch.checked = !!key;
        me.silent = false;

        const url = me.getReference('publishUrl');
        url.hidden = !key;
        url.text   = key ? t('Public URL') + ': ' + (client.session?.pageUrl || client.baseUrl + 'api/page.php') + '/community/calendar/ics/' + key : ''
    }

    /**
     * @summary Publishes or unpublishes the calendar, then shows its new URL.
     * @param {Boolean} on
     * @protected
     */
    async onPublish(on) {
        let me = this,
            id = me.calendar?.id;

        if (me.silent || !id) {
            return
        }

        try {
            await client.set('Calendar', {update: {[id]: {publish: on}}});
            const [data] = await client.get('Calendar', [id], ['id', 'publishKey']);
            data && !me.isDestroyed && me.setCalendar(data, me.editable)
        } catch (e) {
            // back to the last confirmed state (a failed read after a successful set too: reopen to see it)
            me.isDestroyed || me.setCalendar(me.calendar, me.editable);
            notifyError(me, e)
        }
    }
}

export default Neo.setupClass(PublishField);
