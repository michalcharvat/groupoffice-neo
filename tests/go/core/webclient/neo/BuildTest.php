<?php
namespace go\core\webclient\neo;

use GO;
use go\core\fs\Folder;
use go\core\webclient\Neo;
use PHPUnit\Framework\TestCase;

/**
 * The minified neo client and the debug switch (docs/neo-switch.md, "Debug switch")
 */
class BuildTest extends TestCase
{
	private array $config;

	/** @var string[] links and files a test made, removed in tearDown() */
	private array $made = [];

	protected function setUp(): void
	{
		$this->config = go()->getConfig();
		if (!is_dir(GO::config()->root_path . 'views/neo/node_modules/neo.mjs/src')) {
			$this->markTestSkipped('neo.mjs is not installed');
		}
	}

	protected function tearDown(): void
	{
		go()->setConfig($this->config);
		unset($_GET['neoPopup'], $_GET['neoBuild']);
		foreach (array_reverse($this->made) as $path) {
			is_dir($path) && !is_link($path) ? (new Folder($path))->delete() : @unlink($path);
		}
	}

	private function link(string $target, string $link): void
	{
		$this->assertTrue(symlink($target, $link), $link);
		$this->made[] = $link;
	}

	private function workerBuild(): string
	{
		return (new \ReflectionMethod(Neo::class, 'workerBuild'))->invoke(Neo::get(), 'en');
	}

	private function treeOf(string $build): ?string
	{
		return (new \ReflectionMethod(Neo::class, 'treeOf'))->invoke(null, $build);
	}

	private function buildId(): string
	{
		return (new \ReflectionMethod(Neo::class, 'buildId'))->invoke(Neo::get());
	}

	public function testDebugOffLoadsTheMinifiedTree(): void
	{
		go()->setConfig(['debug' => false] + $this->config);

		$build = $this->workerBuild();

		$this->assertSame('min.' . $this->buildId() . '-en', $build);
		$this->assertSame($this->buildId(), $this->treeOf($build));
		// the tree holds the shell, the engine and the installed modules' scripts, minified, without test code
		$tree = Build::root()->getPath() . '/' . $this->buildId() . '/';
		$this->assertFileExists($tree . 'views/neo/src/main/boot.mjs');
		$this->assertFileExists($tree . 'views/neo/node_modules/neo.mjs/src/Neo.mjs');
		$this->assertFileExists($tree . 'go/modules/community/notes/views/neo/Index.mjs');
		$this->assertLessThan(
			filesize(GO::config()->root_path . 'views/neo/node_modules/neo.mjs/src/Neo.mjs'),
			filesize($tree . 'views/neo/node_modules/neo.mjs/src/Neo.mjs')
		);
		$this->assertDirectoryDoesNotExist($tree . 'views/neo/e2e');
	}

	public function testDebugOnLoadsTheSources(): void
	{
		go()->setConfig(['debug' => true] + $this->config);

		$build = $this->workerBuild();

		$this->assertSame($this->buildId() . '-en', $build);
		$this->assertNull($this->treeOf($build));
	}

	/**
	 * A popup joins its opener's shared worker, so it loads what the opener loaded, whatever the setting is now
	 */
	public function testPopupLoadsWhatItsOpenerLoaded(): void
	{
		go()->setConfig(['debug' => true] + $this->config);
		$_GET['neoPopup'] = 'dialog-1';
		$_GET['neoBuild'] = 'min.26.0.1-14.1.0-123-abcdef12-en';

		$build = $this->workerBuild();

		$this->assertSame('min.26.0.1-14.1.0-123-abcdef12-en', $build);
		$this->assertSame('26.0.1-14.1.0-123-abcdef12', $this->treeOf($build));

		go()->setConfig(['debug' => false] + $this->config);
		$_GET['neoBuild'] = '26.0.1-14.1.0-123-abcdef12-pt_br';

		$this->assertNull($this->treeOf($this->workerBuild()));
	}

	public function testResolve(): void
	{
		$id = $this->buildId();
		Build::ensure($id);
		$tree = Build::root()->getPath() . '/' . $id . '/';

		$this->assertSame(
			['path' => $tree . 'views/neo/src/main/boot.mjs', 'type' => 'text/javascript', 'immutable' => true],
			Build::resolve('/' . $id . '/views/neo/src/main/boot.mjs')
		);
		$this->assertSame(
			['path' => $tree . 'go/modules/community/notes/views/neo/Index.mjs', 'type' => 'text/javascript', 'immutable' => true],
			Build::resolve('/' . $id . '/go/modules/community/notes/views/neo/Index.mjs')
		);

		// a script missing from the tree never comes from the sources: that would be a second engine
		$this->assertNull(Build::resolve('/' . $id . '/views/neo/src/NoSuchFile.mjs'));
		$this->assertNull(Build::resolve('/no-such-build/views/neo/src/main/boot.mjs'));

		// the theme is in the tree too, the other files of a views/neo folder come from the install folder
		$this->assertSame(
			['path' => $tree . 'views/neo/resources/theme-map.json', 'type' => 'application/json', 'immutable' => true],
			Build::resolve('/' . $id . '/views/neo/resources/theme-map.json')
		);
		$this->assertSame(
			['path' => GO::config()->root_path . 'views/neo/resources/images/reminder.png', 'type' => 'image/png', 'immutable' => false],
			Build::resolve('/' . $id . '/views/neo/resources/images/reminder.png')
		);
		if (is_file(GO::config()->root_path . 'views/neo/node_modules/marked/package.json')) {
			$this->assertSame('text/javascript', Build::resolve('/' . $id . '/views/neo/node_modules/marked/lib/marked.esm.js')['type'] ?? null);
		}

		// nothing outside a views/neo folder, no other file types, no way out of the folders
		foreach ([
			'/' . $id . '/config.php',
			'/' . $id . '/views/neo/lang.php',
			'/' . $id . '/views/neo/package-lock.json/../../../config.php',
			'/' . $id . '/views/neo/../../go/core/App.php',
			'/../' . $id . '/views/neo/src/main/boot.mjs',
			'/..' . '/views/neo/src/main/boot.mjs',
			'/' . $id . '/go/core/language/en.json',
			'/' . $id . '//views/neo/src/main/boot.mjs',
			'/' . $id . '/views/neo/test/credentials.local',
			'/' . $id . '/foo/views/neo/src/main/boot.mjs',
			'/' . $id . '.tmp/views/neo/src/main/boot.mjs',
		] as $pathInfo) {
			$this->assertNull(Build::resolve($pathInfo), $pathInfo);
		}
	}

	/**
	 * A fallback file must be a file of its views/neo folder of an allowed type, also behind a link
	 */
	public function testFallbackStaysInItsFolder(): void
	{
		$id = $this->buildId();
		Build::ensure($id);
		$dir = GO::config()->root_path . 'views/neo/resources/';
		$name = 'test-link-' . uniqid();

		// out of the install folder
		$this->link('/etc/passwd', $dir . $name . '.png');
		// a PHP file of the same folder, named like a stylesheet
		$this->link(GO::config()->root_path . 'views/neo/lang.php', $dir . $name . '.css');
		// a file of the install folder outside views/neo
		$this->link(GO::config()->root_path . 'package.json', $dir . $name . '.json');

		foreach (['png', 'css', 'json'] as $ext) {
			$this->assertNull(Build::resolve('/' . $id . '/views/neo/resources/' . $name . '.' . $ext), $ext);
		}

		// a library name that leads to a shell script
		$this->link(GO::config()->root_path . 'views/neo/src/Window.mjs', GO::config()->root_path . 'views/neo/lib/' . $name . '.mjs');
		$this->assertNull(Build::resolve('/' . $id . '/views/neo/lib/' . $name . '.mjs'));

		// the theme comes only from the tree: what it lacks is never the installation's newer theme
		$this->link(GO::config()->root_path . 'views/neo/resources', GO::config()->root_path . 'views/neo/dist/' . $name);
		$this->assertNull(Build::resolve('/' . $id . '/views/neo/dist/' . $name . '/theme-map.json'));

		// a link inside the folder to a file of an allowed type still works
		$this->link($dir . 'theme-map.json', $dir . $name . '-ok.json');
		$this->assertSame(realpath($dir . 'theme-map.json'), Build::resolve('/' . $id . '/views/neo/resources/' . $name . '-ok.json')['path'] ?? null);

		// the theme is in the tree: an old build keeps its own, cached for good
		$tree = Build::root()->getPath() . '/' . $id . '/';
		$this->assertSame(['path' => $tree . 'views/neo/resources/theme-map.json', 'type' => 'application/json', 'immutable' => true],
			Build::resolve('/' . $id . '/views/neo/resources/theme-map.json'));
	}

	/**
	 * A file of a tree is served only when it is one: not through a link someone put there
	 */
	public function testTreeFileStaysInTheTree(): void
	{
		$id = $this->buildId();
		Build::ensure($id);
		$src = Build::root()->getPath() . '/' . $id . '/views/neo/src/';
		$name = 'test-link-' . uniqid();

		$this->link('/etc/passwd', $src . $name . '.mjs');
		$this->link(GO::config()->root_path . 'views/neo/lang.php', $src . $name . '-php.mjs');

		$this->assertNull(Build::resolve('/' . $id . '/views/neo/src/' . $name . '.mjs'));
		$this->assertNull(Build::resolve('/' . $id . '/views/neo/src/' . $name . '-php.mjs'));
	}

	/**
	 * The tree is public: a script linked out of its source folder is not copied into it
	 */
	public function testBuildSkipsLinksOutOfTheSources(): void
	{
		$secret = sys_get_temp_dir() . '/neo-secret-' . uniqid() . '.mjs';
		file_put_contents($secret, 'export default "secret";');
		$this->made[] = $secret;
		$name = 'zz-test-link-' . uniqid() . '.mjs';
		$this->link($secret, GO::config()->root_path . 'views/neo/src/' . $name);
		$named = 'zz-test-named-' . uniqid() . '.mjs';
		file_put_contents(GO::config()->root_path . 'views/neo/src/' . $named, $secret);
		$this->made[] = GO::config()->root_path . 'views/neo/src/' . $named;

		$id = 'test-links-' . uniqid();
		$this->made[] = Build::root()->getPath() . '/' . $id;
		$this->assertTrue(Build::ensure($id));

		$this->assertFileDoesNotExist(Build::root()->getPath() . '/' . $id . '/views/neo/src/' . $name);
		$this->assertFileExists(Build::root()->getPath() . '/' . $id . '/views/neo/src/main/boot.mjs');
		// the minifier reads a file whose name is a script's whole text: it gets the path instead
		$this->assertStringNotContainsString('export default', file_get_contents(Build::root()->getPath() . '/' . $id . '/views/neo/src/' . $named));
	}

	/**
	 * A tree is a folder write() made: a link named like a build is neither served nor taken as built
	 */
	public function testLinkedTreeIsRefused(): void
	{
		$id = '26.0.1-14.1.0-' . substr(md5(uniqid()), 0, 12);
		$this->link(GO::config()->root_path, Build::root()->getPath() . '/' . $id);

		$this->assertNull(Build::resolve('/' . $id . '/views/neo/src/main/boot.mjs'));
		$this->assertFalse(Build::ensure($id));
		// and the next page loads don't try again at once
		$this->made[] = Build::root()->getPath() . '/' . $id . '.failed';
		$this->assertFileExists(Build::root()->getPath() . '/' . $id . '.failed');
	}

	/**
	 * A dangling link in a module's views/neo doesn't stop the page: the build id skips it
	 */
	public function testDanglingLinkInTheSources(): void
	{
		go()->setConfig(['debug' => false] + $this->config);
		$this->link('/nonexistent/' . uniqid() . '.mjs', GO::config()->root_path . 'views/neo/src/zz-dangling-' . uniqid() . '.mjs');
		// nor a folder it can't read
		$closed = GO::config()->root_path . 'views/neo/src/zz-closed-' . uniqid();
		mkdir($closed);
		touch($closed . '/x.mjs');
		chmod($closed, 0);
		$this->made[] = $closed . '/x.mjs';
		$this->made[] = $closed;

		try {
			$this->assertMatchesRegularExpression('/-[0-9a-f]{12}$/', (new \ReflectionMethod(Neo::class, 'findBuildId'))->invoke(Neo::get()));
			// a source folder itself unreadable (a module's views/neo)
			$this->assertSame([], iterator_to_array(Build::files($closed)));
		} finally {
			chmod($closed, 0755);
		}
	}

	/**
	 * Locks, trees being written and prune() stay in the data folder: a linked cache/neo is refused
	 */
	public function testLinkedCacheFolderIsRefused(): void
	{
		$cache = go()->getDataFolder()->getPath() . '/cache/neo';
		$keep = $cache . '-keep-' . uniqid();
		$elsewhere = sys_get_temp_dir() . '/neo-elsewhere-' . uniqid();
		mkdir($elsewhere);
		Build::root();
		$this->assertTrue(rename($cache, $keep));

		try {
			symlink($elsewhere, $cache);

			$this->assertFalse(Build::ensure('test-linked-' . uniqid()));
			$this->assertNull(Build::resolve('/' . $this->buildId() . '/views/neo/src/main/boot.mjs'));
			$this->assertSame([], array_values(array_diff(scandir($elsewhere), ['.', '..'])));
			$this->expectException(\RuntimeException::class);
			Build::root();
		} finally {
			@unlink($cache);
			rename($keep, $cache);
			rmdir($elsewhere);
		}
	}

	/**
	 * A build that failed waits RETRY_AFTER before a page load tries again; the pages load the sources meanwhile
	 */
	public function testLinkedCacheParentIsRefused(): void
	{
		$data = go()->getDataFolder()->getPath();
		$keep = $data . '/cache-keep-' . uniqid();
		$elsewhere = sys_get_temp_dir() . '/neo-elsewhere-' . uniqid();
		mkdir($elsewhere);
		$this->assertTrue(rename($data . '/cache', $keep));

		try {
			symlink($elsewhere, $data . '/cache');

			$this->assertFalse(Build::ensure('test-linked-' . uniqid()));
			// nothing created through the link
			$this->assertSame([], array_values(array_diff(scandir($elsewhere), ['.', '..'])));
		} finally {
			@unlink($data . '/cache');
			rename($keep, $data . '/cache');
			rmdir($elsewhere);
		}
	}

	/**
	 * A tree without the shell, the engine or the theme is no tree: the build fails and waits
	 */
	public function testMissingSourceRootFailsTheBuild(): void
	{
		$theme = GO::config()->root_path . 'views/neo/dist/development';
		$keep = $theme . '-keep-' . uniqid();
		$id = 'test-missing-' . uniqid();
		$this->made[] = Build::root()->getPath() . '/' . $id . '.failed';
		$this->assertTrue(rename($theme, $keep));
		try {
			$this->assertFalse(Build::ensure($id));
		} finally {
			rename($keep, $theme);
		}
		$this->assertDirectoryDoesNotExist(Build::root()->getPath() . '/' . $id);
		$this->assertFileExists(Build::root()->getPath() . '/' . $id . '.failed');
	}

	/**
	 * The cached build id changes with Build::FORMAT: a deploy that only changes the tree format gets new trees
	 */
	public function testBuildIdCacheKeyHasTheFormat(): void
	{
		$debugger = go()->getDebugger()->enabled;
		go()->getDebugger()->enabled = false;
		$themeMap = GO::config()->root_path . 'views/neo/resources/theme-map.json';
		$neoVersion = (new \ReflectionMethod(Neo::class, 'neoVersion'))->invoke(Neo::get());
		// the key before FORMAT was in it
		$old = 'neoBuildId-' . go()->getVersion() . '-' . $neoVersion . '-' . (is_file($themeMap) ? filemtime($themeMap) : 0);
		go()->getCache()->set($old, 'stale-id');
		try {
			$this->assertNotSame('stale-id', (new \ReflectionMethod(Neo::class, 'buildId'))->invoke(Neo::get()));
		} finally {
			go()->getCache()->delete($old);
			go()->getDebugger()->enabled = $debugger;
		}
	}

	/**
	 * A link at a build's lock, failure mark or staging folder is refused, not followed
	 */
	public function testLinkedLockIsRefused(): void
	{
		$target = sys_get_temp_dir() . '/neo-target-' . uniqid();
		file_put_contents($target, 'keep');
		$this->made[] = $target;
		foreach (['.lock', '.failed', '.tmp'] as $suffix) {
			$id = 'test-linked-' . uniqid();
			$this->link($target, Build::root()->getPath() . '/' . $id . $suffix);
			$this->assertFalse(Build::ensure($id), $suffix);
			$this->assertDirectoryDoesNotExist(Build::root()->getPath() . '/' . $id);
			$this->assertSame('keep', file_get_contents($target), $suffix);
		}
	}

	public function testFailedBuildWaits(): void
	{
		$id = 'test-failed-' . uniqid();
		$failed = Build::root()->getPath() . '/' . $id . '.failed';
		touch($failed);
		$this->made[] = $failed;

		$this->assertFalse(Build::ensure($id));
		$this->assertDirectoryDoesNotExist(Build::root()->getPath() . '/' . $id);

		// later it tries again, and a success removes the mark
		touch($failed, time() - 3600);
		$this->made[] = Build::root()->getPath() . '/' . $id;
		$this->assertTrue(Build::ensure($id));
		$this->assertFileDoesNotExist($failed);
	}

	/**
	 * A request that finds another one building the tree loads the sources instead of waiting
	 */
	public function testEnsureWhileAnotherRequestBuilds(): void
	{
		$id = 'test-locked-' . uniqid();
		$root = Build::root();
		$lock = fopen($root->getPath() . '/' . $id . '.lock', 'c');
		flock($lock, LOCK_EX);

		try {
			$this->assertFalse(Build::ensure($id));
			$this->assertDirectoryDoesNotExist($root->getPath() . '/' . $id);
		} finally {
			flock($lock, LOCK_UN);
			fclose($lock);
			@unlink($root->getPath() . '/' . $id . '.lock');
		}
	}

	public function testOlderTreesArePruned(): void
	{
		$root = Build::root();
		foreach ($root->getChildren() as $child) {
			$child instanceof Folder && $child->delete();
		}
		foreach (range(1, 5) as $i) {
			$root->getFolder('26.0.1-14.1.0-00000000000' . $i)->create();
			touch($root->getPath() . '/26.0.1-14.1.0-00000000000' . $i . '/.neo-build');
			touch($root->getPath() . '/26.0.1-14.1.0-00000000000' . $i, time() - 100 + $i);
		}
		$root->getFolder('other.tmp')->create();
		$root->getFolder('current')->create();
		// only trees write() made: not a folder without its marker, nor one with a name no build id has
		$root->getFolder('foreign')->create();
		touch($root->getPath() . '/foreign', time() - 1000);
		// a prerelease build id is a build id; a malformed one, or a tree whose marker is a link, is not
		$root->getFolder('26.0.1-rc1-14.1.0-beta.2-00000000000a')->create();
		touch($root->getPath() . '/26.0.1-rc1-14.1.0-beta.2-00000000000a/.neo-build');
		touch($root->getPath() . '/26.0.1-rc1-14.1.0-beta.2-00000000000a', time() - 1000);
		$root->getFolder('26.0.1-14.1.0-0000000000ab')->create();
		$this->link('/etc/hostname', $root->getPath() . '/26.0.1-14.1.0-0000000000ab/.neo-build');
		touch($root->getPath() . '/26.0.1-14.1.0-0000000000ab', time() - 1000);
		foreach (['backup', 'backup-0123456789ab', '26.0.1_x-14.1.0-0000000000ac', '26.0.1-14.1.0--0000000000ad'] as $name) {
			$root->getFolder($name)->create();
			touch($root->getPath() . '/' . $name . '/.neo-build');
			touch($root->getPath() . '/' . $name, time() - 1000);
		}

		(new \ReflectionMethod(Build::class, 'prune'))->invoke(null, 'current');

		$names = array_map(fn($f) => $f->getName(), array_filter($root->getChildren(), fn($f) => $f instanceof Folder));
		sort($names);
		$this->assertSame(['26.0.1-14.1.0--0000000000ad', '26.0.1-14.1.0-000000000003', '26.0.1-14.1.0-000000000004',
			'26.0.1-14.1.0-000000000005', '26.0.1-14.1.0-0000000000ab', '26.0.1_x-14.1.0-0000000000ac', 'backup',
			'backup-0123456789ab', 'current', 'foreign', 'other.tmp'], $names);
	}

	/**
	 * The tree holds every module folder: the core imports scripts of modules that may be disabled
	 */
	public function testSourceDirs(): void
	{
		$this->assertContains('views/neo/node_modules/neo.mjs/src', Build::sourceDirs());
		$this->assertContains('go/modules/community/notes/views/neo', Build::sourceDirs());
		$this->assertContains('go/modules/community/addressbook/views/neo', Build::sourceDirs());
		$this->assertMatchesRegularExpression('/^' . preg_quote(go()->getVersion(), '/') . '-[\w.-]+-[0-9a-f]{12}$/', $this->buildId());
	}

	/**
	 * The minifier strips the whitespace of a template literal inside another one's ${...}: such files stay as they are
	 */
	public function testNestedTemplatesAreFound(): void
	{
		$this->assertTrue(Build::hasNestedTemplate('const a = `${name ? `${name} <${mail}>` : mail}`;'));
		$this->assertTrue(Build::hasNestedTemplate('x = `${rows.map(row => { return `<b>${row}</b>` })}`'));
		// a scan that doesn't reach the end counts as nested
		$this->assertTrue(Build::hasNestedTemplate('const s = "never closed' . "\n" . '";'));
		// quotes in regular expressions don't hide a nested template
		$this->assertTrue(Build::hasNestedTemplate("const before = /'/; const label = `\${name ? `\${name} <\${mail}>` : mail}`; const after = /'/;"));
		$this->assertTrue(Build::hasNestedTemplate("x = a.replace(/[`/]/g, ''); y = `\${`a`}`;"));

		$this->assertFalse(Build::hasNestedTemplate('const a = `${a} and ${b}`, b = `${ {x: 1}.x }`;'));
		$this->assertFalse(Build::hasNestedTemplate('const half = total / 2, rate = `${total / 4} of ${half}`;'));
		$this->assertFalse(Build::hasNestedTemplate("// a ` in a comment\nconst a = '`', b = \"`\"; /* ` */ const c = `\\``;"));
	}
}
