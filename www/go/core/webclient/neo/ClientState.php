<?php

namespace go\core\webclient\neo;

use go\core\jmap\exception\InvalidArguments;

/**
 * Component state of the neo client per user (grid columns, panel sizes, ...), so it follows the user to
 * another browser like the classic client's GO.state.HttpProvider (table go_state). neo keeps its own table
 * neo_state (docs/neo-upstream-sync.md); core/Webclient/getState returns it.
 *
 * Values are the JSON text the client stores, the server does not read them.
 */
final class ClientState {

	public const TABLE = 'neo_state';

	/** Longest value in bytes (the TEXT column) */
	public const MAX_VALUE_BYTES = 65535;

	/** At most this many names per call */
	public const MAX_PER_CALL = 100;

	/** At most this many names per user */
	public const MAX_PER_USER = 1000;

	/** At most this many bytes of values per user: getState() returns them all at every session load */
	public const MAX_TOTAL_BYTES = 2097152;

	/** A state id of the client (src/State.mjs SERVER_ID) */
	private const NAME_PATTERN = '/^[A-Za-z0-9_.:\/-]{1,190}$/D';

	/**
	 * Validate the values a client sends
	 *
	 * @param mixed $values [name => string, or null to remove it]
	 * @return array<string, ?string>
	 * @throws InvalidArguments
	 */
	public static function validate(mixed $values): array
	{
		if ($values === [] || $values === null) {
			return [];
		}
		if (!is_array($values) || array_is_list($values)) {
			throw new InvalidArguments("'state' must be an object of name => value");
		}
		if (count($values) > self::MAX_PER_CALL) {
			throw new InvalidArguments("'state' may hold at most " . self::MAX_PER_CALL . " names");
		}
		$valid = [];
		foreach ($values as $name => $value) {
			// a numeric name ("123") arrives as an int key
			$name = (string) $name;
			if (!preg_match(self::NAME_PATTERN, $name)) {
				throw new InvalidArguments("Invalid state name");
			}
			if ($value !== null && (!is_string($value) || strlen($value) > self::MAX_VALUE_BYTES)) {
				throw new InvalidArguments("The value of '" . $name . "' must be a string of at most " . self::MAX_VALUE_BYTES . " bytes or null");
			}
			$valid[$name] = $value;
		}

		return $valid;
	}

	/**
	 * Store (or remove, null) state of a user
	 *
	 * @param int $userId
	 * @param array<string, ?string> $values valid values (validate())
	 * @return void
	 * @throws InvalidArguments when the user would have more than MAX_PER_USER names or MAX_TOTAL_BYTES; nothing is changed then
	 */
	public static function save(int $userId, array $values): void
	{
		if (empty($values)) {
			return;
		}

		$conn = go()->getDbConnection();
		$conn->beginTransaction();
		try {
			// the user's rows, locked: concurrent saves can't both pass the limits
			$sizes = [];
			$rows = $conn->select('name, LENGTH(value) AS size')->from(self::TABLE)
				->where('userId', '=', $userId)->forUpdate();
			foreach ($rows as $row) {
				$sizes[$row['name']] = (int) $row['size'];
			}
			foreach ($values as $name => $value) {
				if ($value === null) {
					unset($sizes[$name]);
				} else {
					$sizes[$name] = strlen($value);
				}
			}
			if (count($sizes) > self::MAX_PER_USER) {
				throw new InvalidArguments("At most " . self::MAX_PER_USER . " state names per user");
			}
			if (array_sum($sizes) > self::MAX_TOTAL_BYTES) {
				throw new InvalidArguments("At most " . self::MAX_TOTAL_BYTES . " bytes of state per user");
			}

			$remove = array_map('strval', array_keys(array_filter($values, fn($v) => $v === null)));
			if (!empty($remove)) {
				$conn->delete(self::TABLE, ['userId' => $userId, 'name' => $remove])->execute();
			}
			foreach ($values as $name => $value) {
				if ($value !== null) {
					$conn->replace(self::TABLE, ['userId' => $userId, 'name' => (string) $name, 'value' => $value])->execute();
				}
			}
			$conn->commit();
		} catch (\Throwable $e) {
			$conn->rollBack();
			throw $e;
		}
	}

	/**
	 * Remove all state of a user ("Reset windows and grids")
	 *
	 * @param int $userId
	 * @return void
	 */
	public static function reset(int $userId): void
	{
		go()->getDbConnection()->delete(self::TABLE, ['userId' => $userId])->execute();
	}

	/**
	 * All state of a user, empty before the neo migration created the table
	 *
	 * @param int $userId
	 * @return array<string, string> name => value
	 */
	public static function get(int $userId): array
	{
		if (!go()->getDatabase()->hasTable(self::TABLE)) {
			return [];
		}

		$state = [];
		foreach (go()->getDbConnection()->select('name, value')->from(self::TABLE)->where('userId', '=', $userId) as $row) {
			$state[$row['name']] = $row['value'];
		}

		return $state;
	}
}
