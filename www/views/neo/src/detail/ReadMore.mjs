import Container from '../../node_modules/neo.mjs/src/container/Base.mjs';
import Button    from '../button/Button.mjs';
import {t} from '../Translate.mjs';

/**
 * @summary Long text of a detail cut off at a fixed height, with a "More" button that shows the rest.
 *
 * Text shorter than the cut shows whole: the button sits below the cut and is clipped with it, so
 * nothing is measured. New text collapses again.
 *
 *     {module: ReadMore, reference: 'notes'}
 *     notes.setHtml(escapeHtml(contact.notes).replace(/\n/g, '<br>'))   // trusted HTML: escape the data
 *
 * Named after ExtJS go.detail.ReadMore (xtype readmore).
 * @class GO.detail.ReadMore
 * @extends Neo.container.Base
 */
class ReadMore extends Container {
    static config = {
        /**
         * @member {String} className='GO.detail.ReadMore'
         * @protected
         */
        className: 'GO.detail.ReadMore',
        baseCls  : ['go-read-more', 'neo-container'],
        layout   : null,
        items    : [{
            ntype    : 'component',
            reference: 'content',
            cls      : ['go-read-more-content'],
            html     : ''
        }, {
            ntype: 'container',
            cls  : ['go-read-more-more'],
            layout: null,
            items: [{
                module : Button,
                text   : t('More'),
                icon   : 'expand_more',
                handler: 'up.expand'
            }]
        }]
    }

    /**
     * @summary Shows the trusted HTML, cut off again.
     * @param {String} html
     */
    setHtml(html) {
        let me = this;

        me.getReference('content').html = html || '';
        me.removeCls('go-expanded')
    }

    /**
     * @summary Shows the whole text and hides the button.
     */
    expand() {
        this.addCls('go-expanded')
    }
}

export default Neo.setupClass(ReadMore);
