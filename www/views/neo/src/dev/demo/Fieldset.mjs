import Button      from '../../button/Button.mjs';
import FormDemo    from './FormDemo.mjs';
import TextField   from '../../../node_modules/neo.mjs/src/form/field/Text.mjs';
import Fieldset, {fieldset} from '../../form/fieldset.mjs';

/**
 * @summary Dev demo: GO.form.Fieldset, collapsible fieldsets whose title follows a field, and
 * Fieldset.toggleAll() (form builder "Collapse all").
 */
class FieldsetDemo extends FormDemo {
    static config = {
        className: 'GO.dev.demo.Fieldset',
        intro    : '<p>The legend of a collapsible fieldset is a button (Tab, Enter, Space). Folded fields keep their values: getValues() lists them. The first title follows its field; Collapse all folds every fieldset, or unfolds them when all are folded.</p>',
        fields   : [
            {module: Button, ui: 'secondary', text: 'Collapse all', flex: 'none', style: {alignSelf: 'start'}, handler: 'up.onCollapseAll'},
            fieldset('Group Title', [{
                module: TextField, name: 'title', labelText: 'Group Title',
                listeners: {change: 'up.onTitleChange'}
            }], {collapsible: true, reference: 'titled'}),
            fieldset('Signing', [{module: TextField, name: 'signer', labelText: 'Signer'}], {collapsible: true, collapsed: true}),
            fieldset('Plain', [{module: TextField, name: 'note', labelText: 'Note'}])
        ],
        sample: {title: 'Engine room', signer: 'Chief', note: 'Not collapsible'}
    }

    /**
     * @summary Folds or unfolds every collapsible fieldset of the form.
     */
    onCollapseAll() {
        Fieldset.toggleAll(this.getReference('form'))
    }

    /**
     * @summary Shows the field's value as the fieldset title ("Group Title" while empty).
     * @param {Object} data
     */
    onTitleChange({value}) {
        this.getReference('titled').title = value || 'Group Title'
    }
}

export default Neo.setupClass(FieldsetDemo);
