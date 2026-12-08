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
	 * What a tree holds and how: Neo::buildId() hashes it, so a change here gives new trees also without a new GO version
	 */
	public const FORMAT = '4';

	/**
	 * The theme the worker loads: copied into each tree (not audit output or other files in dist/)
	 */
	public const THEME = ['views/neo/dist/development', 'views/neo/resources/theme-map.json'];

	/**
	 * Seconds a failed build waits before the next page load tries again; the pages load the sources meanwhile
	 */
	private const RETRY_AFTER = 600;

	/**
	 * Build ids build.php accepts in its URL (Neo::buildId() makes "<GO version>-<neo.mjs version>-<hash>")
	 */
	private const ID = '/^[\w-]+(\.[\w-]+)*$/';

	/**
	 * Names prune() may delete: exactly what Neo::buildId() makes
	 */
	private const BUILT_ID = '/^\d+(\.\d+)+(-[a-z][0-9a-z.]*)?-\d+(\.\d+)+(-[a-z][0-9a-z.]*)?-[0-9a-f]{12}$/i';

	/**
	 * Without these a tree would lack the shell, the engine or the theme: the build fails instead
	 */
	private const REQUIRED = ['views/neo/apps', 'views/neo/src', 'views/neo/node_modules/neo.mjs/src', ...self::THEME];

	/**
	 * File in each tree write() made: no folder without it is served or deleted
	 */
	private const MARKER = '.neo-build';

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
			|| !preg_match(self::ID, $id)
			// a tree still being written (ensure())
			|| str_ends_with($id, '.tmp')
			// no "." or ".." segment
			|| !preg_match('#^([\w@+-]+(\.[\w@+-]+)*/)*[\w@+-]+(\.[\w@+-]+)*$#', $path)
			|| !preg_match('#^(views/neo|go/modules/[\w-]+/[\w-]+/views/neo|modules/[\w-]+/views/neo|promodules/[\w-]+/views/neo)/#', $path, $folder)) {
			return null;
		}

		try {
			$tree = self::root()->getPath() . '/' . $id;
		} catch (\Throwable $e) {
			return null;
		}
		if (self::isTree($tree) && file_exists($tree . '/' . $path)) {
			// the URL carries the build id: a changed script is a new tree
			$file = self::contained($tree . '/' . $path, $tree);
			return $file === null ? null : ['path' => $file, 'type' => $type, 'immutable' => true];
		}

		// the theme of a tree is in the tree: an old build URL never gets the installation's newer one
		// (also in another case: a case-insensitive file system finds the same file)
		if (str_starts_with(strtolower($path), 'views/neo/dist/') || strtolower($path) === 'views/neo/resources/theme-map.json') {
			return null;
		}

		// only libraries run beside the tree: GO.main.addon.* load them as classic scripts or with their own base URL
		if ($type === 'text/javascript' && !preg_match('#^views/neo/(lib/|node_modules/(?!neo\.mjs/))#i', $path)) {
			return null;
		}

		// not through a link out of its views/neo folder (or out of views/neo/node_modules, which a checkout may link)
		$rootPath = GO::config()->root_path;
		$file = self::contained($rootPath . $path, $rootPath .
			(str_starts_with($path, 'views/neo/node_modules/') ? 'views/neo/node_modules' : $folder[1]));
		if ($file === null) {
			return null;
		}
		// a library script also where it really is: never a shell, engine or module script (also through a linked lib/)
		if ($type === 'text/javascript') {
			foreach (self::sourceDirs() as $dir) {
				if (self::inside($file, $rootPath . $dir)) {
					return null;
				}
			}
		}

		// fonts, images and libraries: the theme is in the tree
		return ['path' => $file, 'type' => $type, 'immutable' => false];
	}

	/**
	 * Whether a real path is inside a folder (the folder's real path)
	 */
	private static function inside(string $real, string $folder): bool
	{
		$folder = realpath($folder);
		// case-insensitive: refuses more, never less
		return $folder !== false && str_starts_with(strtolower($real), strtolower($folder) . '/');
	}

	/**
	 * Whether a path is a tree write() made: a folder, not a link, with the marker
	 */
	private static function isTree(string $path): bool
	{
		return is_dir($path) && !is_link($path) && is_file($path . '/' . self::MARKER) && !is_link($path . '/' . self::MARKER);
	}

	/**
	 * The file a path leads to, when it is inside $folder (also after following links) and has the path's own extension
	 *
	 * A link named like a stylesheet must not serve a PHP file or one outside the folder.
	 *
	 * @return string|null the real path
	 */
	private static function contained(string $path, string $folder): ?string
	{
		$real = realpath($path);
		$folder = realpath($folder);
		if ($real === false || $folder === false || !is_file($real) || !str_starts_with($real, $folder . '/')) {
			return null;
		}
		$ext = strtolower(pathinfo($real, PATHINFO_EXTENSION));
		return isset(self::TYPES[$ext]) && $ext === strtolower(pathinfo($path, PATHINFO_EXTENSION)) ? $real : null;
	}

	/**
	 * Folder of the trees in the data folder: cache/neo, created when missing
	 *
	 * @throws \RuntimeException when cache or cache/neo is a link (or not a folder): the locks, the trees being
	 * written and prune() must stay in the data folder
	 */
	public static function root(): Folder
	{
		$data = realpath(go()->getDataFolder()->getPath());
		if ($data === false) {
			throw new \RuntimeException('No data folder');
		}
		// cache first, so nothing is created through a link
		foreach (['cache', 'cache/neo'] as $name) {
			$path = $data . '/' . $name;
			if (!file_exists($path) && !is_link($path)) {
				mkdir($path, 0777);
			}
			if (is_link($path) || realpath($path) !== $path) {
				throw new \RuntimeException($path . ' must be a folder in the data folder, not a link');
			}
		}
		return new Folder($data . '/cache/neo');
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
		$lock = null;
		try {
			// a data folder the web server can't write gives the sources too, and an error in the log
			$root = self::root();
			$tree = $root->getFolder($id);
			if (self::isTree($tree->getPath())) {
				return true;
			}
			// a failed build isn't tried again on every page load
			$failed = $root->getPath() . '/' . $id . '.failed';
			$waiting = function () use ($failed): bool {
				clearstatcache(true, $failed);
				return is_file($failed) && filemtime($failed) > time() - self::RETRY_AFTER;
			};
			if ($waiting()) {
				return false;
			}
			foreach (['.lock', '.failed', '.tmp'] as $suffix) {
				if (is_link($root->getPath() . '/' . $id . $suffix)) {
					throw new \RuntimeException($root->getPath() . '/' . $id . $suffix . ' is a link: remove it');
				}
			}
			$lock = fopen($root->getPath() . '/' . $id . '.lock', 'c');
			// again under the lock: a build that failed meanwhile
			if (!flock($lock, LOCK_EX | LOCK_NB) || $waiting()) {
				fclose($lock);
				$lock = null;
				return false;
			}
			if (file_exists($tree->getPath()) || is_link($tree->getPath())) {
				if (self::isTree($tree->getPath())) {
					return true;
				}
				throw new \RuntimeException($tree->getPath() . ' is not a tree this build wrote: remove it');
			}
			$tmp = $root->getPath() . '/' . $id . '.tmp';
			// marked before the work: a request killed by a memory or time limit can't catch anything
			touch($failed);
			self::write($tmp);
			if (!rename($tmp, $tree->getPath())) {
				throw new \RuntimeException("Could not move $tmp to " . $tree->getPath());
			}
			is_file($failed) && unlink($failed);
			self::prune($id);
			return true;
		} catch (\Throwable $e) {
			// holding the lock: this request tried, so the next ones wait (not when root() refused the data folder)
			$lock && isset($failed) && !is_link($failed) && @touch($failed);
			ErrorHandler::logException($e, 'neo build ' . $id . ' (the pages load the sources; next try in ' . self::RETRY_AFTER . ' s)');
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
		mkdir($target, 0777, true);
		$rootPath = GO::config()->root_path;
		foreach (self::REQUIRED as $required) {
			if (!is_readable($rootPath . $required) || !file_exists($rootPath . $required)) {
				throw new \RuntimeException($rootPath . $required . ' is missing or unreadable: no tree without it');
			}
		}
		// the theme too: build.php serves the tree for good, and Neo::buildId() hashes these with debug off
		$sources = self::sourceDirs();
		foreach ([...$sources, ...self::THEME] as $dir) {
			$theme = !in_array($dir, $sources, true);
			// a linked theme folder must not publish files from elsewhere
			$container = $rootPath . ($theme ? 'views/neo' : $dir);
			if (is_file($rootPath . $dir)) {
				$files = [new \SplFileInfo($rootPath . $dir)];
				$dir = dirname($dir);
			} else {
				$files = self::files($rootPath . $dir);
			}
			foreach ($files as $file) {
				$rel = substr($file->getPathname(), strlen($rootPath));
				// test code and a module's own build tools never run in the page
				if ($theme ? !isset(self::TYPES[strtolower($file->getExtension())])
						: !preg_match('/\.m?js$/', $rel) || preg_match('#/(e2e|tests|node_modules)/#', substr($rel, strlen($dir)))) {
					continue;
				}
				// the tree is public: not through a link out of the source folder
				$source = self::contained($file->getPathname(), $container);
				if ($source === null) {
					ErrorHandler::log('neo build: skipped ' . $rel . ', it links out of ' . $dir);
					continue;
				}
				$out = $target . '/' . $rel;
				is_dir(dirname($out)) || mkdir(dirname($out), 0777, true);
				if ($theme) {
					copy($source, $out);
					continue;
				}
				$code = file_get_contents($source);
				// unminified, but in the tree: it imports the tree's engine like the others
				if (!self::hasNestedTemplate($code)) {
					try {
						// the path, not the code: the minifier reads a file whose name a script's text is
						$code = (new JS($source))->minify();
					} catch (\Throwable $e) {
						ErrorHandler::logException($e, 'neo minify ' . $rel);
					}
				}
				file_put_contents($out, $code);
			}
		}
		touch($target . '/' . self::MARKER);
	}

	/**
	 * The files below a folder; a subfolder that can't be read is skipped
	 *
	 * @return \Iterator<\SplFileInfo>
	 */
	public static function files(string $dir): \Iterator
	{
		try {
			return new \RecursiveIteratorIterator(new \RecursiveDirectoryIterator($dir, \FilesystemIterator::SKIP_DOTS),
				\RecursiveIteratorIterator::LEAVES_ONLY, \RecursiveIteratorIterator::CATCH_GET_CHILD);
		} catch (\UnexpectedValueException $e) {
			// missing or unreadable
			return new \EmptyIterator();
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
		foreach (self::root()->getChildren(false) as $child) {
			// only trees write() made (a .tmp folder is one another request is still writing)
			$path = $child->getPath();
			if ($child->getName() !== $current && preg_match(self::BUILT_ID, $child->getName()) && self::isTree($path)) {
				$trees[$path] = filemtime($path);
			}
		}
		arsort($trees);
		foreach (array_slice(array_keys($trees), self::KEEP) as $path) {
			// its lock file stays: unlinked, a request that opened it could build next to one that creates a new one
			(new Folder($path))->delete();
		}
	}
}
