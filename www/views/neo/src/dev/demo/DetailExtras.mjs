import Panel    from '../../detail/Panel.mjs';
import ReadMore from '../../detail/ReadMore.mjs';
import {notify} from '../../Notify.mjs';

const LONG = Array.from({length: 40}, (_, i) => `Line ${i + 1} of a long note that the read more box cuts off.`).join('<br>');

/**
 * @summary Dev demo: a GO.detail.Panel with scrollToTop, a GO.detail.ReadMore body, an `addMenuItems`
 * item in the "Add link" menu and the createModify card, on a made-up record.
 * @class GO.dev.demo.DetailExtras
 * @extends GO.detail.Panel
 */
class DetailExtras extends Panel {
    static config = {
        /**
         * @member {String} className='GO.dev.demo.DetailExtras'
         * @protected
         */
        className  : 'GO.dev.demo.DetailExtras',
        entityName : 'Note',
        cards      : ['createModify'],
        scrollToTop: true,
        style      : {height: '600px', maxWidth: '640px'}
    }

    /**
     * @summary A long and a short ReadMore; the first offers an extra "Add link" menu item.
     * @returns {Object[]}
     */
    createBody() {
        return [{
            module      : ReadMore,
            reference   : 'longText',
            cls         : ['go-card', 'go-pad'],
            addMenuItems: [{text: 'Demo item from the body', icon: 'star', handler: () => notify(this, 'Demo item')}]
        }, {
            module   : ReadMore,
            reference: 'shortText',
            cls      : ['go-card', 'go-pad']
        }]
    }

    /**
     * @summary Shows a made-up record of the user with id 1.
     */
    onConstructed() {
        super.onConstructed();

        this.setRecord({
            id: 1, name: 'Demo', permissionLevel: 50, createdBy: 1, modifiedBy: 1,
            createdAt: '2026-11-01T09:30:00Z', modifiedAt: '2026-11-28T16:05:00Z'
        })
    }

    /**
     * @summary Fills the ReadMore boxes.
     * @param {Object|null} record
     */
    renderRecord(record) {
        this.getReference('longText').setHtml(record ? LONG : '');
        this.getReference('shortText').setHtml(record ? 'A short text shows whole, without "More".' : '')
    }
}

export default Neo.setupClass(DetailExtras);
