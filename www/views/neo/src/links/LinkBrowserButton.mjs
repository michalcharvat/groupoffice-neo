import Button from '../button/Button.mjs';
import client from '../jmap/Client.mjs';
import {t} from '../Translate.mjs';
import LinkBrowser from './LinkBrowser.mjs';
import {countLinks} from './links.mjs';

/**
 * @summary Detail toolbar button (GOUI LinkBrowseButton): link icon with the number of
 * links, opens the LinkBrowser of the entity set with setEntity(). With `label` (a dialog's button bar, classic
 * "Links" button) the label instead of the icon, the number after it.
 */
class LinkBrowserButton extends Button {
    static config = {
        className: 'GO.links.LinkBrowserButton',
        icon     : 'link',
        tooltip  : t('Links'),
        disabled : true,
        /**
         * Text instead of the icon, e.g. t('Links')
         * @member {String|null} label=null
         */
        label: null
    }

    /**
     * @member {Object|null} target=null {entity, entityId}
     */
    target = null

    construct(config) {
        super.construct(config);

        let me = this;

        me.label && me.set({icon: null, text: me.label});

        me.handler = () => me.target && Neo.create(LinkBrowser, {
            appName : me.appName,
            entity  : me.target.entity,
            entityId: me.target.entityId,
            windowId: me.windowId
        });

        client.watch(['Link']);

        me.removeStateListener = client.on('stateChange', ({changed}) => {
            changed.includes('Link') && me.updateCount()
        })
    }

    destroy(...args) {
        this.removeStateListener?.();
        super.destroy(...args)
    }

    /**
     * @param {String|null} entity
     * @param {String|Number|null} entityId
     */
    setEntity(entity, entityId) {
        let me = this;

        me.target   = entity && entityId ? {entity, entityId} : null;
        me.disabled = !me.target;
        me.updateCount()
    }

    async updateCount() {
        let me     = this,
            target = me.target;

        if (!target) {
            me.showCount(0);
            return
        }

        try {
            const count = await countLinks(target.entity, target.entityId);
            me.isDestroyed || me.target !== target || me.showCount(count)
        } catch (e) {
            me.isDestroyed || me.showCount(0)
        }
    }

    /**
     * @param {Number} count
     * @protected
     */
    showCount(count) {
        this.text = [this.label, count || ''].filter(Boolean).join(' ')
    }
}

export default Neo.setupClass(LinkBrowserButton);
