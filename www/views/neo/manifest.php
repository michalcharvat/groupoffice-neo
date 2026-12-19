<?php
/**
 * Web app manifest of the neo client: the app on a phone's home screen (go\core\webclient\neo\HomeScreen)
 */

use go\core\App;
use go\core\webclient\neo\HomeScreen;

require(__DIR__ . "/../../vendor/autoload.php");
App::get();

header('Content-Type: application/manifest+json; charset=utf-8');
// one URL for good (HomeScreen::head()): a changed title or colour must reach installed apps
header('Cache-Control: no-cache');
// views/neo/manifest.php → the installation's path
echo json_encode(HomeScreen::manifest(rtrim(dirname($_SERVER['SCRIPT_NAME'], 3), '/') . '/'), JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);
