import Button         from '../../button/Button.mjs';
import PasswordPrompt from '../../PasswordPrompt.mjs';
import TextWindow     from '../../TextWindow.mjs';
import Toolbar        from '../../../node_modules/neo.mjs/src/toolbar/Base.mjs';
import WaitDialog     from '../../WaitDialog.mjs';
import Page, {output, p} from './Page.mjs';

/**
 * @summary A fake server call that answers after a moment.
 * @param {*} [answer] resolves with it
 * @param {String|null} [error] rejects with this message
 * @param {Number} [ms=1500]
 * @returns {Promise<*>}
 */
function fakeCall(answer, error = null, ms = 1500) {
    return new Promise((resolve, reject) => setTimeout(() => error ? reject(new Error(error)) : resolve(answer), ms))
}

const LOG = Array.from({length: 60}, (_, i) => `2026-11-30 10:${String(i).padStart(2, '0')}:00 openvpn[123]: <client ${i}> peer connection initiated with [AF_INET]10.0.0.${i}:1194 and a long line that wraps in the pre view`).join('\n');

/**
 * @summary Dev demo: GO.WaitDialog (wait around one server call), GO.TextWindow (server text as pre,
 * read-only code, editable code with save) and GO.PasswordPrompt allowEmpty.
 * @class GO.dev.demo.WaitDialog
 * @extends GO.dev.demo.Page
 */
class WaitDialogDemo extends Page {
    static config = {
        /**
         * @member {String} className='GO.dev.demo.WaitDialog'
         * @protected
         */
        className: 'GO.dev.demo.WaitDialog',
        heading  : 'Wait dialog and text window'
    }

    /**
     * @summary The demo buttons and the output line.
     * @returns {Object[]}
     */
    pageItems() {
        const me  = this,
              cfg = () => ({appName: me.appName, windowId: me.windowId}),
              show = text => me.getReference('output').text = text,
              button = (text, handler) => ({module: Button, ui: 'secondary', text, handler: () => {
                  Promise.resolve(handler()).then(r => r !== undefined && show(JSON.stringify(r)), e => show('rejected: ' + e.message))
              }});

        return [
            p('WaitDialog.run() puts a modal wait dialog around one server call (no close, no Escape while it runs). TextWindow.show() opens server text at once and fills it when it loads. PasswordPrompt.ask({allowEmpty: true}) accepts an empty password.'),
            {
                module: Toolbar,
                layout: {ntype: 'hbox', align: 'center', wrap: 'wrap'},
                cls   : ['go-gap-sm'],
                style : {padding: 0},
                items : [
                    button('Wait: success', () => WaitDialog.run({...cfg(), title: 'Install', text: 'Installing...', icon: 'download', successText: 'Installed'}, () => fakeCall({output: ['line 1', 'line 2']}))),
                    button('Wait: no success state', () => WaitDialog.run({...cfg(), title: 'Status', text: 'Reading status...', icon: 'info', successText: null}, () => fakeCall('active (running)'))),
                    button('Wait: error', () => WaitDialog.run({...cfg(), title: 'Start', text: 'Starting...', icon: 'play_arrow'}, () => fakeCall(null, 'Failed to start openvpn@server.service'))),
                    button('Install, then output', async () => {
                        const {output} = await WaitDialog.run({...cfg(), title: 'Install', text: 'Installing...', icon: 'download', successText: 'Installed'}, () => fakeCall({output: ['Reading package lists...', 'openvpn is already the newest version', '<script>not run</script>']}));
                        TextWindow.show({...cfg(), title: 'Installation output', text: output.join('\n')})
                    }),
                    button('Text: pre, loads', () => {TextWindow.show({...cfg(), title: 'Server status', load: () => fakeCall(LOG, null, 800)})}),
                    button('Text: log (read-only)', () => {TextWindow.show({...cfg(), title: 'Server log', width: 800, height: 600, mode: 'txt', load: () => fakeCall(LOG, null, 800)})}),
                    button('Text: config (save)', () => {TextWindow.show({...cfg(), title: 'Server config', width: 800, height: 600, mode: 'txt',
                        load: () => fakeCall('port 1194\nproto udp\ndev tun\n', null, 800),
                        // a refused directive keeps the window open with the message
                        save: text => fakeCall(null, /^\s*script-security/m.test(text) ? 'Directive "script-security" is not allowed' : null)})}),
                    // shows what came back, never the password itself
                    button('Password (empty allowed)', async () => {
                        const password = await PasswordPrompt.ask({...cfg(), title: 'Download certificate', message: 'Enter password if required', allowEmpty: true});
                        show(password === null ? 'cancelled' : password === '' ? 'empty password' : `password of ${password.length} characters`)
                    })
                ]
            },
            output()
        ]
    }
}

export default Neo.setupClass(WaitDialogDemo);
