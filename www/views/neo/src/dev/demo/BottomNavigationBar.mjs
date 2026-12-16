import Container           from '../../../node_modules/neo.mjs/src/container/Base.mjs';
import TextField           from '../../../node_modules/neo.mjs/src/form/field/Text.mjs';
import Button              from '../../button/Button.mjs';
import BottomNavigationBar from '../../navigation/BottomNavigationBar.mjs';
import {moduleIconUrl}     from '../../view/AppLauncher.mjs';

const PAGES = [
    {icon: 'dashboard', text: 'Dashboard'},
    {icon: 'task_alt',  text: 'Tasks', badge: 3},
    {icon: moduleIconUrl('community', 'addressbook'), text: 'Address book'},
    {icon: 'groups',    text: 'Meetings'},
    {icon: 'menu',      text: 'Menu'}
];

/**
 * @summary Dev demo of GO.navigation.BottomNavigationBar: five items (a Material icon, a module icon picture,
 * a badge), the page above shows the selected one.
 *
 * The demo is the owner of the bar: it sets `activeIndex` on `select`. "Badge +1" counts on Tasks, "Picture"
 * swaps the Address book picture for a Material icon. The text field opens the on-screen keyboard on a phone,
 * which hides the bar (`go-keyboard-open`, WS/VisualViewport).
 * @class GO.dev.demo.BottomNavigationBar
 * @extends Neo.container.Base
 */
class BottomNavigationBarDemo extends Container {
    static config = {
        className: 'GO.dev.demo.BottomNavigationBar',
        layout   : {ntype: 'vbox', align: 'stretch'}
    }

    /**
     * @summary Builds the toolbar, the page and the bar.
     * @param {Object} config
     */
    construct(config) {
        super.construct(config);

        const me = this;

        me.items = [{
            ntype: 'toolbar', flex: 'none',
            items: [
                {module: Button, text: 'Badge +1', icon: 'add', handler: () => me.addBadge()},
                {module: Button, text: 'Picture', icon: 'image', handler: () => me.togglePicture()}
            ]
        }, {
            ntype: 'container', flex: 1, layout: {ntype: 'base'}, style: {padding: '16px'},
            items: [
                {ntype: 'component', reference: 'page', style: {fontSize: '20px', marginBottom: '16px'}},
                {module: TextField, labelText: 'Type here (keyboard hides the bar)', labelPosition: 'inline'}
            ]
        }, {
            module     : BottomNavigationBar,
            reference  : 'bar',
            activeIndex: 0,
            items      : PAGES.map(page => ({...page})),
            listeners  : {select: ({index}) => me.show(index)}
        }]
    }

    /**
     * @summary Counts one more on Tasks.
     */
    addBadge() {
        const tasks = this.getReference('bar').items[1];

        tasks.badge = (tasks.badge || 0) + 1
    }

    /**
     * @summary Shows the page title before the first tap.
     */
    onConstructed() {
        super.onConstructed();
        this.show(0)
    }

    /**
     * @summary The owner's part: show the page and mark its item.
     * @param {Number} index
     */
    show(index) {
        this.getReference('bar').activeIndex = index;
        this.getReference('page').text = `Page: ${PAGES[index].text}`
    }

    /**
     * @summary Address book: module picture <-> Material icon.
     */
    togglePicture() {
        const item = this.getReference('bar').items[2];

        item.icon = item.icon === 'contacts' ? PAGES[2].icon : 'contacts'
    }
}

export default Neo.setupClass(BottomNavigationBarDemo);
