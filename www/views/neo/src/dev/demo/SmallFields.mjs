import CheckboxGroup          from '../../form/CheckboxGroup.mjs';
import DateField              from '../../form/DateField.mjs';
import LanguageCombo          from '../../form/LanguageCombo.mjs';
import NumberField            from '../../form/NumberField.mjs';
import PasswordGeneratorField from '../../form/PasswordGeneratorField.mjs';
import PasteButtonField       from '../../form/PasteButtonField.mjs';
import RadioGroup             from '../../form/RadioGroup.mjs';
import SelectCountry          from '../../form/SelectCountry.mjs';
import Switch                 from '../../form/Switch.mjs';
import TimeField              from '../../form/TimeField.mjs';
import FormDemo               from './FormDemo.mjs';

const inline = {labelPosition: 'inline', flex: 'none'};

/**
 * @summary Dev demo: the small GO form fields of the ExtJS core (go.form.*): numbers, dates and
 * times in the user's format, a radio group, an id array checkbox group, a switch, the language
 * combo and the password generator and paste fields.
 * @class GO.dev.demo.SmallFields
 * @extends GO.dev.demo.FormDemo
 */
class SmallFieldsDemo extends FormDemo {
    static config = {
        /**
         * @member {String} className='GO.dev.demo.SmallFields'
         * @protected
         */
        className: 'GO.dev.demo.SmallFields',
        intro    : '<p>Number, date and time follow My account → Look &amp; feel (separators, date and time format, first day of the week). getValues() shows what the API gets.</p>',
        fields   : [
            {module: NumberField, name: 'price', labelText: 'Price (2 decimals, ≥ 0)', minValue: 0, ...inline},
            {module: NumberField, name: 'rate', labelText: 'Rate in % (multiplier 100)', multiplier: 100, decimals: 1, ...inline},
            {module: DateField, name: 'dueAt', labelText: 'Due', minValue: '2020-01-01', ...inline},
            {module: TimeField, name: 'startTime', labelText: 'Start (H:i:s)', asInteger: false, ...inline},
            {module: TimeField, name: 'duration', labelText: 'Reminder (seconds)', ...inline},
            {module: RadioGroup, name: 'gender', label: 'Gender', options: [
                {label: 'Unknown', value: null}, {label: 'Male', value: 'M'}, {label: 'Female', value: 'F'}
            ]},
            {module: RadioGroup, name: 'priority', label: 'Priority (required, vertical)', required: true, vertical: true, options: [
                {label: 'Low', value: 1}, {label: 'Normal', value: 0}, {label: 'High', value: 9}
            ]},
            {module: CheckboxGroup, name: 'groups', label: 'Groups (array of ids)', options: [
                {value: 1, label: 'Admins'}, {value: 2, label: 'Everyone'}, {value: 3, label: 'Internal'}
            ]},
            {module: Switch, name: 'enabled', valueLabel: 'Enabled', flex: 'none'},
            {module: LanguageCombo},
            {module: SelectCountry},
            {module: PasswordGeneratorField, labelText: 'Password', ...inline},
            {module: PasteButtonField, name: 'code', labelText: 'Code', ...inline}
        ],
        sample: {price: 1234.5, rate: 0.125, dueAt: '2026-11-29', startTime: '13:05:00', duration: 3900,
                 gender: 'F', priority: '9', groups: ['1', 3], enabled: true, language: 'nl', code: ''}
    }
}

export default Neo.setupClass(SmallFieldsDemo);
