import Button          from '../../button/Button.mjs';
import RecipientCombo  from '../../form/RecipientCombo.mjs';
import {notify}        from '../../Notify.mjs';
import RecipientPicker from '../../view/RecipientPicker.mjs';
import FormDemo        from './FormDemo.mjs';

/**
 * @summary Dev demo: goui-docs RecipientsField — e-mail recipients as chips with suggestions
 * (users and contacts) and GO.view.RecipientPicker behind the person_add button; the button below opens the
 * picker for one person, searched for "admin" (singleSelect, searchText).
 */
class RecipientsDemo extends FormDemo {
    static config = {
        className: 'GO.dev.demo.Recipients',
        intro    : '<p>Type a name or address: users and contacts with an e-mail address are suggested (arrow keys, Enter). ' +
                   'Typed addresses ("john@example.com", "John Doe &lt;john@example.com&gt;") become chips on Enter, "," or ";". ' +
                   'The person icon opens the picker (users by group, contacts). Invalid addresses are red and fail validation.</p>',
        fields   : [{
            module     : RecipientCombo,
            name       : 'to',
            labelText  : 'To',
            placeholder: 'Add recipients…',
            required   : true
        }, {
            module   : RecipientCombo,
            name     : 'cc',
            labelText: 'Cc (no picker button, initial value)',
            picker   : false,
            value    : [{name: 'Jane Roe', email: 'jane@example.org'}]
        }],
        sample: {to: [{name: 'John Doe', email: 'john@example.com'}, 'not-an-address']},
        extra : [{
            module : Button,
            text   : 'Pick one person (search "admin")',
            handler: 'up.onPickOne'
        }]
    }

    /**
     * @summary Opens the picker for one person, searched for "admin", and shows the choice.
     */
    onPickOne() {
        let me = this;

        Neo.create(RecipientPicker, {
            appName     : me.appName,
            windowId    : me.windowId,
            singleSelect: true,
            searchText  : 'admin',
            listeners   : {select: ({recipients}) => notify(me, recipients.map(r => r.name).join(', '))}
        })
    }
}

export default Neo.setupClass(RecipientsDemo);
