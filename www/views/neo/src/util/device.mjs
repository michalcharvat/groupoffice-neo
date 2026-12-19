/**
 * Device checks for the App worker (classic GO.util.isMobileOrTablet(), isMobileScreenSize()). Prefer CSS (a
 * container query, as GO.modules.ModulePanel) where the layout alone changes; these are for behaviour, such as
 * opening a full-screen dialog instead of a menu.
 */

/**
 * The widest window that counts as a phone: GOUI $breakpointSmall, where GO.modules.ModulePanel shows one panel at a
 * time
 * @type {Number}
 */
export const PHONE_WIDTH = 576;

/**
 * @summary Whether the device has a touch screen (a phone or a tablet, classic GO.util.isMobileOrTablet()).
 * @returns {Boolean}
 */
export function isMobile() {
    return !!Neo.config.hasTouchEvents
}

/**
 * @summary Whether a browser window is as narrow as a phone (at most PHONE_WIDTH CSS px).
 * @param {String} windowId the window, e.g. a component's windowId
 * @returns {Promise<Boolean>}
 */
export async function isPhone(windowId) {
    const {innerWidth} = await Neo.Main.getWindowData({windowId});

    return innerWidth <= PHONE_WIDTH
}

/**
 * @summary Follows whether the window of a component is as narrow as a phone (at most PHONE_WIDTH CSS px): calls
 * `fn(phone)` once the component is mounted in a viewport (in a dialog: the viewport of its window) and again whenever
 * that changes with the viewport's size.
 * Through the viewport's resize, not Neo.plugin.Responsive (that one attaches its mounted listener twice).
 *
 *     this.stopWatchPhone = watchPhone(this, phone => this.toggleCls('my-phone', phone))
 * @param {Neo.component.Base} component
 * @param {Function} fn (phone: Boolean) => void
 * @returns {Function} stops watching; call it in the component's destroy()
 */
export function watchPhone(component, fn) {
    let viewport = null,
        phone    = null;

    const report   = width => {
              const value = width <= PHONE_WIDTH;

              value !== phone && !component.isDestroyed && fn(phone = value)
          },
          onResize = ({rect}) => rect?.width && report(rect.width),
          bind     = async mounted => {
              // a floating dialog hangs off document.body: the viewport of its window
              const found = mounted && (component.up({ntype: 'viewport'}) ||
                  Neo.manager.Component.find({ntype: 'viewport', windowId: component.windowId}, null, true));

              if (!found || found === viewport) return;

              viewport?.un('resize', onResize);
              viewport             = found;
              found.monitorSize    = true;
              found.on('resize', onResize);

              const rect = await found.getDomRect().catch(() => null);

              // a later bind (another viewport) or a resize took over meanwhile
              viewport === found && rect?.width && report(rect.width)
          },
          unobserve = component.observeConfig(component, 'mounted', bind);

    component.mounted && bind(true);

    return () => {
        unobserve();
        viewport?.un('resize', onResize);
        viewport = null
    }
}

/**
 * @summary Keeps `go-phone` on the body of a viewport's window while that window is at most PHONE_WIDTH wide: the
 * phone breakpoint for module CSS, which has no go.phone mixin (docs/neo-phone-breakpoint.md). On the body, so it
 * reaches dialogs too. GO.view.Viewport and GO.view.PopupView (a popped-out window) call it.
 * @param {Neo.container.Viewport} viewport
 * @returns {Function} stops; call it in the viewport's destroy()
 */
export function watchPhoneBodyCls(viewport) {
    return watchPhone(viewport, phone => Neo.applyDeltas(viewport.windowId, {
        id : 'document.body',
        cls: {[phone ? 'add' : 'remove']: ['go-phone']}
    // the window closed meanwhile
    }).catch(() => {}))
}
