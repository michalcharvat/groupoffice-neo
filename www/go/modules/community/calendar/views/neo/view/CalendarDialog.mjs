import TextArea      from '../../../../../../../views/neo/node_modules/neo.mjs/src/form/field/TextArea.mjs';
import TextField     from '../../../../../../../views/neo/node_modules/neo.mjs/src/form/field/Text.mjs';
import BoolCheckBox  from '../../../../../../../views/neo/src/form/BoolCheckBox.mjs';
import PrincipalCombo from '../../../../../../../views/neo/src/PrincipalCombo.mjs';
import client        from '../../../../../../../views/neo/src/jmap/Client.mjs';
import {translator}  from '../../../../../../../views/neo/src/Translate.mjs';
import Dialog    from '../../../../../../../views/neo/src/form/Dialog.mjs';
import calendarData  from '../data.mjs';
import AlertField    from './field/AlertField.mjs';
import PublishField  from './field/PublishField.mjs';
import ColorField    from '../../../../../../../views/neo/src/form/ColorField.mjs';
import {CALENDAR_LEVELS} from './shareCard.mjs';

const t = translator('community', 'calendar');

/**
 * @summary Create or edit a calendar (GOUI CalendarWindow): name, colour, description, owner,
 * availability, sync, default reminders, the creator's reminders, publishing as ICS, permissions.
 *
 *     Neo.create(CalendarDialog, {appName, windowId, entityId})
 */
class CalendarDialog extends Dialog {
    static config = {
        className : 'GO.community.calendar.CalendarDialog',
        cls       : ['go-cal-form-dialog'],
        entityName: 'Calendar',
        title     : t('Create calendar'),
        wrapperStyle: {height: '85vh', width: '480px'}
    }

    /**
     * @summary Name, colour, description, owner, availability, sync, default reminders and the publish switch.
     */
    createFormItems() {
        let me = this;

        return [{
            module       : TextField,
            name         : 'name',
            reference    : 'nameField',
            labelText    : t('Name'),
            labelPosition: 'inline',
            required     : true,
            flex         : 'none'
        }, {
            module   : ColorField,
            palette  : true,
            name     : 'color',
            labelText: t('Color'),
            required : true,
            flex     : 'none'
        }, {
            module       : TextArea,
            name         : 'description',
            reference    : 'descriptionField',
            labelText    : t('Description'),
            labelPosition: 'inline',
            flex         : 'none'
        }, {
            module         : PrincipalCombo,
            principalEntity: 'User',
            name           : 'ownerId',
            reference      : 'ownerField',
            labelText      : t('Owner'),
            labelPosition  : 'inline',
            placeholder    : t('Shared'),
            flex           : 'none'
        }, {
            module    : BoolCheckBox,
            reference : 'availabilityField',
            valueLabel: t('Events affect availability'),
            flex      : 'none'
        }, {
            module    : BoolCheckBox,
            name      : 'syncToDevice',
            valueLabel: t('Sync to device') + ' — ' + t('Make calendar available in CalDAV and ActiveSync'),
            flex      : 'none'
        }, {
            ntype: 'component',
            tag  : 'h3',
            cls  : ['go-cal-form-heading'],
            text : t('Default notifications'),
            flex : 'none'
        }, {
            module      : AlertField,
            name        : 'defaultAlertsWithTime',
            isForDefault: true,
            labelText   : t('Events with time'),
            flex        : 'none'
        }, {
            module      : AlertField,
            name        : 'defaultAlertsWithoutTime',
            isForDefault: true,
            fullDay     : true,
            labelText   : t('Events without time (Full-day)'),
            flex        : 'none'
        }, {
            // the owner already gets the notifications others set when they create an event
            module    : BoolCheckBox,
            name      : 'useCreatorAlerts',
            reference : 'useCreatorAlertsField',
            valueLabel: t('Use the notifications of the creator') + ' — ' + t('Get the notifications that the creator set on an event instead of your default notifications'),
            flex      : 'none'
        }, {
            module   : PublishField,
            reference: 'publishField',
            flex     : 'none'
        }]
    }

    /**
     * @summary Adds the Permissions card with the calendar levels and wires load and save.
     */
    async onConstructed() {
        await super.onConstructed();

        let me = this;

        me.addSharePanel({levels: CALENDAR_LEVELS()});

        me.form.on('load', ({data}) => me.onLoaded(data));
        me.form.on('beforesave', ({data}) => {
            const affects = !!me.getReference('availabilityField').checked,
                  ownerId = me.getReference('ownerField').getSubmitValue?.();

            data.includeInAvailability = !affects ? 'none' : (String(ownerId) === String(client.user.id) ? 'all' : 'attending')
        });
    }

    /**
     * @summary Sets the title and what the user may edit, and shows the publish switch of a saved calendar.
     */
    onLoaded(data) {
        let me       = this,
            rights   = calendarData.rights,
            editable = data.id ? !!data.myRights?.mayAdmin : !!rights.mayChangeCalendars;

        me.title = t(data.id ? 'Edit calendar' : 'Create calendar');

        me.getReference('availabilityField').checked = data.includeInAvailability ? data.includeInAvailability !== 'none' : true;
        me.getReference('ownerField').hidden       = !editable;
        me.getReference('descriptionField').hidden = !editable;
        me.getReference('nameField').readOnly      = !editable || !!data.davaccountId;
        me.getReference('useCreatorAlertsField').hidden = !!data.ownerId && String(data.ownerId) === String(client.user.id);

        // GOUI: an unsubscribed calendar (Subscribe dialog's Edit) opens on its permissions only
        me.setCardDisabled(me.generalTab, !!data.id && !data.isSubscribed);

        me.getReference('publishField').setCalendar(data, editable)
    }
}

export default Neo.setupClass(CalendarDialog);
