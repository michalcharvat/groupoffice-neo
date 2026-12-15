import Component from '../../node_modules/neo.mjs/src/component/Base.mjs';
import Container from '../../node_modules/neo.mjs/src/container/Base.mjs';
import List      from '../../node_modules/neo.mjs/src/list/Base.mjs';
import Toolbar   from '../../node_modules/neo.mjs/src/toolbar/Base.mjs';
import ModulePanel from '../modules/ModulePanel.mjs';
import Store     from '../../node_modules/neo.mjs/src/data/Store.mjs';
import MENU      from './menu.mjs';

const STATUS = {
    done: 'demo',
    neo : 'available, no demo yet',
    todo: 'to convert'
};

/** Static strings from menu.mjs only, nothing from the server */
function infoHtml(item) {
    return `<h2>${item.text}</h2>` +
        `<p><span class="go-dev-status go-dev-status-${item.status}">${STATUS[item.status]}</span></p>` +
        '<dl>' +
        (item.neo  ? `<dt>neo</dt><dd>${item.neo}</dd>` : '') +
        (item.goui ? `<dt>GOUI</dt><dd>${item.goui}</dd>` : '') +
        '</dl>'
}

function homeHtml() {
    const items = MENU.filter(item => item.status && item.id !== 'home'),
          count = status => items.filter(item => item.status === status).length;

    return '<h2>Dev</h2>' +
        '<p>Component pages like the GOUI docs (goui-docs/script/MainMenu.ts): one page per GOUI component, ' +
        'with a neo demo once it is converted. Status per component: docs/neo-core-components.md.</p>' +
        `<p><span class="go-dev-status go-dev-status-done">${count('done')} demo</span> ` +
        `<span class="go-dev-status go-dev-status-neo">${count('neo')} available, no demo yet</span> ` +
        `<span class="go-dev-status go-dev-status-todo">${count('todo')} to convert</span></p>`
}

/**
 * Prototype only: Dev module, route "#dev/<id>" with ids from menu.mjs; "#dev/<id>/<sub path>"
 * shows page <id> and calls its route(subPath) when it has one.
 * Pages are created on first visit; a demo that fails to load shows its info page.
 */
class Playground extends ModulePanel {
    static config = {
        className: 'GO.dev.Playground',
        cls      : ['go-dev'],
        // classic layout: menu west, page center, no east; a phone shows one of them (go-mobile-cards)
        regions  : {west: {width: 240}, center: {width: 0}, east: false}
    }

    createWest() {
        return {
            module: Container,
            layout: {ntype: 'vbox', align: 'stretch'},
            items : [this.westTitleBar('Dev'), {
                module      : List,
                reference   : 'menu',
                cls         : ['go-dev-menu'],
                flex        : 1,
                displayField: 'text',
                store       : {
                    module     : Store,
                    keyProperty: 'id',
                    model      : {fields: [
                        {name: 'id', type: 'String'}, {name: 'text', type: 'String'},
                        {name: 'level', type: 'Integer'}, {name: 'header', type: 'Boolean'},
                        {name: 'status', type: 'String'}
                    ]},
                    data       : MENU.map(({id, text, level, header = false, status = ''}) => ({id, text, level, header, status}))
                },
                // static menu texts
                createItemContent(record) {
                    const dot = record.status ? `<span class="go-dev-dot go-dev-status-${record.status}"></span>` : '';
                    return `<span class="go-dev-item go-dev-level-${record.level}${record.header ? ' go-dev-header' : ''}">${dot}${record.text}</span>`
                }
            }]
        }
    }

    createCenter() {
        return {
            module: Container,
            layout: {ntype: 'vbox', align: 'stretch'},
            items : [{
                module: Toolbar,
                flex  : 'none',
                items : [this.showWestButton(), {ntype: 'component', tag: 'h4', cls: ['go-toolbar-title'], reference: 'pageTitle', text: 'Dev'}]
            }, {
                module   : Container,
                reference: 'pages',
                flex     : 1,
                layout   : {ntype: 'card', activeIndex: null}
            }]
        }
    }

    /** id → page component */
    pages = {}

    onConstructed() {
        super.onConstructed?.();
        this.getReference('menu').on('itemClick', this.onMenuClick, this);
        // the shell calls route() for "#dev/…"; plain "#dev" may not
        this.showPage('home').catch(e => console.error('Dev page', e))
    }

    onMenuClick({record}) {
        Neo.Main.setRoute({value: record.id === 'home' ? 'dev' : 'dev/' + record.id, windowId: this.windowId});
        // the current page again: no hashchange, so show it here (phone)
        this.activatePanel('center')
    }

    /**
     * Called by the shell for "#dev/<path>"
     * @param {String} path
     */
    route(path) {
        this.showPage(path || 'home').catch(e => console.error('Dev page', e))
    }

    async showPage(path) {
        let me    = this,
            // "router/hello" → page "router" with the sub path "hello" (longest matching id)
            item  = MENU.filter(entry => !entry.header && (path === entry.id || path.startsWith(entry.id + '/')))
                        .sort((a, b) => b.id.length - a.id.length)[0] || MENU[0],
            sub   = path.length > item.id.length ? path.slice(item.id.length + 1) : '',
            cards = me.getReference('pages'),
            menu  = me.getReference('menu');

        me.currentId  = item.id;
        me.currentSub = sub;
        // a string would be taken as a vdom id: pass the record
        menu.selectionModel.select(menu.store.get(item.id));

        if (!me.pages[item.id]) {
            const config = await me.createPageConfig(item);

            if (me.isDestroyed) {
                return
            }

            // another call may have created it meanwhile
            me.pages[item.id] ||= cards.add(config)
        }

        // only the latest route: a page created by an earlier call gets the latest sub path
        if (me.currentId === item.id) {
            cards.layout.activeIndex = cards.indexOf(me.pages[item.id]);
            me.getReference('pageTitle').text = item.text;
            // phone: show the page, not the menu
            me.activatePanel('center');
            // a page may handle its own sub path, see demo/Router.mjs
            me.pages[item.id].route?.(me.currentSub)
        }
    }

    async createPageConfig(item) {
        if (item.demo) {
            try {
                const {default: module} = await import(`./demo/${item.demo}.mjs`);
                return {module}
            } catch (e) {
                console.error('Dev demo', item.demo, e)
            }
        }

        return {
            module: Component,
            cls   : ['go-dev-info'],
            html  : item.id === 'home' ? homeHtml() : infoHtml(item)
        }
    }
}

export default Neo.setupClass(Playground);
