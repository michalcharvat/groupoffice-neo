import AutocompleteField from '../../../../../../../../views/neo/src/form/AutocompleteField.mjs';
import client       from '../../../../../../../../views/neo/src/jmap/Client.mjs';
import {translator} from '../../../../../../../../views/neo/src/Translate.mjs';

const t = translator('community', 'calendar');

/**
 * @summary Location of an event (GOUI LocationField): free text that grows with its lines,
 * suggests addresses of contacts while typing, opens a URL location in the browser.
 *
 * Value: the text.
 * @class GO.community.calendar.field.LocationField
 * @extends GO.form.AutocompleteField
 */
class LocationField extends AutocompleteField {
    static config = {
        className     : 'GO.community.calendar.field.LocationField',
        name          : 'location',
        forceSelection: false,
        multiline     : true,
        displayField  : 'address',
        valueProperty : 'address',
        limit         : 20,
        menuItem      : record => ({text: record.name, detail: record.address, icon: 'location_on'}),
        buttons       : [{
            icon   : 'open_in_browser',
            title  : t('Open'),
            hidden : value => !/^https?:\/\//.test(value || ''),
            handler: function(value) {
                Neo.Main.windowOpen({url: value, windowName: '_blank', windowId: this.windowId})
            }
        }]
    }

    /**
     * @summary The label, and the open button bound to this field.
     * @param {Object} config
     */
    construct(config) {
        config.labelText ??= t('Location');
        config.fetch     ??= LocationField.addresses;
        super.construct(config);
        this.buttons = this.buttons.map(button => ({...button, handler: button.handler.bind(this)}))
    }

    /**
     * @summary The addresses of the contacts found by the text, one suggestion each.
     * @param {String} text
     * @returns {Promise<Object[]>} {name, address}
     */
    static async addresses(text) {
        const {list} = await client.queryGet('Contact', {filter: {text}, limit: 50, properties: ['id', 'name', 'addresses']}),
              result = [];

        list.forEach(c => (c.addresses || []).forEach(a => {
            a.formatted && result.push({name: c.name, address: a.formatted.replace(/\n/g, ', ')})
        }));

        return result
    }

    /**
     * @summary The text, '' for none.
     * @returns {String}
     */
    getSubmitValue() {
        return this.value || ''
    }
}

export default Neo.setupClass(LocationField);
