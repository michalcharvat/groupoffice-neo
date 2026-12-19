import Button from '../../button/Button.mjs';
import Page, {code, output, p} from './Page.mjs';
import {t}    from '../../Translate.mjs';

/**
 * @summary Dev demo of the routing: the shell's "#<module>/<path>" and GO.modules.ModulePanel route().
 *
 * GOUI Router (goui-docs Router.ts). The shell (apps/go/view/MainView.mjs) owns the
 * hash. "#<module>/<path>" opens the module's tab and calls route(path) on its main view;
 * GO.modules.ModulePanel route() handles it from the module's ModuleRegistry `routes` and
 * `pathRoutes`. This page gets the rest of "#dev/router/<path>" from the Dev main view (Playground).
 */
class Router extends Page {
    static config = {
        className: 'GO.dev.demo.Router',
        heading  : t('Router')
    }

    /**
     * @summary The explanation, the example module and buttons that route this page.
     * @returns {Object[]}
     */
    pageItems() {
        return [
            p(t('The shell owns the URL hash. For "#<module>/<path>" it opens the tab of the module and calls route(path) on its main view, also when the hash changes later. A GO.modules.ModulePanel routes it itself: the module\'s ModuleRegistry routes give the record paths ("#notes/note/5" shows note 5: east panel, row selected, else loaded by id), pathRoutes the other paths:')),
            code(`ModuleRegistry.register({name: 'notes', routes: {Note: id => 'note/' + id}, ...});

/**
 * @summary Notes main view
 */
class Main extends ModulePanel {
    static config = {
        className : 'GO.community.notes.view.Main',
        pathRoutes: {'^notebook/(\\\\d+)$': 'showNoteBook'}
    }

    /**
     * @summary "#notes/notebook/5"
     */
    showNoteBook([, id]) {
        // shows the note book
    }
}`),
            p(t('To navigate, set the route; the shell then calls route() of the module:')),
            code(`Neo.Main.setRoute({value: 'notes/note/5', windowId: this.windowId})`),
            p(t('Try it: these buttons set "#dev/router/<path>", the Dev main view calls route(path) of this page.')),
            {
                ntype : 'container',
                layout: {ntype: 'hbox', wrap: 'wrap'},
                cls   : ['go-gap-sm'],
                items : ['hello', 'note/5', 'a/b/c'].map(path => ({
                    module : Button,
                    ui     : 'secondary',
                    text   : '#dev/router/' + path,
                    handler: data => Neo.Main.setRoute({value: 'dev/router/' + path, windowId: data.component.windowId})
                }))
            },
            output()
        ]
    }

    /**
     * Called by the Dev main view for "#dev/router/<path>"
     * @param {String} path
     */
    route(path) {
        const [, id] = path.match(/^note\/(\d+)$/) || [];

        this.log(`route('${path}')` + (id ? ` → note id ${id}` : ''))
    }
}

export default Neo.setupClass(Router);
