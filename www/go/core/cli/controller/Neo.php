<?php
namespace go\core\cli\controller;

use go\core\Controller;
use go\core\webclient\neo\Schema;

/**
 * Database tables of the neo web client
 *
 * docker compose exec --user www-data groupoffice php ./www/cli.php core/Neo/migrate
 * docker compose exec --user www-data groupoffice php ./www/cli.php core/Neo/build
 */
class Neo extends Controller {

	/**
	 * Runs the neo schema updates that haven't run yet (also done on upgrade and on the neo page)
	 */
	public function migrate(): void
	{
		echo "Ran " . Schema::migrate() . " neo update queries, version " . Schema::version() . "\n";
	}

	/**
	 * Builds the minified client code the neo page loads without $config['debug'] (docs/neo-switch.md "Debug switch")
	 *
	 * The page builds it on its first load after a change; run this after a deploy to spare that request the wait.
	 */
	public function build(): void
	{
		$id = \go\core\webclient\Neo::get()->build();
		if ($id === null) {
			// cli.php exits with 1: a deploy script can tell
			throw new \RuntimeException("Not built: another process is building it, or see the error log");
		}
		echo "Built " . $id . "\n";
	}

	/**
	 * Drops every neo_* table including neo_schema, so the database is a classic GroupOffice database again
	 */
	public function uninstall(): void
	{
		$tables = Schema::uninstall();
		echo "Dropped " . count($tables) . " neo tables" . ($tables ? ": " . implode(", ", $tables) : "") . "\n";
	}
}
