<?php
/**
 * Serves the minified neo client: views/neo/build.php/<build id>/<path in the install folder>
 * (go\core\webclient\neo\Build::resolve(), docs/neo-switch.md "Debug switch")
 */

use go\core\App;
use go\core\webclient\neo\Build;

require(__DIR__ . "/../../vendor/autoload.php");

App::get();
$file = Build::resolve($_SERVER['PATH_INFO'] ?? '');

if ($file === null) {
	http_response_code(404);
	header('Cache-Control: no-store');
	exit;
}

header('Content-Type: ' . $file['type']);
header('X-Content-Type-Options: nosniff');

if ($file['immutable']) {
	header('Cache-Control: public, max-age=31536000, immutable');
} else {
	// the contents: a library replaced with one of the same size and mtime is a new file too
	$etag = '"' . md5_file($file['path']) . '"';
	header('Cache-Control: no-cache');
	header('ETag: ' . $etag);
	if (($_SERVER['HTTP_IF_NONE_MATCH'] ?? '') === $etag) {
		http_response_code(304);
		exit;
	}
}

header('Content-Length: ' . filesize($file['path']));
readfile($file['path']);
