import ComboBox      from '../../../../../../../views/neo/src/form/ComboBox.mjs';
import {LEVEL_WRITE} from '../../../../../../../views/neo/src/Acl.mjs';
import {t}           from '../util.mjs';

/**
 * @summary Pick a bookmarks category (BookmarksCategory): the categories the user may add bookmarks to, by name.
 *
 * Pass another `jmapFilter` for a picker that needs other categories, e.g. the filter of the list:
 *
 *     {module: CategoryCombo, required: true}
 *     {module: CategoryCombo, name: null, hideLabel: true, jmapFilter: {}}
 *
 * @class GO.community.bookmarks.form.CategoryCombo
 * @extends GO.form.ComboBox
 */
class CategoryCombo extends ComboBox {
    static config = {
        /**
         * @member {String} className='GO.community.bookmarks.form.CategoryCombo'
         * @protected
         */
        className    : 'GO.community.bookmarks.form.CategoryCombo',
        entity       : 'BookmarksCategory',
        name         : 'categoryId',
        labelText    : t('Category'),
        labelPosition: 'inline',
        displayField : 'name',
        valueField   : 'id',
        jmapFilter   : {permissionLevel: LEVEL_WRITE},
        jmapSort     : [{property: 'name', isAscending: true}]
    }
}

export default Neo.setupClass(CategoryCombo);
