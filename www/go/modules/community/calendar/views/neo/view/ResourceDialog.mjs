import TextArea      from '../../../../../../../views/neo/node_modules/neo.mjs/src/form/field/TextArea.mjs';
import TextField     from '../../../../../../../views/neo/node_modules/neo.mjs/src/form/field/Text.mjs';
import LocalCombo    from '../../../../../../../views/neo/src/form/LocalCombo.mjs';
import {translator}  from '../../../../../../../views/neo/src/Translate.mjs';
import Dialog    from '../../../../../../../views/neo/src/form/Dialog.mjs';
import calendarData  from '../data.mjs';
import ColorField    from '../../../../../../../views/neo/src/form/ColorField.mjs';
import PublishField  from './field/PublishField.mjs';
import {CALENDAR_LEVELS} from './shareCard.mjs';

const t = translator('community', 'calendar');

/**
 * @summary Create or edit a resource: a Calendar in a resource group (GOUI ResourceWindow)
 */
class ResourceDialog extends Dialog {
    static config = {
        className : 'GO.community.calendar.ResourceDialog',
        cls       : ['go-cal-form-dialog'],
        entityName: 'Calendar',
        title     : t('Resource'),
        wrapperStyle: {height: '75vh', width: '500px'}
    }

    construct(config) {
        config.values = {color: '69554f', includeInAvailability: 'all', ...(config.values || {})};
        super.construct(config)
    }

    /**
     * @summary Group, name, colour, description and the publish switch.
     */
    createFormItems() {
        return [{
            module       : LocalCombo,
            name         : 'groupId',
            labelText    : t('Group'),
            labelPosition: 'inline',
            required     : true,
            flex         : 'none',
            displayField : 'name',
            valueField   : 'id',
            store        : {keyProperty: 'id', data: calendarData.resourceGroups.map(g => ({id: g.id, name: g.name}))}
        },
        {module: TextField, name: 'name', labelText: t('Name'), labelPosition: 'inline', required: true, flex: 'none'},
        {module: ColorField, name: 'color', labelText: t('Color'), palette: true, flex: 'none'},
        {module: TextArea, name: 'description', labelText: t('Description'), labelPosition: 'inline', flex: 'none'},
        // GOUI: only the admins of a resource may publish it
        {module: PublishField, reference: 'publishField', flex: 'none'}]
    }

    /**
     * @summary Adds the Permissions card with the calendar levels and shows the publish switch of a loaded resource.
     */
    async onConstructed() {
        await super.onConstructed();

        let me = this;

        me.addSharePanel({levels: CALENDAR_LEVELS()});
        me.form.on('beforeload', ({data}) => {data.groupId != null && (data.groupId = String(data.groupId))});
        me.form.on('load', ({data}) => me.getReference('publishField').setCalendar(data, !!data.myRights?.mayAdmin))
    }
}

export default Neo.setupClass(ResourceDialog);
