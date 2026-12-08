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

		// the other files of a views/neo folder come from the install folder
		$this->assertSame(
			['path' => GO::config()->root_path . 'views/neo/resources/theme-map.json', 'type' => 'application/json', 'immutable' => true],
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
	 * A request that finds another one building the tree loads the sources instead of waiting
	 */
	public function testEnsureWhileAnotherRequestBuilds(): void
	{
		$id = 'test-locked-' . uniqid();
		$root = Build::root()->create();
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
		$root = Build::root()->create();
		foreach ($root->getChildren() as $child) {
			$child instanceof Folder && $child->delete();
		}
		foreach (range(1, 5) as $i) {
			$root->getFolder('old-' . $i)->create();
			touch($root->getPath() . '/old-' . $i, time() - 100 + $i);
		}
		$root->getFolder('other.tmp')->create();
		$root->getFolder('current')->create();

		(new \ReflectionMethod(Build::class, 'prune'))->invoke(null, 'current');

		$names = array_map(fn($f) => $f->getName(), array_filter($root->getChildren(), fn($f) => $f instanceof Folder));
		sort($names);
		$this->assertSame(['current', 'old-3', 'old-4', 'old-5', 'other.tmp'], $names);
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
