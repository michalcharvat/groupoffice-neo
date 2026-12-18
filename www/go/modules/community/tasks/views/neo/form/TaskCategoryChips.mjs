import Chips        from '../../../../../../../views/neo/src/form/Chips.mjs';
import {translator} from '../../../../../../../views/neo/src/Translate.mjs';

const t = translator('community', 'tasks');

/**
 * @summary Pick the categories of a task (GOUI TaskCategoryChips; ExtJS TaskDialog had the chips inline): the
 * TaskCategories by name. The host narrows them to a list's categories with `setJmapFilter()`.
 *
 *     {module: TaskCategoryChips, reference: 'categories', flex: 'none'}
 *
 * @class GO.community.tasks.form.TaskCategoryChips
 * @extends GO.form.Chips
 */
class TaskCategoryChips extends Chips {
    static config = {
        /**
         * @member {String} className='GO.community.tasks.form.TaskCategoryChips'
         * @protected
         */
        className: 'GO.community.tasks.form.TaskCategoryChips',
        name     : 'categories',
        entity   : 'TaskCategory',
        jmapSort : [{property: 'name', isAscending: true}],
        labelText: t('Categories'),
        // GOUI TaskCategoryChips: check boxes, the menu stays open
        multiSelect: true
    }
}

export default Neo.setupClass(TaskCategoryChips);
