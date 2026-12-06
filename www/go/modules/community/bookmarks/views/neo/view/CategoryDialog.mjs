import Dialog   from '../../../../../../../views/neo/src/form/Dialog.mjs';
import TextField    from '../../../../../../../views/neo/node_modules/neo.mjs/src/form/field/Text.mjs';
import {t}          from '../util.mjs';

/**
 * @summary Create or edit a bookmark category (GOUI CategoryDialog): name and, on a second tab,
 * who it is shared with (acl).
 */
class CategoryDialog extends Dialog {
    static config = {
        className : 'GO.bookmarks.CategoryDialog',
        cls       : ['go-bookmarks-category-dialog'],
        entityName: 'BookmarksCategory',
        properties: ['id', 'name', 'acl'],
        title     : t('Category'),
        wrapperStyle: {height: '70vh', left: 'calc(50vw - 300px)', top: '15vh', width: '600px'},
        /**
         * Id when editing, null for a new category (= entityId)
         * @member {String|null} categoryId=null
         */
        categoryId: null,
        /**
         * Initial name of a new category
         * @member {String} name=''
         */
        name: ''
    }

    construct(config) {
        config.categoryId && (config.entityId ??= config.categoryId);
        config.values ??= {name: config.name || ''};

        super.construct(config);

        this.on('save', ({data}) => this.fire('saved', {id: data.id}))
    }

    onConstructed() {
        // the cards exist from here on; 'formReady' fires later, after the load
        const result = super.onConstructed();
        this.addSharePanel();
        return result
    }

    createFormItems() {
        return [{
            module       : TextField,
            name         : 'name',
            labelText    : t('Name'),
            labelPosition: 'inline',
            required     : true
        }]
    }
}

export default Neo.setupClass(CategoryDialog);
