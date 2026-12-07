/**
 * @summary Runs fn when the browser window of a component gets the focus back (classic `window` `focus`, e.g. sf/pohoda
 * reloading its list for what cron jobs changed meanwhile). neo's main thread reports the focus to the App worker
 * (`windowFocus` of `Neo.currentWorker`); this keeps the reports of the component's own window.
 *
 *     onWindowFocus(this, () => this.getReference('grid').store.load())
 *
 * The listener goes away with the component (at the next focus after its destroy) or through the returned function.
 * Without push (`sseEnabled` false) this is how a list sees server changes; with push the `stateChange` reload covers
 * most of them.
 * @param {Neo.component.Base} component
 * @param {Function} fn gets `{windowId}`
 * @returns {Function} removes the listener
 */
export function onWindowFocus(component, fn) {
    const worker = Neo.currentWorker,
          off    = () => worker.un('windowFocus', handler),
          handler = data => {
              if (component.isDestroyed) {
                  off();
                  return
              }

              data?.windowId === component.windowId && fn(data)
          };

    worker.on('windowFocus', handler);
    return off
}
