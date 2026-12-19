<?php

namespace go\core\webclient\neo;

use go\core\exception\Forbidden;
use go\core\jmap\exception\InvalidArguments;
use go\core\model\Module;

/**
 * Layout of a neo view for everyone (table neo_view_layout): which cards of a detail are hidden, their order and
 * which keyed fields are hidden. Admins and managers of the module that owns the view edit it, every user gets it
 * with core/Webclient/getState (src/ViewLayout.mjs).
 *
 * Presentation only: a hidden field still comes with the entity from the API, exports and AI tools.
 */
final class ViewLayout {

	public const TABLE = 'neo_view_layout';

	/** At most this many keys per list */
	public const MAX_KEYS = 200;

	/** Longest layout in bytes of JSON (the TEXT column) */
	public const MAX_BYTES = 65535;

	/** At most this many layouts: getState() returns them all to every user */
	public const MAX_LAYOUTS = 1000;

	/** The className of a neo view: GO.<package>.<module>.view.ContactDetail */
	private const VIEW_KEY_PATTERN = '/^GO(\.[A-Za-z0-9_]{1,64}){1,8}$/D';

	/** A card reference or field key */
	private const KEY_PATTERN = '/^[A-Za-z0-9_.:-]{1,190}$/D';

	/** The lists of a layout */
	private const LISTS = ['order', 'hidden', 'hiddenFields'];

	/**
	 * Validate a view key
	 *
	 * @param mixed $viewKey
	 * @return string
	 * @throws InvalidArguments
	 */
	public static function validateViewKey(mixed $viewKey): string
	{
		if (!is_string($viewKey) || strlen($viewKey) > 190 || !preg_match(self::VIEW_KEY_PATTERN, $viewKey)) {
			throw new InvalidArguments("Invalid 'viewKey'");
		}
		return $viewKey;
	}

	/**
	 * Validate a layout a client sends: only the known lists of unique keys, nothing else is kept
	 *
	 * @param mixed $layout ['order' => string[], 'hidden' => string[], 'hiddenFields' => string[]]
	 * @return array<string, string[]> the non-empty lists
	 * @throws InvalidArguments
	 */
	public static function validate(mixed $layout): array
	{
		if (!is_array($layout) || ($layout !== [] && array_is_list($layout))) {
			throw new InvalidArguments("'layout' must be an object");
		}
		$valid = [];
		foreach ($layout as $name => $keys) {
			if (!in_array($name, self::LISTS, true)) {
				throw new InvalidArguments("Unknown layout property '" . $name . "'");
			}
			if (!is_array($keys) || !array_is_list($keys) || count($keys) > self::MAX_KEYS) {
				throw new InvalidArguments("'" . $name . "' must be a list of at most " . self::MAX_KEYS . " keys");
			}
			foreach ($keys as $key) {
				if (!is_string($key) || !preg_match(self::KEY_PATTERN, $key)) {
					throw new InvalidArguments("Invalid key in '" . $name . "'");
				}
			}
			if ($keys) {
				$valid[$name] = array_values(array_unique($keys));
			}
		}
		if (strlen(json_encode($valid)) > self::MAX_BYTES) {
			throw new InvalidArguments("The layout may be at most " . self::MAX_BYTES . " bytes");
		}
		return $valid;
	}

	/**
	 * Whether the current user may change the layout of a view: admins, and users who may manage the module the view
	 * belongs to (GO.<package>.<module>.*, GO.legacy.<module>.*). A view of no module (core) only admins.
	 *
	 * @param string $viewKey a valid view key
	 * @return bool
	 */
	public static function mayEdit(string $viewKey): bool
	{
		if (go()->getAuthState()->isAdmin()) {
			return true;
		}
		$parts = explode('.', $viewKey);
		if (count($parts) < 3) {
			return false;
		}
		$module = Module::findByName($parts[1], $parts[2]);
		return $module !== null && !empty($module->getUserRights()->mayManage);
	}

	/**
	 * Store the layout of a view, or remove it (null or empty: the view's default)
	 *
	 * @param string $viewKey a valid view key
	 * @param array<string, string[]>|null $layout a valid layout (validate())
	 * @return void
	 * @throws Forbidden when the current user may not edit the view (mayEdit())
	 * @throws InvalidArguments when a new view would exceed MAX_LAYOUTS
	 */
	public static function save(string $viewKey, ?array $layout): void
	{
		if (!self::mayEdit($viewKey)) {
			throw new Forbidden("You may not change the layout of this view");
		}
		$conn = go()->getDbConnection();
		if (empty($layout)) {
			$conn->delete(self::TABLE, ['viewKey' => $viewKey])->execute();
			return;
		}
		// a manager may name any view of the module: the number of layouts every session loads is limited
		$exists = $conn->selectSingleValue('COUNT(*)')->from(self::TABLE)->where('viewKey', '=', $viewKey)->single();
		if (!$exists && $conn->selectSingleValue('COUNT(*)')->from(self::TABLE)->single() >= self::MAX_LAYOUTS) {
			throw new InvalidArguments("At most " . self::MAX_LAYOUTS . " view layouts");
		}
		$conn->replace(self::TABLE, [
			'viewKey' => $viewKey,
			'layout' => json_encode($layout),
			'modifiedBy' => go()->getAuthState()->getUserId(),
			'modifiedAt' => new \go\core\util\DateTime()
		])->execute();
	}

	/**
	 * All layouts, empty before the neo migration created the table
	 *
	 * @return array<string, array> viewKey => layout
	 */
	public static function getAll(): array
	{
		if (!go()->getDatabase()->hasTable(self::TABLE)) {
			return [];
		}
		$layouts = [];
		foreach (go()->getDbConnection()->select('viewKey, layout')->from(self::TABLE) as $row) {
			$layouts[$row['viewKey']] = json_decode($row['layout'], true);
		}
		return $layouts;
	}
}
