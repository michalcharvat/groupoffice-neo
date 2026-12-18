import {fieldset}    from '../../../../../../../views/neo/src/form/fieldset.mjs';
import SettingsPanel from '../../../../../../../views/neo/src/systemsettings/Panel.mjs';
import {checkField}  from '../../../../../../../views/neo/src/systemsettings/fields.mjs';
import {translator}  from '../../../../../../../views/neo/src/Translate.mjs';

const t = translator('community', 'calendar');

/**
 * Calendar card of System settings (GOUI calendar SystemSettings.ts): whether the birthday calendar is offered
 */
class SystemSettingsPanel extends SettingsPanel {
    static config = {
        className    : 'GO.community.calendar.view.SystemSettingsPanel',
        modulePackage: 'community',
        moduleName   : 'calendar',
        // the calendar reads the setting once per login (data.mjs loadSettings())
        reloadOnSave : true
    }

    createFields() {
        return [fieldset(t('Calendar'), [
            checkField('enableBirthdayCalendar', t('Enable birthday calendar'))
        ])]
    }
}

export default Neo.setupClass(SystemSettingsPanel);
