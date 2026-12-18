import TextField     from '../../../../../../../views/neo/node_modules/neo.mjs/src/form/field/Text.mjs';
import BoolCheckBox  from '../../../../../../../views/neo/src/form/BoolCheckBox.mjs';
import {LEVEL_MANAGE} from '../../../../../../../views/neo/src/Acl.mjs';
import client        from '../../../../../../../views/neo/src/jmap/Client.mjs';
import {translator}  from '../../../../../../../views/neo/src/Translate.mjs';
import Dialog    from '../../../../../../../views/neo/src/form/Dialog.mjs';
import calendarData  from '../data.mjs';
import ColorField    from '../../../../../../../views/neo/src/form/ColorField.mjs';
import CalendarCombo from '../form/CalendarCombo.mjs';

const t = translator('community', 'calendar');

/**
 * @summary Create or edit a category (GOUI CategoryWindow): name, colour, the calendar it belongs
 * to (empty: all), global for admins (no owner).
 */
class CategoryDialog extends Dialog {
    static config = {
        className : 'GO.community.calendar.CategoryDialog',
        cls       : ['go-cal-form-dialog'],
        entityName: 'CalendarCategory',
        title     : t('Create category'),
        wrapperStyle: {height: '480px', width: '400px'}
    }

    /**
     * @summary Name, colour, the calendar the category belongs to (a subscribed one the user manages) and global for admins.
     */
    createFormItems() {
        return [{
            module       : TextField,
            name         : 'name',
            labelText    : t('Name'),
            labelPosition: 'inline',
            required     : true,
            flex         : 'none'
        }, {
            module   : ColorField,
            palette  : true,
            name     : 'color',
            labelText: t('Color'),
            flex     : 'none'
        }, {
            module     : CalendarCombo,
            reference  : 'calendarField',
            placeholder: t('All'),
            flex       : 'none',
            // categories of a calendar: the subscribed calendars the user manages
            jmapFilter : {isSubscribed: true, davaccountId: null, permissionLevel: LEVEL_MANAGE},
            // the order of calendarData.loadCalendars(): calendars before resources
            jmapSort   : [{property: 'groupId'}, {property: 'sortOrder'}, {property: 'name'}]
        }, {
            module    : BoolCheckBox,
            name      : 'isGlobal',
            reference : 'globalField',
            valueLabel: t('Global category'),
            hidden    : !calendarData.user.isAdmin,
            flex      : 'none'
        }]
    }

    /**
     * @summary Maps the owner to "global" on load and back on save; a global category or an empty calendar saves
     * calendarId null. The calendar is disabled while "Global category" is checked.
     */
    async onConstructed() {
        await super.onConstructed();

        let me = this;

        me.form.on('beforeload', ({data}) => {
            data.isGlobal = 'ownerId' in data ? data.ownerId === null : false
        });
        me.getReference('globalField').on('change', () => me.getReference('calendarField').disabled = !!me.getReference('globalField').checked);
        me.form.on('load', ({data}) => me.title = t(data.id ? 'Edit category' : 'Create category'));
        me.form.on('beforesave', ({data, isNew}) => {
            if ('isGlobal' in data || isNew) {
                data.ownerId = data.isGlobal ? null : client.user.id
            }
            // a global category belongs to no calendar
            me.getReference('globalField').checked && (data.calendarId = null);
            delete data.isGlobal;
            // an empty combo gives '': the server would look for that calendar
            'calendarId' in data && !data.calendarId && (data.calendarId = null)
        })
    }
}

export default Neo.setupClass(CategoryDialog);
