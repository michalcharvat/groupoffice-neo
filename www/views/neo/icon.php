<?php
/**
 * Home screen icon or iOS startup image of the neo client (go\core\webclient\neo\HomeScreen):
 * icon.php?k=icon|maskable|splash&s=<width>x<height>&c=<top bar colour>, only the sizes and colours HomeScreen knows
 */

use go\core\App;
use go\core\webclient\neo\HomeScreen;

require(__DIR__ . "/../../vendor/autoload.php");
App::get();

$kind = is_string($_GET['k'] ?? null) ? $_GET['k'] : '';
$color = is_string($_GET['c'] ?? null) ? strtolower($_GET['c']) : '';
$size = is_string($_GET['s'] ?? null) && preg_match('/^(\d{1,4})x(\d{1,4})$/', $_GET['s'], $m) ? [(int) $m[1], (int) $m[2]] : [0, 0];

if (!HomeScreen::validColor($color) || !HomeScreen::validImage($kind, ...$size)) {
	http_response_code(400);
	exit;
}

header('Content-Type: image/png');
// the URL holds everything the image depends on, the version included
header('Cache-Control: public, max-age=31536000, immutable');
echo HomeScreen::cachedImage($kind, $size[0], $size[1], $color);
