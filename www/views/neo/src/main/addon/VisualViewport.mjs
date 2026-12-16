import Base from '../../../node_modules/neo.mjs/src/main/addon/Base.mjs';

/**
 * @summary Marks the page while the on-screen keyboard is open: `go-keyboard-open` on `<html>`.
 *
 * The keyboard shrinks the visual viewport, not the layout viewport, and only the main thread sees it
 * (`window.visualViewport`). A class lets CSS hide what would ride on top of the keyboard, e.g.
 * GO.navigation.BottomNavigationBar, without a round trip to the App worker.
 * Loaded per window: await Neo.Main.importAddon({name: 'WS/VisualViewport', windowId})
 * @class GO.main.addon.VisualViewport
 * @extends Neo.main.addon.Base
 */
class VisualViewport extends Base {
    static config = {
        /**
         * @member {String} className='GO.main.addon.VisualViewport'
         * @protected
         */
        className: 'GO.main.addon.VisualViewport',
        // no library files to load
        preloadFilesDelay: false
    }

    /**
     * @summary Follows the visual viewport's size.
     * @param {Object} config
     */
    construct(config) {
        super.construct(config);

        const viewport = window.visualViewport,
              listener = () => this.sync();

        if (viewport) {
            viewport.addEventListener('resize', listener);
            this.removeListener = () => viewport.removeEventListener('resize', listener);
            this.sync()
        }
    }

    /**
     * @summary Removes the listener, so a recreated addon does not add a second one.
     * @param {...*} args
     */
    destroy(...args) {
        this.removeListener?.();
        // a bar hidden now would stay hidden with no listener left to show it again
        document.documentElement.classList.remove('go-keyboard-open');
        super.destroy(...args)
    }

    /**
     * @summary The keyboard is open when the visual viewport lost more than a quarter of the window's height.
     * A pinch zoom shrinks it by `scale` alone, so the height is compared at scale 1.
     * @protected
     */
    sync() {
        const {height, scale} = window.visualViewport;

        document.documentElement.classList.toggle('go-keyboard-open', height * scale < window.innerHeight * .75)
    }
}

export default Neo.setupClass(VisualViewport);
