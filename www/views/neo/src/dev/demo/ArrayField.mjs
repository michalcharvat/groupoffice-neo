import FormGroup     from '../../form/FormGroup.mjs';
import Button         from '../../button/Button.mjs';
import FormContainer from '../../form/FormContainer.mjs';
import FormDemo       from './FormDemo.mjs';
import TextField      from '../../../node_modules/neo.mjs/src/form/field/Text.mjs';

/**
 * @summary Dev demo: GOUI form/ArrayFieldPage + ContainerFieldPage — e-mail addresses as an
 * FormGroup of FormContainer rows, an address as one FormContainer.
 */
class ArrayFieldDemo extends FormDemo {
    static config = {
        className: 'GO.dev.demo.ArrayField',
        intro    : '<p>ContainerField: child fields give one object value. ArrayField: one row field per ' +
                   'array item (buildField). The form sees only the outer field (src/form/nestedFields.mjs). ' +
                   'sortable: true: drag a row by its handle; the chapters each sort their own documents. ' +
                   'dragGroup: drag a document to another chapter; Alt / Ctrl / ⌘ copies it (a copy gets no id).</p>',
        fields   : [{
            module   : TextField,
            name     : 'name',
            labelText: 'Name',
            labelPosition: 'inline'
        }, {
            module: FormContainer,
            name  : 'address',
            cls   : ['go-gap-sm'],
            items : [
                {module: TextField, name: 'street', labelText: 'Street', labelPosition: 'inline', flex: 2},
                {module: TextField, name: 'city', labelText: 'City', labelPosition: 'inline', flex: 1, required: true}
            ]
        }, {
            module    : FormGroup,
            name      : 'emailAddresses',
            reference : 'emails',
            cls       : ['go-gap-sm'],
            sortable  : true,
            buildField: () => ({
                module: FormContainer,
                cls   : ['go-gap-sm'],
                items : [
                    FormGroup.dragHandle(),
                    {module: TextField, name: 'type', labelText: 'Type', labelPosition: 'inline', width: 120},
                    {module: TextField, name: 'email', labelText: 'E-mail', labelPosition: 'inline', flex: 1, inputType: 'email'},
                    FormGroup.removeButton()
                ]
            })
        }, {
            module : Button,
            ui     : 'secondary',
            icon   : 'add',
            text   : 'Add e-mail address',
            flex   : 'none',
            style  : {alignSelf: 'start'},
            // the form (the button's parent) holds the FormGroup
            handler: data => data.component.parent.getReference('emails').addValue({type: 'work', email: ''})
        }, {
            module    : FormGroup,
            name      : 'chapters',
            sortable  : true,
            cls       : ['go-gap-sm'],
            // a sortable FormGroup in each row of another
            buildField: () => ({
                module: FormContainer,
                layout: {ntype: 'vbox', align: 'stretch'},
                cls   : ['go-gap-xs'],
                items : [{
                    ntype : 'container',
                    layout: {ntype: 'hbox', align: 'start'},
                    cls   : ['go-gap-sm'],
                    items : [FormGroup.dragHandle(), {module: TextField, name: 'title', labelText: 'Chapter', labelPosition: 'inline', flex: 1}]
                }, {
                    module    : FormGroup,
                    name      : 'documents',
                    dragGroup : 'documents',
                    // a moved or copied document is a new one
                    dropValue : ({id, ...value}) => value,
                    // an empty chapter still has room to drop on
                    cls       : ['go-gap-xs'],
                    style     : {paddingLeft: '32px', minHeight: '24px'},
                    buildField: () => ({
                        module: FormContainer,
                        cls   : ['go-gap-sm'],
                        items : [
                            FormGroup.dragHandle(),
                            {module: TextField, name: 'id', labelText: 'Id', labelPosition: 'inline', width: 60, readOnly: true},
                            {module: TextField, name: 'name', labelText: 'Document', labelPosition: 'inline', flex: 1}
                        ]
                    })
                }]
            })
        }],
        sample: {
            name          : 'Jane Doe',
            address       : {street: 'Main street 1', city: 'Utrecht'},
            emailAddresses: [{type: 'work', email: 'jane@example.com'}, {type: 'home', email: 'jane@home.example'}],
            chapters      : [
                {title: 'Introduction', documents: [{id: 1, name: 'Scope'}, {id: 2, name: 'Terms'}]},
                {title: 'Procedures', documents: [{id: 3, name: 'Mooring'}, {id: 4, name: 'Bunkering'}, {id: 5, name: 'Waste'}]},
                {title: 'Appendix', documents: []}
            ]
        }
    }
}

export default Neo.setupClass(ArrayFieldDemo);
