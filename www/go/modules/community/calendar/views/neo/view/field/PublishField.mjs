import Container      from '../../../../../../../../views/neo/node_modules/neo.mjs/src/container/Base.mjs';
import Button         from '../../../../../../../../views/neo/src/button/Button.mjs';
import {copyAndNotify, setCopyValue} from '../../../../../../../../views/neo/src/clipboard.mjs';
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
 * @class GO.community.calendar.field.PublishField
 * @extends Neo.container.Base
 */
class PublishField extends Container {
    static config = {
        /**
         * @member {String} className='GO.community.calendar.field.PublishField'
         * @protected
         */
        className: 'GO.community.calendar.field.PublishField',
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
            ntype : 'container',
            flex  : 'none',
            layout: {ntype: 'hbox', align: 'center'},
            items : [{
                ntype    : 'component',
                reference: 'publishUrl',
                cls      : ['go-cal-publish-url'],
                flex     : 1,
                hidden   : true
            }, {
                // GOUI: the URL field's copy button
                module   : Button,
                reference: 'publishCopy',
                icon     : 'content_copy',
                tooltip  : t('Copy'),
                flex     : 'none',
                hidden   : true
            }]
        }]
    }

    /** @member {Object|null} calendar the loaded Calendar (id, publishKey) */
    calendar = null
    /** @member {Boolean} editable */
    editable = false
    /** @member {Boolean} silent set while the switch shows a loaded value */
    silent = false
    /** @member {String} url the public URL of a published calendar */
    url = ''

    /**
     * @summary Saves the publish state when the user flips the switch.
     */
    onConstructed() {
        super.onConstructed();
        this.getReference('publishSwitch').on('change', ({value}) => this.onPublish(!!value));
        this.getReference('publishCopy').handler = () => this.copyUrl()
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

        const url  = me.getReference('publishUrl'),
              copy = me.getReference('publishCopy');

        me.url      = key ? (client.session?.pageUrl || client.baseUrl + 'api/page.php') + '/community/calendar/ics/' + key : '';
        url.hidden  = !key;
        url.text    = key ? t('Public URL') + ': ' + me.url : '';
        copy.hidden = !key;
        setCopyValue(copy, me.url || null).catch(e => console.error(e))
    }

    /**
     * @summary Copies the public URL (the button copied it on the main thread already) and says so.
     */
    copyUrl() {
        this.url && copyAndNotify(this, this.url)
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
            // origin: the owner dialog takes this own change without asking (GO.form.Dialog loadExternalChanges)
            await client.set('Calendar', {update: {[id]: {publish: on}}}, me);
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
