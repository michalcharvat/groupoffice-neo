import Window, {headerTools} from './Window.mjs';
import {t} from './Translate.mjs';

/**
 * @summary Header with the close tool; WaitDialog.scss hides it until the error state (go-wait-error).
 * @returns {Object} headerConfig
 */
function closeToolForErrors() {
    const header = headerTools('close');

    header.actions.forEach(action => action.cls = ['go-wait-dialog-close']);
    return header
}

/**
 * @summary Modal wait dialog around one long server call: icon, text and an indeterminate bar.
 *
 * While the call runs the dialog has no close tool and ignores Escape. On success it shows a check
 * and the success text and closes itself after a moment; on an error it shows the error icon and the
 * message and becomes closable. Classic counterpart: the ProgressDialog of sf/openvpn and sf/wireguard.
 *
 *     const result = await WaitDialog.run({appName, windowId, title: t('Install'), text: t('Installing...'), icon: 'download'},
 *         () => client.call('sf/openvpn/Server/install'))
 *
 * The promise of run() rejects with the call's error while the dialog shows it: the caller does not
 * report it again.
 * @class GO.WaitDialog
 * @extends GO.Window
 */
class WaitDialog extends Window {
    /**
     * How long the success state stays before the dialog closes itself, ms
     * @member {Number} successDelay=1500
     */
    static successDelay = 1500

    /**
     * appName/windowId of the runs in progress (see run()), so a second click on the launch button before the mask is up
     * does not start the call again
     * @member {Set<String>} pending
     * @protected
     */
    static pending = new Set()

    static config = {
        /**
         * @member {String} className='GO.WaitDialog'
         * @protected
         */
        className: 'GO.WaitDialog',
        cls      : ['go-confirm-dialog', 'go-wait-dialog'],
        modal    : true,
        // Tab must not reach the page behind the mask while the call runs
        trapFocus: true,
        // the close tool shows up in the error state (showError())
        headerConfig: closeToolForErrors(),
        resizable: false,
        draggable: false,
        title    : t('Processing...'),
        // no animateTarget: position explicitly, .neo-floating parks it off-screen
        wrapperStyle: {left: 'calc(50vw - 200px)', top: '30vh', width: '400px'},
        containerConfig: {
            layout: {ntype: 'vbox', align: 'stretch'}
        },
        /**
         * Material icon of the action, shown above the bar while the call runs
         * @member {String} icon='hourglass_empty'
         */
        icon: 'hourglass_empty',
        /**
         * Status text under the icon, plain text
         * @member {String|null} message=null
         */
        message: null
    }

    /**
     * True while the call runs: no close tool, Escape ignored
     * @member {Boolean} running=true
     */
    running = true

    /**
     * @summary Builds the icon, the status text and the bar.
     * @param {Object} config
     */
    construct(config) {
        super.construct(config);

        let me = this;

        me.items = [{
            ntype    : 'component',
            reference: 'icon',
            tag      : 'i',
            cls      : ['go-icon', 'go-wait-dialog-icon'],
            flex     : 'none',
            text     : me.icon
        }, {
            ntype    : 'component',
            reference: 'status',
            cls      : ['go-confirm-text', 'go-wait-dialog-text'],
            flex     : 'none',
            // the one tabbable item while the call runs: takes the focus (focusOnArrival()) and holds the
            // trapFocus wrap, so Tab, Enter and Escape stay out of the page behind the mask
            vdom     : {tabIndex: 0, role: 'status'},
            text     : me.message || t('Please wait...')
        }, {
            ntype: 'component',
            cls  : ['go-wait-dialog-bar'],
            flex : 'none',
            vdom : {role: 'progressbar', cn: [{cls: ['go-wait-dialog-bar-value']}]}
        }]
    }

    /**
     * @summary Takes the focus to the status text: the dialog has no field, and the close tool is hidden while
     * the call runs, so the focus would stay on the button behind the mask that started the call.
     * @protected
     */
    focusOnArrival() {
        const status = this.getReference('status');

        status && this.focus(status.id)
    }

    /**
     * @summary Escape does nothing while the call runs.
     * @param {Object} [data] keydown data
     */
    onEscape(data) {
        !this.running && super.onEscape(data)
    }

    /**
     * Called once when the dialog is destroyed (run() waits on it: neo's destroy() fires no close)
     * @member {Function|null} onDestroy=null
     * @protected
     */
    onDestroy = null

    destroy(...args) {
        this.onDestroy?.();
        super.destroy(...args)
    }

    /**
     * @summary Switches to the success or error state: icon, text, colour of the bar.
     * @param {'success'|'error'} state
     * @param {String} icon Material icon
     * @param {String} text plain text
     * @protected
     */
    showState(state, icon, text) {
        const me = this;

        me.running = false;
        me.getReference('icon').text   = icon;
        me.getReference('status').text = text;
        me.addCls('go-wait-' + state)
    }

    /**
     * @summary The success state: a check and the text.
     * @param {String} text
     */
    showSuccess(text) {
        this.showState('success', 'check_circle', text)
    }

    /**
     * @summary The error state: the error icon and the message; the dialog becomes closable.
     * @param {String} text
     */
    showError(text) {
        this.showState('error', 'error', text)
    }

    /**
     * @summary Runs one call behind a wait dialog.
     * @param {Object} config appName, windowId, title, text (status text), icon (Material icon),
     *     successText (shown before the dialog closes itself; null: closes as soon as the call answers);
     *     one run at a time per browser window, the dialog is modal
     * @param {Function} fn returns the promise of the call
     * @returns {Promise<*>} the call's result, after the dialog closed; rejects with the call's error
     *     while the dialog shows it, and at once, without a dialog or the call, while a run of the same
     *     window is in progress
     */
    static async run({text, successText, ...config}, fn) {
        // windowId left out is the default window (null), as passed explicitly
        const key = `${config.appName}/${config.windowId ?? null}`;

        if (WaitDialog.pending.has(key)) {
            throw new Error(t('The action is already running'))
        }

        WaitDialog.pending.add(key);

        try {
            return await WaitDialog.runDialog(text, successText, config, fn)
        } finally {
            WaitDialog.pending.delete(key)
        }
    }

    /**
     * @summary run() without the pending check.
     * @param {String} text
     * @param {String|null|undefined} successText
     * @param {Object} config
     * @param {Function} fn
     * @returns {Promise<*>}
     * @protected
     */
    static async runDialog(text, successText, config, fn) {
        const dialog = Neo.create(WaitDialog, {...config, message: text});
        let result;

        // the call starts once the dialog and its mask are on the page and the focus is in it (focusOnArrival()
        // runs right before 'mounted'): before that, Tab and a click still reach the button that started the call
        // A dialog closed or destroyed before it mounted (its browser window went away) never runs the call;
        // close is listened to as well, an animated close destroys the dialog only later
        if (!Neo.config.unitTestMode && !await new Promise(resolve => {
            dialog.onDestroy = () => resolve(false);
            dialog.on({mounted: () => resolve(true), close: () => resolve(false)})
        })) {
            throw new Error(t('The dialog was closed before the action started'))
        }

        try {
            result = await fn()
        } catch (e) {
            dialog.isDestroyed || dialog.showError(e?.message || (e != null && String(e)) || t('Error'));
            throw e
        }

        if (successText !== null && !dialog.isDestroyed) {
            dialog.showSuccess(successText ?? t('Complete!'));
            await new Promise(resolve => setTimeout(resolve, WaitDialog.successDelay))
        }

        dialog.isDestroyed || dialog.close();
        return result
    }
}

export default Neo.setupClass(WaitDialog);
