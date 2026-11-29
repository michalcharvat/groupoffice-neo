import Button from '../button/Button.mjs';
import {t} from '../Translate.mjs';

/**
 * @summary Toolbar button that scrolls a detail back to the top; shown only while the detail is
 * scrolled down.
 *
 * GO.detail.Panel adds it with `scrollToTop: true` and points it at its scroller; another host calls
 * setScroller() with the scrolling component.
 *
 * Named after ExtJS go.detail.ScrollToToButton (detail/ScrollToTopButton.js).
 * @class GO.detail.ScrollToTopButton
 * @extends GO.button.Button
 */
class ScrollToTopButton extends Button {
    static config = {
        /**
         * @member {String} className='GO.detail.ScrollToTopButton'
         * @protected
         */
        className: 'GO.detail.ScrollToTopButton',
        icon     : 'arrow_circle_up',
        tooltip  : t('Scroll to top'),
        hidden   : true
    }

    /**
     * Component whose element scrolls, null: none
     * @member {Neo.component.Base|null} scroller=null
     */
    scroller = null

    /**
     * @summary Follows the scroll position of the scrolling component.
     * @param {Neo.component.Base} scroller
     */
    setScroller(scroller) {
        let me = this;

        me.scroller = scroller;
        me.handler  = () => me.scrollToTop();

        scroller.addDomListeners({scroll: me.onScrollerScroll, scope: me})
    }

    /**
     * @summary Shows the button below the first 30 pixels.
     * @param {Object} data neo scroll event
     * @protected
     */
    onScrollerScroll(data) {
        // scroll events of nested scrolling elements (a grid in a card) arrive here as well
        if (data.target?.id === this.scroller.id) {
            this.hidden = !(data.scrollTop > 30)
        }
    }

    /**
     * @summary Scrolls the scroller to the top.
     */
    scrollToTop() {
        let me = this;

        me.scroller && Neo.main.DomAccess.scrollTo({id: me.scroller.id, value: 0, behavior: 'smooth', windowId: me.windowId});
        me.hidden = true
    }
}

export default Neo.setupClass(ScrollToTopButton);
