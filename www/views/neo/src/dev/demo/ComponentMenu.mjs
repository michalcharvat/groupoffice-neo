import Component     from '../../../node_modules/neo.mjs/src/component/Base.mjs';
import Button        from '../../button/Button.mjs';
import ComponentMenu from '../../menu/ComponentMenu.mjs';
import TextField     from '../../../node_modules/neo.mjs/src/form/field/Text.mjs';
import Page, {code, p} from './Page.mjs';

/**
 * @summary Dev demo: GO.menu.ComponentMenu, a menu that holds components (ExtJS menu with a grid or form in it).
 * @class GO.dev.demo.ComponentMenu
 * @extends GO.dev.demo.Page
 */
class ComponentMenuDemo extends Page {
    static config = {
        className: 'GO.dev.demo.ComponentMenu',
        heading  : 'ComponentMenu'
    }

    /**
     * @summary A button with the menu as its `menu`, and one that opens it with showAt().
     * @returns {Object[]}
     */
    pageItems() {
        const content = () => [{
            module   : TextField,
            labelText: 'Search',
            style    : {margin: '8px'}
        }, {
            module: Component,
            html  : '<ul style="margin:0 8px 8px">' + ['Anna', 'Bert', 'Carla'].map(name => `<li>${name}</li>`).join('') + '</ul>'
        }];

        return [
            p('A button\'s menu (the button toggles it). Focus leaving it, a click outside and Escape close it:'),
            {
                module: Button,
                ui    : 'secondary',
                text  : 'Menu with a field',
                style : {alignSelf: 'start'},
                menu  : {module: ComponentMenu, style: {width: '280px'}, items: content()}
            },
            p('Opened from code, destroyed once it closes:'),
            {
                module : Button,
                ui     : 'secondary',
                text   : 'showAt()',
                style  : {alignSelf: 'start'},
                handler: ({component}) => ComponentMenu.showAt({
                    appName : component.appName,
                    windowId: component.windowId,
                    target  : component.id,
                    style   : {width: '280px'},
                    items   : content()
                })
            },
            code(`{module: Button, text: t('E-mails'), menu: {module: ComponentMenu, items: [{module: LinkedMailGrid}]}}
ComponentMenu.showAt({appName, windowId, target: button.id, items: [grid]})`)
        ]
    }
}

export default Neo.setupClass(ComponentMenuDemo);
