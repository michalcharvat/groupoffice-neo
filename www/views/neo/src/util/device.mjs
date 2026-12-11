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
