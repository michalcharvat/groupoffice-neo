import Container      from '../../../node_modules/neo.mjs/src/container/Base.mjs';
import Toolbar        from '../../../node_modules/neo.mjs/src/toolbar/Base.mjs';
import Button         from '../../button/Button.mjs';
import EmojiMenu      from '../../menu/EmojiMenu.mjs';
import StoreMenu      from '../../menu/StoreMenu.mjs';
import {entityLoader} from '../../tree/EntityLoader.mjs';
import TreePanel      from '../../tree/TreePanel.mjs';
import {output, p}    from './Page.mjs';

/**
 * @summary Dev demo: GO.menu.StoreMenu over the Group entity, GO.menu.EmojiMenu, and a tree of
 * groups from entityLoader().
 * @class GO.dev.demo.StoreMenu
 * @extends Neo.container.Base
 */
class StoreMenuDemo extends Container {
    static config = {
        className: 'GO.dev.demo.StoreMenu',
        cls      : ['go-dev-page'],
        layout   : 'base'
    }

    /**
     * @summary Builds the buttons, the tree and the log.
     * @param {Object} config
     */
    construct(config) {
        super.construct(config);

        let me = this;

        me.items = [
            p('StoreMenu loads the groups when it opens the first time (recordClick event). The emoji button opens EmojiMenu (emojiSelect event).'),
            {
                module: Toolbar,
                cls   : ['go-gap-sm'],
                style : {padding: 0},
                items : [{
                    module: Button,
                    ui    : 'secondary',
                    text  : 'Groups',
                    menu  : {
                        module    : StoreMenu,
                        entity    : 'Group',
                        properties: ['id', 'name'],
                        itemConfig: () => ({icon: 'group'}),
                        listeners : {recordClick: ({record}) => me.log(`recordClick: ${record.name} (${record.id})`)}
                    }
                }, {
                    module : Button,
                    ui     : 'secondary',
                    icon   : 'sentiment_satisfied',
                    text   : 'Emoji',
                    handler: data => EmojiMenu.showAt({
                        appName  : me.appName,
                        windowId : me.windowId,
                        target   : data.component.id,
                        listeners: {emojiSelect: ({emoji}) => me.log('emojiSelect: ' + emoji)}
                    })
                }]
            },
            p('A TreePanel whose nodeProvider is entityLoader({entity: \'Group\'}): flat, so every node is a leaf. reloadOnChanges: [\'Group\']: rename a group in another tab and the tree reloads (entitiesChanged event).'),
            {
                module         : TreePanel,
                style          : {height: '200px'},
                defaultIcon    : 'group',
                reloadOnChanges: ['Group'],
                nodeProvider   : entityLoader({entity: 'Group', properties: ['id', 'name'], node: () => ({children: []})}),
                listeners      : {entitiesChanged: ({entities}) => me.log('entitiesChanged: ' + entities.join(', '))}
            },
            output()
        ]
    }

    /**
     * @summary Writes a line on top of the log.
     * @param {String} text
     */
    log(text) {
        const out = this.getReference('output');
        out && (out.text = text + '\n' + (out.text || ''))
    }
}

export default Neo.setupClass(StoreMenuDemo);
