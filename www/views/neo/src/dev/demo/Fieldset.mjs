import Button      from '../../button/Button.mjs';
import FormDemo    from './FormDemo.mjs';
import TextField   from '../../../node_modules/neo.mjs/src/form/field/Text.mjs';
import Fieldset, {fieldset} from '../../form/fieldset.mjs';
import {fieldRow}  from '../../form/fieldRow.mjs';

/**
 * @summary Dev demo: GO.form.Fieldset, collapsible fieldsets whose title follows a field, and
 * Fieldset.toggleAll() (form builder "Collapse all"), framed fieldsets with a fieldRow() each.
 */
class FieldsetDemo extends FormDemo {
    static config = {
        className: 'GO.dev.demo.Fieldset',
        intro    : '<p>The legend of a collapsible fieldset is a button (Tab, Enter, Space). Folded fields keep their values: getValues() lists them. The first title follows its field; Collapse all folds every fieldset, or unfolds them when all are folded. The framed ones (<code>framed: true</code>) hold a <code>fieldRow()</code>: the fields share the row and wrap once one would get narrower than 16rem.</p>',
        fields   : [
            {module: Button, ui: 'secondary', text: 'Collapse all', flex: 'none', style: {alignSelf: 'start'}, handler: 'up.onCollapseAll'},
            fieldset('Group Title', [{
                module: TextField, name: 'title', labelText: 'Group Title',
                listeners: {change: 'up.onTitleChange'}
            }], {collapsible: true, reference: 'titled'}),
            fieldset('Signing', [{module: TextField, name: 'signer', labelText: 'Signer'}], {collapsible: true, collapsed: true}),
            fieldset('Plain', [{module: TextField, name: 'note', labelText: 'Note'}]),
            fieldset('Question 1', [fieldRow([
                {module: TextField, name: 'q1', labelText: 'Question', labelPosition: 'inline'},
                {module: TextField, name: 'a1', labelText: 'Answer', labelPosition: 'inline'},
                {module: TextField, name: 'c1', labelText: 'Comment', labelPosition: 'inline'}
            ])], {framed: true}),
            fieldset('Question 2', [fieldRow([
                {module: TextField, name: 'q2', labelText: 'Question', labelPosition: 'inline'},
                {module: TextField, name: 'a2', labelText: 'Answer', labelPosition: 'inline'},
                {module: TextField, name: 'c2', labelText: 'Comment', labelPosition: 'inline'}
            ])], {framed: true, collapsible: true})
        ],
        sample: {title: 'Engine room', signer: 'Chief', note: 'Not collapsible', q1: 'Lights checked', a1: 'Yes', q2: 'Bilge dry', a2: 'No'}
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
