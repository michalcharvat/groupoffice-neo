<?php

namespace go\core\webclient\neo;

use GO;
use go\core\ErrorHandler;
use go\core\fs\Folder;
use MatthiasMullie\Minify\JS;

/**
 * Minified copy of the neo client code, served while $config['debug'] is off (docs/neo-switch.md, "Debug switch")
 *
 * One tree per build id in the data folder (cache/neo/<id>), with the layout of the install folder: the shell
 * (views/neo/apps, views/neo/src), the engine (views/neo/node_modules/neo.mjs/src) and every installed module's
 * views/neo. Modules import the core by relative path, so a page that loads from the tree only ever reaches the
 * tree's copy of the engine: one class registry. Only the scripts are copied; views/neo/build.php serves the other
 * files (theme CSS, fonts, libraries) of a views/neo folder from the install folder (resolve()).
 *
 * The scripts are minified with the minifier the classic client uses for its all.js, so a server needs no Node.
 */
class Build {

	/**
	 * Trees kept next to the newest: open tabs and popups of an older build still load from theirs
	 */
	private const KEEP = 3;

	/**
	 * File types build.php serves
	 */
	private const TYPES = [
		'mjs' => 'text/javascript', 'js' => 'text/javascript', 'css' => 'text/css', 'json' => 'application/json',
		'wasm' => 'application/wasm', 'svg' => 'image/svg+xml', 'png' => 'image/png', 'gif' => 'image/gif',
		'jpg' => 'image/jpeg', 'jpeg' => 'image/jpeg', 'webp' => 'image/webp', 'ico' => 'image/x-icon',
		'woff2' => 'font/woff2', 'woff' => 'font/woff', 'ttf' => 'font/ttf', 'otf' => 'font/otf',
		'eot' => 'application/vnd.ms-fontobject', 'mp3' => 'audio/mpeg',
		'bcmap' => 'application/octet-stream', 'pfb' => 'application/octet-stream', 'icc' => 'application/octet-stream'
	];

	/**
	 * The file build.php serves for a URL path below it: "/<build id>/<path in the install folder>"
	 *
	 * A script comes from the build's tree. Any other file of a views/neo folder (theme CSS, fonts, images, the
	 * libraries in node_modules and lib) comes from the install folder, where the web server serves it anyway. A
	 * shell, engine or module script missing from the tree is not found: the page must never mix the tree with the
	 * sources, which would start a second neo engine.
	 *
	 * @param string $pathInfo
	 * @return array{path: string, type: string, immutable: bool}|null null when there is no such file
	 */
	public static function resolve(string $pathInfo): ?array
	{
		$parts = explode('/', ltrim($pathInfo, '/'), 2);
		$id = $parts[0];
		$path = $parts[1] ?? '';
		$type = self::TYPES[strtolower(pathinfo($path, PATHINFO_EXTENSION))] ?? null;

		if ($type === null
			|| !preg_match('/^[\w-]+(\.[\w-]+)*$/', $id)
			// a tree still being written (ensure())
			|| str_ends_with($id, '.tmp')
			// no "." or ".." segment
			|| !preg_match('#^([\w@+-]+(\.[\w@+-]+)*/)*[\w@+-]+(\.[\w@+-]+)*$#', $path)
			|| !preg_match('#^(views/neo|go/modules/[\w-]+/[\w-]+/views/neo|modules/[\w-]+/views/neo|promodules/[\w-]+/views/neo)/#', $path)) {
			return null;
		}

		$file = self::root()->getPath() . '/' . $id . '/' . $path;
		if (is_file($file)) {
			// the URL carries the build id: a changed script is a new tree
			return ['path' => $file, 'type' => $type, 'immutable' => true];
		}

		// only libraries run beside the tree: GO.main.addon.* load them as classic scripts or with their own base URL
		if ($type === 'text/javascript' && !preg_match('#^views/neo/(lib/|node_modules/(?!neo\.mjs/))#', $path)) {
			return null;
		}

		$file = GO::config()->root_path . $path;
		// not through a link out of the install folder (or out of views/neo/node_modules, which a checkout may link)
		$real = realpath($file);
		$container = realpath(GO::config()->root_path . (str_starts_with($path, 'views/neo/node_modules/') ? 'views/neo/node_modules' : ''));
		if ($real === false || $container === false || !is_file($real) || !str_starts_with($real, $container . '/')) {
			return null;
		}

		// the theme build writes the theme map, which is part of the build id; fonts, images and libraries are not
		$immutable = (bool) preg_match('#^views/neo/(dist/|resources/theme-map\.json$)#', $path);
		return ['path' => $file, 'type' => $type, 'immutable' => $immutable];
	}

	/**
	 * Folder of the trees in the data folder
	 */
	public static function root(): Folder
	{
		return go()->getDataFolder()->getFolder('cache/neo');
	}

	/**
	 * Folders with the client scripts, relative to the install folder: the shell, the engine and the views/neo of
	 * every module folder, also of disabled and uninstalled modules: the core imports some of their scripts
	 * (src/customfields/types.mjs the address book's ContactCombo)
	 *
	 * @return string[]
	 */
	public static function sourceDirs(): array
	{
		$rootPath = GO::config()->root_path;
		$dirs = ['views/neo/apps', 'views/neo/src', 'views/neo/node_modules/neo.mjs/src'];
		foreach (['go/modules/*/*/views/neo', 'modules/*/views/neo', 'promodules/*/views/neo'] as $pattern) {
			foreach (glob($rootPath . $pattern, GLOB_ONLYDIR) ?: [] as $dir) {
				$dirs[] = substr($dir, strlen($rootPath));
			}
		}
		return $dirs;
	}

	/**
	 * Builds the tree of a build id unless it exists
	 *
	 * The tree is written to a temporary folder and renamed when complete, so build.php never serves a half tree.
	 * Another request building the same id at the same time makes this one return false: the page then loads the
	 * sources (the whole page, never part of it).
	 *
	 * @param string $id build id, Neo::buildId()
	 * @return bool whether the tree is ready
	 */
	public static function ensure(string $id): bool
	{
		$tree = self::root()->getFolder($id);
		if ($tree->exists()) {
			return true;
		}

		$lock = null;
		try {
			// a data folder the web server can't write gives the sources too, and an error in the log
			$root = self::root()->create();
			$lock = fopen($root->getPath() . '/' . $id . '.lock', 'c');
			if (!flock($lock, LOCK_EX | LOCK_NB)) {
				fclose($lock);
				$lock = null;
				return false;
			}
			if (!$tree->exists()) {
				$tmp = $root->getPath() . '/' . $id . '.tmp';
				self::write($tmp);
				if (!rename($tmp, $tree->getPath())) {
					throw new \RuntimeException("Could not move $tmp to " . $tree->getPath());
				}
				self::prune($id);
			}
			return true;
		} catch (\Throwable $e) {
			ErrorHandler::logException($e, 'neo build ' . $id);
			return false;
		} finally {
			// the lock file stays: unlinked, a request that opened it before could build next to one that creates a
			// new file (a few empty files, one per build)
			if ($lock) {
				flock($lock, LOCK_UN);
				fclose($lock);
			}
		}
	}

	/**
	 * Writes the minified scripts of all source folders below $target
	 */
	private static function write(string $target): void
	{
		if (is_dir($target)) {
			(new Folder($target))->delete();
		}
		$rootPath = GO::config()->root_path;
		foreach (self::sourceDirs() as $dir) {
			$it = new \RecursiveIteratorIterator(new \RecursiveDirectoryIterator($rootPath . $dir, \FilesystemIterator::SKIP_DOTS));
			foreach ($it as $file) {
				$rel = substr($file->getPathname(), strlen($rootPath));
				// test code and a module's own build tools never run in the page
				if (!preg_match('/\.m?js$/', $rel) || preg_match('#/(e2e|tests|node_modules)/#', substr($rel, strlen($dir)))) {
					continue;
				}
				$out = $target . '/' . $rel;
				is_dir(dirname($out)) || mkdir(dirname($out), 0777, true);
				$code = file_get_contents($file->getPathname());
				// unminified, but in the tree: it imports the tree's engine like the others
				if (!self::hasNestedTemplate($code)) {
					try {
						$code = (new JS($code))->minify();
					} catch (\Throwable $e) {
						ErrorHandler::logException($e, 'neo minify ' . $rel);
					}
				}
				file_put_contents($out, $code);
			}
		}
	}

	/**
	 * Whether a script has a template literal inside the ${...} of another one
	 *
	 * The minifier strips the whitespace inside the inner one (`${name ? `${name} <${mail}>` : mail}` loses its space),
	 * so such a file is copied unminified. Skips comments, strings and regular expression literals (a "/" after an
	 * operator, an opening bracket or nothing); errs on the safe side: a file the scan doesn't follow to its end
	 * counts as nested.
	 */
	public static function hasNestedTemplate(string $code): bool
	{
		// per open template literal: -1 in its text, else the brace depth inside its current ${ }
		$stack = [];
		$n = strlen($code);
		// last character of code that isn't whitespace: tells a regular expression from a division
		$prev = '';
		for ($i = 0; $i < $n; $i++) {
			$c = $code[$i];
			$top = count($stack) - 1;

			if ($top >= 0 && $stack[$top] === -1) {
				if ($c === '\\') {
					$i++;
				} else if ($c === '`') {
					array_pop($stack);
					$prev = '`';
				} else if ($c === '$' && ($code[$i + 1] ?? '') === '{') {
					$stack[$top] = 0;
					$i++;
				}
				continue;
			}

			$next = $code[$i + 1] ?? '';
			if (ctype_space($c)) {
				continue;
			}
			if ($c === '/' && $next !== '/' && $next !== '*' && ($prev === '' || str_contains('(,=:[!&|?{};+-*%<>~^', $prev))) {
				for ($i++, $class = false; $i < $n && ($class || $code[$i] !== '/'); $i++) {
					if ($code[$i] === "\n") {
						return true;
					}
					if ($code[$i] === '\\') {
						$i++;
					} else if ($code[$i] === '[') {
						$class = true;
					} else if ($code[$i] === ']') {
						$class = false;
					}
				}
				$prev = '/';
				continue;
			}
			if ($c === '/' && $next === '/') {
				$i = strpos($code, "\n", $i);
				if ($i === false) {
					break;
				}
				continue;
			}
			if ($c === '/' && $next === '*') {
				$i = strpos($code, '*/', $i + 2);
				if ($i === false) {
					return true;
				}
				$i++;
				continue;
			}
			$prev = $c;
			if ($c === '"' || $c === "'") {
				for ($i++; $i < $n && $code[$i] !== $c; $i++) {
					if ($code[$i] === "\n") {
						return true;
					}
					if ($code[$i] === '\\') {
						$i++;
					}
				}
			} else if ($c === '`') {
				if ($top >= 0) {
					return true;
				}
				$stack[] = -1;
			} else if ($top >= 0 && $c === '{') {
				$stack[$top]++;
			} else if ($top >= 0 && $c === '}') {
				$stack[$top] = $stack[$top] === 0 ? -1 : $stack[$top] - 1;
			}
		}
		return $stack !== [];
	}

	/**
	 * Deletes all trees but $current and the newest older ones (KEEP)
	 */
	private static function prune(string $current): void
	{
		$trees = [];
		foreach (self::root()->getChildren() as $child) {
			// a .tmp folder is a tree another request is still writing
			if ($child instanceof Folder && $child->getName() !== $current && !str_ends_with($child->getName(), '.tmp')) {
				$trees[$child->getPath()] = filemtime($child->getPath());
			}
		}
		arsort($trees);
		foreach (array_slice(array_keys($trees), self::KEEP) as $path) {
			// its lock file stays: unlinked, a request that opened it could build next to one that creates a new one
			(new Folder($path))->delete();
		}
	}
}
