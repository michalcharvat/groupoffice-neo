import Container from '../../../node_modules/neo.mjs/src/container/Base.mjs';
import TextField from '../../../node_modules/neo.mjs/src/form/field/Text.mjs';
import Toolbar   from '../../../node_modules/neo.mjs/src/toolbar/Base.mjs';
import Button    from '../../button/Button.mjs';
import AddLinkButton    from '../../links/AddLinkButton.mjs';
import LinkBrowseButton from '../../links/LinkBrowserButton.mjs';
import LinkDetail       from '../../links/LinkDetail.mjs';
import LinkDetailWindow from '../../links/LinkDetailWindow.mjs';
import {notify}         from '../../Notify.mjs';

/**
 * @summary Links of any entity: type the entity and its id, "Show" loads the links card;
 * the buttons add links, open the link browser and the item's detail in a GO.links.LinkDetailWindow.
 */
class LinksDemo extends Container {
    static config = {
        className: 'GO.dev.demo.Links',
        layout   : {ntype: 'vbox', align: 'stretch'},
        cls      : ['go-gap-md'],
        style    : {padding: '16px', overflow: 'auto'},
        items    : [{
            module: Toolbar,
            flex  : 'none',
            items : [{
                module   : TextField,
                reference: 'entity',
                labelText: 'Entity',
                labelPosition: 'inline',
                value    : 'Note',
                width    : 160
            }, {
                module   : TextField,
                reference: 'entityId',
                labelText: 'Id',
                labelPosition: 'inline',
                width    : 120
            }, {
                module : Button,
                text   : 'Show',
                ui     : 'primary',
                handler: 'up.onShow'
            }, {
                module : Button,
                text   : 'Detail window',
                handler: 'up.onDetailWindow'
            }, '->', {
                module   : AddLinkButton,
                reference: 'addButton'
            }, {
                module   : LinkBrowseButton,
                reference: 'browseButton'
            }]
        }, {
            module   : LinkDetail,
            reference: 'links',
            flex     : 'none'
        }]
    }

    /**
     * @summary Opens the entity's detail view in a GO.links.LinkDetailWindow.
     * @returns {Promise<void>}
     */
    async onDetailWindow() {
        let me       = this,
            entity   = String(me.getReference('entity').value || '').trim(),
            entityId = String(me.getReference('entityId').value || '').trim() || null,
            win      = await LinkDetailWindow.open({appName: me.appName, windowId: me.windowId, entity, entityId});

        win || notify(me, 'No module registers a detail view for ' + entity)
    }

    /**
     * @summary Loads the links card and points the buttons at the entity.
     */
    onShow() {
        let me       = this,
            entity   = String(me.getReference('entity').value || '').trim() || null,
            entityId = String(me.getReference('entityId').value || '').trim() || null;

        me.getReference('addButton').setEntity(entity, entityId);
        me.getReference('browseButton').setEntity(entity, entityId);
        me.getReference('links').setEntity(entity, entityId)
    }
}

export default Neo.setupClass(LinksDemo);
