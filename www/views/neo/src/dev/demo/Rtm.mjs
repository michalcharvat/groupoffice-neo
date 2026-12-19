import Button         from '../../button/Button.mjs';
import ModuleRegistry from '../../ModuleRegistry.mjs';
import Page, {code, h3, output, p} from './Page.mjs';
import rtm            from '../../Rtm.mjs';
import {t}            from '../../Translate.mjs';

/**
 * @summary Dev demo: the sf/rtm real-time channel (src/Rtm.mjs). Shows whether the App worker is
 * connected and dispatches a message to a demo handler the way a pushed message is dispatched.
 * @class GO.dev.demo.Rtm
 * @extends GO.dev.demo.Page
 */
class Rtm extends Page {
    static config = {
        className: 'GO.dev.demo.Rtm',
        heading  : t('Real-time channel')
    }

    /**
     * @summary Text, the registration example and the try-it buttons
     * @returns {Object[]}
     */
    pageItems() {
        const me = this;

        return [
            p(t('While sf/rtm is available and configured, the App worker keeps one WebSocket to its Sockudo host (Pusher protocol), signs the private user channel through go/modules/sf/rtm/auth.php and hands each message [package, module, method, args] to the rtm key the module registers.')),
            code(`ModuleRegistry.register({
    package: 'amd',
    name   : 'dms',
    rtm    : {
        onRescanComplete: args => notify(t('Rescan complete'))
    }
});

// PHP
\\go\\modules\\sf\\rtm\\Module::sendMessage([$userId], ['amd', 'dms', 'onRescanComplete', ['folderId' => 5]]);`),
            p(t('sf/rtm handles its own messages: sendEntityChange [entityName, data] fires entityChange {entityName, data} on the Rtm instance, download {path} saves a JMAP download path, download {url} opens an http(s) URL (other schemes are refused).')),
            code(`const off = rtm.on('entityChange', ({entityName, data}) => entityName === 'AmdIotData' && me.addReading(data));
// destroy(): off()`),
            h3(t('Try it')),
            {
                ntype : 'container',
                layout: {ntype: 'hbox', align: 'center'},
                cls   : ['go-gap-sm'],
                items : [{
                    module : Button,
                    ui     : 'secondary',
                    text   : t('Status'),
                    handler: () => me.log(ModuleRegistry.isAvailable('sf', 'rtm') ? (rtm.connected ? t('Connected') : t('Not connected')) : t('sf/rtm is not available'))
                }, {
                    module : Button,
                    ui     : 'secondary',
                    text   : t('Dispatch a message'),
                    handler: () => me.dispatchDemo()
                }, {
                    module : Button,
                    ui     : 'secondary',
                    text   : t('Push an entity'),
                    handler: () => me.entityChangeDemo()
                }]
            },
            output()
        ]
    }

    /**
     * @summary Registers a demo handler and dispatches ['dev', 'rtmdemo', 'hello', …] to it
     */
    dispatchDemo() {
        const me = this;

        ModuleRegistry.register({package: 'dev', name: 'rtmdemo', rtm: {hello: args => me.log('hello ' + JSON.stringify(args))}});

        try {
            rtm.dispatch(['dev', 'rtmdemo', 'hello', {at: new Date().toISOString()}]) || me.log(t('No handler'))
        } finally {
            ModuleRegistry.unregister('rtmdemo')
        }
    }

    /**
     * @summary Dispatches ['sf', 'rtm', 'sendEntityChange', …] and logs the entityChange event it fires
     */
    entityChangeDemo() {
        const me  = this,
              off = rtm.on('entityChange', e => me.log('entityChange ' + JSON.stringify(e)));

        try {
            rtm.dispatch(['sf', 'rtm', 'sendEntityChange', ['AmdIotData', {id: '1', value: 21.5}]])
        } finally {
            off()
        }
    }
}

export default Neo.setupClass(Rtm);
