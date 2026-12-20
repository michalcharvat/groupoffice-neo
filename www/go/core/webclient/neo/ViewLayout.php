<?php

namespace go\core\webclient\neo;

use go\core\exception\Forbidden;
use go\core\jmap\exception\InvalidArguments;
use go\core\model\Module;

/**
 * Layout of a neo view for everyone (table neo_view_layout): which cards of a detail are hidden, their order,
 * which keyed fields are hidden and (v2) `cards`: the columns and fields (spans, new rows) of field cards and the own
 * cards an admin added (`own-<n>` with a title). Admins and managers of the module that owns the view edit it, every user gets it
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

	/** At most this many bytes of JSON in all layouts together: getState() returns them all to every user */
	public const MAX_TOTAL_BYTES = 1048576;

	/** The className of a neo view: GO.<package>.<module>.view.ContactDetail */
	private const VIEW_KEY_PATTERN = '/^GO(\.[A-Za-z0-9_]{1,64}){1,8}$/D';

	/** A card reference or field key */
	private const KEY_PATTERN = '/^[A-Za-z0-9_.:-]{1,190}$/D';

	/** The lists of a layout */
	private const LISTS = ['order', 'hidden', 'hiddenFields'];

	/** At most this many cards in `cards` */
	public const MAX_CARDS = 100;

	/** At most this many own cards */
	public const MAX_OWN_CARDS = 20;

	/** Longest title of an own card, in characters */
	public const MAX_TITLE = 100;

	/** The key of an own card */
	private const OWN_CARD_PATTERN = '/^own-[1-9][0-9]{0,2}$/D';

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
	 * Validate a layout a client sends: only the known lists of unique keys and `cards`, nothing else is kept
	 *
	 * @param mixed $layout ['order' => string[], 'hidden' => string[], 'hiddenFields' => string[], 'cards' => array]
	 * @return array<string, array> the non-empty lists and cards
	 * @throws InvalidArguments
	 */
	public static function validate(mixed $layout): array
	{
		if (!is_array($layout) || ($layout !== [] && array_is_list($layout))) {
			throw new InvalidArguments("'layout' must be an object");
		}
		$valid = [];
		foreach ($layout as $name => $keys) {
			if ($name === 'cards') {
				continue;
			}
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
		// an explicit null is invalid, not absent
		$cards = array_key_exists('cards', $layout) ? self::validateCards($layout['cards'], $layout['order'] ?? [], $valid['hidden'] ?? []) : [];
		if ($cards) {
			$valid['cards'] = $cards;
		}
		if (strlen(json_encode($valid)) > self::MAX_BYTES) {
			throw new InvalidArguments("The layout may be at most " . self::MAX_BYTES . " bytes");
		}
		return $valid;
	}

	/**
	 * Validate `cards` of a layout (v2): per card key only `columns` (1-4), `fields` (keys, or objects of `key` with
	 * optional `span` 1-12 and `rowStart` true) and, for an own card (`own-<1-999>`) only and required there, `title`
	 * (plain text, 1-100 characters, no control characters). Own cards: at most MAX_OWN_CARDS, each in `order` exactly
	 * once and never in `hidden`, and every own key in `order` has a card. A field key at most once in all cards, at
	 * most MAX_KEYS in all.
	 *
	 * @param mixed $cards
	 * @param array $order the layout's order as sent (validated already)
	 * @param string[] $hidden
	 * @return array<string, array> the cards, titles trimmed
	 * @throws InvalidArguments
	 */
	private static function validateCards(mixed $cards, array $order, array $hidden): array
	{
		if (!is_array($cards) || ($cards !== [] && array_is_list($cards)) || count($cards) > self::MAX_CARDS) {
			throw new InvalidArguments("'cards' must be an object of at most " . self::MAX_CARDS . " cards");
		}
		$valid = [];
		$fieldKeys = [];
		$own = 0;
		foreach ($cards as $cardKey => $card) {
			$cardKey = (string) $cardKey;
			if (!preg_match(self::KEY_PATTERN, $cardKey)) {
				throw new InvalidArguments("Invalid card key in 'cards'");
			}
			if (!is_array($card) || ($card !== [] && array_is_list($card))) {
				throw new InvalidArguments("A card must be an object");
			}
			$isOwn = (bool) preg_match(self::OWN_CARD_PATTERN, $cardKey);
			$entry = [];
			foreach ($card as $property => $value) {
				switch ($property) {
					case 'columns':
						if (!is_int($value) || $value < 1 || $value > 4) {
							throw new InvalidArguments("'columns' must be 1 to 4");
						}
						$entry['columns'] = $value;
						break;
					case 'fields':
						if (!is_array($value) || !array_is_list($value) || count($fieldKeys) + count($value) > self::MAX_KEYS) {
							throw new InvalidArguments("'fields' must be a list, at most " . self::MAX_KEYS . " fields in all cards");
						}
						$entry['fields'] = [];
						foreach ($value as $field) {
							$entry['fields'][] = self::validateField($field, $fieldKeys);
						}
						break;
					case 'title':
						$title = is_string($value) ? trim($value) : null;
						if (!$isOwn || $title === null || $title === '' || !preg_match('/^\P{Cc}*$/uD', $title)
							|| mb_strlen($title) > self::MAX_TITLE) {
							throw new InvalidArguments("A title must be 1 to " . self::MAX_TITLE . " characters of text, on own cards only");
						}
						$entry['title'] = $title;
						break;
					default:
						throw new InvalidArguments("Unknown card property '" . $property . "'");
				}
			}
			if ($isOwn) {
				if (++$own > self::MAX_OWN_CARDS) {
					throw new InvalidArguments("At most " . self::MAX_OWN_CARDS . " own cards");
				}
				if (!isset($entry['title'])) {
					throw new InvalidArguments("An own card needs a title");
				}
				if (count(array_keys($order, $cardKey, true)) !== 1 || in_array($cardKey, $hidden, true)) {
					throw new InvalidArguments("An own card must be in 'order' once and not in 'hidden'");
				}
			}
			$valid[$cardKey] = $entry;
		}
		foreach ($order as $key) {
			if (preg_match(self::OWN_CARD_PATTERN, $key) && !isset($valid[$key])) {
				throw new InvalidArguments("An own card in 'order' needs its entry in 'cards'");
			}
		}
		return $valid;
	}

	/**
	 * Validate a field of a card: a key, or ['key' => key, 'span' => 1-12, 'rowStart' => true]
	 *
	 * @param mixed $field
	 * @param array<string, true> $fieldKeys the field keys of all cards so far, the key is added
	 * @return string|array
	 * @throws InvalidArguments
	 */
	private static function validateField(mixed $field, array &$fieldKeys): string|array
	{
		if (is_array($field) && !array_is_list($field)) {
			foreach ($field as $property => $value) {
				$ok = match ($property) {
					'key' => true,
					'span' => is_int($value) && $value >= 1 && $value <= 12,
					'rowStart' => $value === true,
					default => false
				};
				if (!$ok) {
					throw new InvalidArguments("Invalid field property '" . $property . "'");
				}
			}
			$key = $field['key'] ?? null;
		} else {
			$key = $field;
		}
		if (!is_string($key) || !preg_match(self::KEY_PATTERN, $key)) {
			throw new InvalidArguments("Invalid field key in 'cards'");
		}
		if (isset($fieldKeys[$key])) {
			throw new InvalidArguments("A field may be in one card once");
		}
		$fieldKeys[$key] = true;
		return $field;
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
		// findByName() doesn't apply config.php allowed_modules for legacy modules
		return $module !== null && \go\core\Module::isAllowed($module->name, $module->package)
			&& !empty($module->getUserRights()->mayManage);
	}

	/**
	 * Store the layout of a view, or remove it (null or empty: the view's default)
	 *
	 * @param string $viewKey a valid view key
	 * @param array<string, string[]>|null $layout a valid layout (validate())
	 * @return void
	 * @throws Forbidden when the current user may not edit the view (mayEdit())
	 * @throws InvalidArguments when a new view would exceed MAX_LAYOUTS or all layouts MAX_TOTAL_BYTES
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
		// a manager may name any view of the module, even one that doesn't exist: the number and the size of the
		// layouts every session loads are limited. A named lock serialises the check and the write of concurrent saves
		// (row locks of an empty table are gap locks that let both pass and then deadlock).
		$json = json_encode($layout);
		// lock names are server-wide: one per database
		if (!$conn->query("SELECT GET_LOCK(CONCAT(DATABASE(), '." . self::TABLE . "'), 10)")->fetchColumn()) {
			throw new \RuntimeException("Could not lock the view layouts");
		}
		try {
			$totals = $conn->select('COUNT(*) AS count, COALESCE(SUM(LENGTH(layout)), 0) AS bytes')
				->from(self::TABLE)->where('viewKey', '!=', $viewKey)->single();
			if ($totals['count'] >= self::MAX_LAYOUTS) {
				throw new InvalidArguments("At most " . self::MAX_LAYOUTS . " view layouts");
			}
			if ($totals['bytes'] + strlen($json) > self::MAX_TOTAL_BYTES) {
				throw new InvalidArguments("All view layouts together may be at most " . self::MAX_TOTAL_BYTES . " bytes");
			}
			$conn->replace(self::TABLE, [
				'viewKey' => $viewKey,
				'layout' => $json,
				'modifiedBy' => go()->getAuthState()->getUserId(),
				'modifiedAt' => new \go\core\util\DateTime()
			])->execute();
		} finally {
			try {
				$conn->query("SELECT RELEASE_LOCK(CONCAT(DATABASE(), '." . self::TABLE . "'))");
			} catch (\Throwable) {
				// a dead connection has released the lock already; keep the save's own error
			}
		}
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
