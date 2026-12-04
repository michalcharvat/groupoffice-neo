import ModuleRegistry from './ModuleRegistry.mjs';
import {writeText} from './clipboard.mjs';
import MenuList from './menu/List.mjs';
import {notify, notifyError} from './Notify.mjs';
import {t} from './Translate.mjs';
import {callto} from './util.mjs';

/**
 * A click on a phone number (ExtJS go.util.callto() and the modules that replace it).
 *
 * Without `phoneActions` of the modules the user has access to it calls the number; with them a menu
 * at the link offers Call, Copy to clipboard and the module items. A handler gets the phone and the
 * owner, so it can notify(owner, ...) in the window of the click:
 *
 *     ModuleRegistry.register({..., phoneActions: [{text: t('Send to my phone'), icon: 'notifications',
 *         handler: async ({number, name}, owner) => {
 *             await client.call('sf/ntfy/Ntfy/sendCallToMe', {number, name});
 *             owner.isDestroyed || notify(owner, t('Sent to your phone'))
 *         }}]});
 *
 *     phoneClick(this, {target: linkDomId, entity: 'Contact', id: contact.id, number, name: contact.name})
 */

/**
 * @summary A phone number with everything but digits and "+" stripped, as the ExtJS address book passes it.
 * @param {String} number
 * @returns {String}
 */
export function phoneDigits(number) {
    return String(number ?? '').replace(/[^0-9+]/g, '')
}

/**
 * @summary The menu items for a phone number: Call, Copy to clipboard, then the module actions.
 * @param {Object} owner component {appName, windowId}
 * @param {Object} phone {entity, id, number, name}
 * @param {Object[]} actions phoneActions items {text, icon, handler(phone, owner)}
 * @returns {Object[]} GO.menu.List items
 */
export function phoneMenuItems(owner, phone, actions) {
    const args = {...phone, number: phoneDigits(phone.number)},
          // the menu ignores what a handler returns: a failure would go unnoticed
          safe = fn => async () => {
              try {
                  await fn()
              } catch (e) {
                  // the view closed while the action was pending: no toast in a window it left
                  owner.isDestroyed || notifyError(owner, e)
              }
          };

    return [
        {text: t('Call'), icon: 'phone', handler: () => callto(owner, args.number)},
        {text: t('Copy to clipboard'), icon: 'content_copy', handler: safe(async () => {
            const copied = await writeText(owner.windowId, args.number);

            owner.isDestroyed || notify(owner, copied ? t('Phone copied to clipboard') : t('Sorry, the text could not be copied to the clipboard'))
        })},
        ...actions.map(({text, icon, handler}) => ({text, icon, handler: safe(() => handler(args, owner))}))
    ]
}

/**
 * The open phone menu per owner: a click on the link counts as inside the menu, so it doesn't close it
 * @type {WeakMap<Object, GO.menu.List>}
 */
const openMenus = new WeakMap();

/**
 * @summary Calls a phone number, or with module phoneActions shows the phone menu at the link; a click
 * while the owner's menu is open closes it instead (again on the same link) or moves it.
 * @param {Object} owner component {appName, windowId}
 * @param {Object} phone {target (DOM id of the link), entity, id, number, name}
 * @returns {GO.menu.List|Promise<Boolean>|null} the menu, callto()'s promise, or null when it closed the menu
 */
export function phoneClick(owner, {target, ...phone}) {
    const actions = ModuleRegistry.getConfigs('phoneActions').flat(),
          open    = openMenus.get(owner);

    openMenus.delete(owner);

    if (open && !open.isDestroyed) {
        // it destroys itself once unmounted (MenuList.showAt())
        open.hidden = true;

        if (open.align?.target === target) {
            return null
        }
    }

    if (!actions.length) {
        return callto(owner, phoneDigits(phone.number))
    }

    const menu = MenuList.showAt({appName: owner.appName, windowId: owner.windowId, target, align: {edgeAlign: 't0-b0'}, items: phoneMenuItems(owner, phone, actions)});

    openMenus.set(owner, menu);
    return menu
}
