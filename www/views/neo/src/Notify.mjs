import '../node_modules/neo.mjs/src/component/Toast.mjs';
import {t} from './Translate.mjs';

/**
 * Toast notifications. Never window.alert(): it blocks the main thread.
 */
export function notify(component, msg, {title=null, iconCls='fa fa-circle-info', closable=false}={}) {
    Neo.toast({
        appName : component.appName,
        windowId: component.windowId,
        msg,
        title,
        iconCls,
        closable,
        maxWidth: 400,
        // GOUI 26 (.goui-alert): at the top, centred
        position: 'top-center'
    })
}

/**
 * Shows an error. An AbortError (an upload or request the user aborted) is not an error to report.
 */
export function notifyError(component, error) {
    if (error?.name === 'AbortError') {
        return
    }

    console.error(error);
    // shown: the app's handler of uncaught rejections does not show it again (apps/go/app.mjs)
    error && typeof error === 'object' && (error.notified = true);
    // a request that timed out or failed carries its own title, "Request error" (GO.jmap.Client)
    notify(component, error?.message || String(error), {title: error?.title || t('Error'), iconCls: 'fa fa-triangle-exclamation', closable: true})
}
