<?php

namespace go\modules\community\marketplaceserver\lib;

use go\core\model\Acl;
use go\core\util\ArrayObject;

/**
 * Core getChanges() reads the change log of a plain jmap\Entity without its
 * applyAclToQuery(), so changes() would hand every user the ids that query/get
 * hide from them. This applies the entity's own rule to the result.
 */
final class AclChanges
{
    /**
     * Keep only the changed ids the caller may read. Destroyed rows can no
     * longer be checked: a caller who does not see every row is told to
     * reload, so a row of their own that was deleted does not linger.
     *
     * @param ArrayObject $result the defaultChanges() result
     * @param class-string<\go\core\jmap\Entity> $cls
     * @param bool $seesAll true when applyAclToQuery() hides nothing from the caller
     * @return ArrayObject
     * @throws \go\core\jmap\exception\CannotCalculateChanges when rows were destroyed
     * @throws \Exception
     */
    public static function filter(ArrayObject $result, string $cls, bool $seesAll): ArrayObject
    {
        if ($seesAll) {
            return $result;
        }
        if (!empty($result['removed'])) {
            throw new \go\core\jmap\exception\CannotCalculateChanges('Rows were destroyed that the caller may not see');
        }
        $changed = $result['changed'] ?? [];
        if (!empty($changed)) {
            $query = $cls::find();
            $id = $query->getTableAlias() . '.id';
            $query->selectSingleValue($id)->where($id, 'IN', $changed);
            $cls::applyAclToQuery($query, Acl::LEVEL_READ);
            /** @var array<int|string> $ids selectSingleValue() fetches the id column */
            $ids = $query->all();
            $readable = array_map(fn($id) => (string) $id, $ids);
            $changed = array_values(array_filter($changed, fn($c) => in_array((string) $c, $readable, true)));
        }
        $result['changed'] = $result['updated'] = $changed;
        return $result;
    }

    /**
     * Whether the current user has the server module's "mayManage" right, with
     * which every marketplaceserver entity shows all its rows.
     *
     * @return bool
     * @throws \Exception
     */
    public static function mayManage(): bool
    {
        $module = \go\core\App::get()->getModule('community', 'marketplaceserver');
        return $module && !empty($module->getUserRights()->mayManage);
    }
}
