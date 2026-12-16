import client from '../jmap/Client.mjs';
import {getState, setState} from '../State.mjs';

/**
 * Modules on the phone bottom navigation bar (MainView, <= 576px) when the user picked none
 * @type {String[]}
 */
export const DEFAULT_PHONE_NAV = ['addressbook', 'email', 'notes', 'tasks'];

/**
 * Items before "Menu", which is always last
 * @type {Number}
 */
export const MAX_PHONE_NAV = 4;

const listeners = new Set();

/**
 * @summary A list of module names as the bar takes it: strings, no duplicates, at most MAX_PHONE_NAV.
 * @param {*} names
 * @returns {String[]|null} null when it is no list
 */
export function cleanPhoneNav(names) {
    return Array.isArray(names) ? [...new Set(names.filter(n => typeof n === 'string' && n))].slice(0, MAX_PHONE_NAV) : null
}

/**
 * @summary The user's bottom bar modules (My account → Look & feel), in order, the default when none were saved.
 * Stored per user like the main menu mode (src/State.mjs: this browser and the server). Modules the user may not
 * open are left to the caller (ModuleRegistry.getShown()).
 * @param {String} windowId
 * @returns {Promise<String[]>}
 */
export async function getPhoneNav(windowId) {
    const {modules} = await getState(stateId(), windowId);

    return cleanPhoneNav(modules) || [...DEFAULT_PHONE_NAV]
}

/**
 * @summary Stores the user's bottom bar modules and tells every main view of this worker.
 * @param {String[]} modules
 * @param {String} windowId
 * @returns {Promise<void>}
 */
export async function setPhoneNav(modules, windowId) {
    modules = cleanPhoneNav(modules) || [];

    // setState() takes the value before its first await: the views follow in the same order as the stored values
    const saving = setState(stateId(), {modules}, windowId);

    listeners.forEach(fn => fn(modules));
    await saving
}

/**
 * @param {Function} fn called with the new module names
 * @returns {Function} removes the listener
 */
export function onPhoneNavChange(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn)
}

function stateId() {
    return 'neo-phone-nav-' + (client.user?.id || 0)
}
