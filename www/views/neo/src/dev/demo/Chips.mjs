import Chips from '../../form/Chips.mjs';
import ChipsField from '../../form/ChipsField.mjs';
import FormDemo   from './FormDemo.mjs';
import client     from '../../jmap/Client.mjs';

/**
 * @summary Dev demo: GOUI form/ChipsFieldPage — plain text chips, and user ids shown by name
 * (textInputToValue / chipRenderer over JMAP), coloured chips, and Chips over an entity (with createNew).
 */
class ChipsDemo extends FormDemo {
    static config = {
        className: 'GO.dev.demo.Chips',
        intro    : '<p>Type and press Enter, "," or ";". Backspace in the empty input removes the last chip.</p>',
        fields   : [{
            module     : ChipsField,
            name       : 'tags',
            labelText  : 'Tags',
            placeholder: 'Add a tag…',
            required   : true
        }, {
            module          : ChipsField,
            name            : 'userIds',
            labelText       : 'Users (type a name, value = user id)',
            hint            : 'textInputToValue: User/query by text, chipRenderer: User/get displayName',
            textInputToValue: async text => {
                const {ids} = await client.call('User/query', {filter: {text}, limit: 1});
                return ids[0] ? Number(ids[0]) : null
            },
            chipRenderer: async id => {
                const [user] = await client.get('User', [String(id)], ['id', 'displayName']);
                return user?.displayName || '#' + id
            }
        }, {
            module   : Chips,
            name     : 'noteBookIds',
            entity   : 'NoteBook',
            jmapSort : [{property: 'name', isAscending: true}],
            labelText: 'Note books (AutocompleteChips)',
            hint     : '▾ lists the entities (filtered by the typed text), Enter adds the first match'
        }, {
            module      : ChipsField,
            name        : 'colors',
            labelText   : 'Coloured chips (chipRenderer returns {text, color})',
            hint        : 'type a hex colour, e.g. 1565c0 or ffeb3b: the text turns black or white to stay readable',
            chipRenderer: value => ({text: value, color: value})
        }, {
            module   : Chips,
            name     : 'newNoteBookIds',
            entity   : 'NoteBook',
            jmapSort : [{property: 'name', isAscending: true}],
            labelText: 'Note books (createNew)',
            hint     : 'type a name, ▾ or ArrowDown: "Create \'…\'" creates a real note book; Enter creates unless one has exactly that name',
            createNew: async text => {
                const {created} = await client.set('NoteBook', {create: {n: {name: text}}});
                return created.n.id
            }
        }, {
            module   : Chips,
            name     : 'noteIds',
            entity   : 'Note',
            clickable: true,
            labelText: 'Notes (clickable: true)',
            hint     : 'a click on a chip opens the note, × still removes it'
        }],
        sample: {tags: ['red', 'green'], userIds: [1], colors: ['1565c0', 'ffeb3b'], noteBookIds: [], newNoteBookIds: [], noteIds: []}
    }
}

export default Neo.setupClass(ChipsDemo);
