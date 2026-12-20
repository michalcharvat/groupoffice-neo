<?php

namespace go\core\webclient;

use GO;
use go\core\ErrorHandler;
use go\core\fs\File;
use go\core\SingletonTrait;
use go\core\webclient\neo\Build;

/**
 * neo.mjs webclient
 *
 * The default webclient, rendered instead of the ExtJS3 Layout.php unless
 * Webclient::current() picks the classic client. The shell lives in views/neo, modules provide
 * their UI in views/neo/Index.mjs.
 *
 * neo resolves its workers, theme CSS and the app relative to the document base
 * and assumes the page sits at apps/<name>/index.html, so the page gets
 * <base href="views/neo/apps/go/">.
 */
class Neo {

	use SingletonTrait;

	/**
	 * neo.mjs's cascade layers, weakest first (LAYER_ORDER in neo.mjs buildScripts/util/themeCssLayers.mjs,
	 * checked by tests/neoLayers.test.mjs). The page declares them before its own sheets join `neo.rules`:
	 * the first declaration of a layer fixes its place.
	 */
	private const CSS_LAYERS = ['neo.vendor', 'neo.roles', 'neo.base', 'neo.theme', 'neo.rules', 'neo.apps.base', 'neo.apps.theme', 'neo.apps.rules'];

	/**
	 * Whether this page renders the neo client (see Webclient::current())
	 */
	public static function enabled(): bool
	{
		return Webclient::current() === Webclient::NEO;
	}

	/**
	 * Files of all installed modules that ship a neo UI
	 *
	 * @param string $name file in the module's views/neo folder
	 * @return string[] URLs relative to the web root, cache-busted with the modification time
	 */
	private function moduleFiles(string $name): array
	{
		return $this->cached('neoModuleFiles-' . $name, fn() => $this->findModuleFiles($name));
	}

	/**
	 * Value from the cache unless the debugger is on (dev checkouts see every change at once)
	 *
	 * The key carries the GO and neo.mjs versions and the theme map's mtime, so an upgrade or a
	 * theme build gives new values; module install, enable and upgrade flush the cache like the
	 * ExtJS scripts.
	 */
	private function cached(string $key, callable $fn)
	{
		if (go()->getDebugger()->enabled) {
			return $fn();
		}

		$themeMap = GO::config()->root_path . 'views/neo/resources/theme-map.json';
		$key .= '-' . go()->getVersion() . '-' . $this->neoVersion() . '-' . (is_file($themeMap) ? filemtime($themeMap) : 0);

		$value = go()->getCache()->get($key);
		if ($value === null) {
			$value = $fn();
			go()->getCache()->set($key, $value);
		}
		return $value;
	}

	private function findModuleFiles(string $name): array
	{
		$files = [];
		$rootPath = GO::config()->root_path;
		foreach (GO::modules()->getAllModules(true) as $module) {
			$file = new File($module->moduleManager->path() . 'views/neo/' . $name);
			if ($file->exists()) {
				$files[] = str_replace($rootPath, '', $file->getPath()) . '?v=' . $file->getModifiedAt()->format('U');
			}
		}
		return $files;
	}

	/**
	 * Font Awesome stylesheets of the page: the core's Free copy (views/neo/resources/fontawesome)
	 * unless a module ships views/neo/fontawesome.css, which replaces it (sf/fontawesome: Pro, same
	 * class names), so the page never loads both
	 *
	 * @param string $root url of the GroupOffice root
	 * @return string[] urls
	 */
	private function iconStylesheets(string $root): array
	{
		$replacements = array_map(fn($s) => $root . $s, $this->moduleFiles('fontawesome.css'));
		return $replacements ?: [$root . 'views/neo/resources/fontawesome/css/all.min.css?v=7.3.1'];
	}

	/**
	 * Modules of the logged-in user that have a main panel in the classic client
	 *
	 * The neo shell offers those without a neo main view in its apps menu; they open in the
	 * classic client (docs/neo-switch.md, D3). Lists only enabled modules the logged-in user
	 * may read (module ACL, Module::isAvailableFor()); the classic client checks permissions
	 * again when the module opens.
	 *
	 * @return array[] [['package' => string|null, 'name' => string, 'title' => string, 'route' => string, 'entities' => string[]], ...]
	 */
	public function classicApps(): array
	{
		// a build without the classic client has nothing to launch (and no scripts to scan)
		if (!Webclient::classicAvailable()) {
			return [];
		}

		// scanning the scripts is per installation, the ACL filter per user
		// by module id: modules of different packages may share a name (amd/tasks, community/tasks)
		$panels = $this->cached('neoClassicPanels', function () {
			$panels = [];
			foreach (GO::modules()->getAllModules(true) as $module) {
				$panel = Extjs3::get()->classicMainPanel($module);
				if ($panel !== null) {
					$panels[$module->id] = $panel;
				}
			}
			return $panels;
		});

		// entity types per module id: the classic client opens #<entity>/<id> of its modules
		$entities = [];
		foreach (\go\core\orm\EntityType::findAll() as $type) {
			$entities[$type->getModuleId()][] = $type->getName();
		}

		$userId = go()->getAuthState() ? go()->getAuthState()->getUserId() : null;
		if (!$userId) {
			return [];
		}

		$apps = [];
		foreach (GO::modules()->getAllModules(true) as $module) {
			$panel = $panels[$module->id] ?? null;
			if (!$module->enabled || !$panel) {
				continue;
			}
			// the user's permission on the module (its ACL), at the level the classic panel requires
			if (!\go\core\model\Module::isAvailableFor($module->package ?: 'legacy', $module->name, $userId, $panel['level'])) {
				continue;
			}
			$apps[] = [
				'package' => $module->package ?: null,
				'name' => $module->name,
				'title' => $module->moduleManager->getTitle(),
				'route' => $panel['route'],
				'entities' => $entities[$module->id] ?? []
			];
		}
		return $apps;
	}

	/**
	 * Extra buttons of the login screen (ExtJS: go.login.LoginDialog.addSignInButton()
	 * in a module's App::EVENT_HEAD script). A module's views/neo/login.php returns
	 * [['text' => 'Sign in with X', 'url' => 'api/page.php/...'], ...], url relative to GO.
	 *
	 * @return array[]
	 */
	private function loginButtons(): array
	{
		$buttons = [];
		foreach (GO::modules()->getAllModules(true) as $module) {
			$file = $module->moduleManager->path() . 'views/neo/login.php';
			if (!is_file($file)) {
				continue;
			}
			try {
				$buttons = array_merge($buttons, (array) (static fn() => include $file)());
			} catch (\Throwable $e) {
				\go\core\ErrorHandler::logException($e);
			}
		}
		return array_values(array_filter($buttons, fn($b) => is_array($b) && isset($b['text'], $b['url'])));
	}

	/**
	 * Shared worker name suffix of this page
	 *
	 * A popup (?neoPopup=) must join its opener's worker, which holds the component
	 * it adopts. The opener passes its own build (?neoBuild=): the UI sources may
	 * have changed since the opener loaded, and a fresh buildId() would start a new
	 * worker that knows nothing of the component. The build also tells which code the
	 * opener loaded: "min.<build id>-<iso>" the minified tree (Build), else the sources.
	 *
	 * Without $config['debug'] the page loads the minified tree (built here when missing);
	 * with it, or while another request is still building the tree, the sources.
	 */
	private function workerBuild(string $iso): string
	{
		$build = $_GET['neoBuild'] ?? null;
		if ($this->popupId() !== null && is_string($build) && preg_match('/^[\w.-]{1,100}$/', $build)) {
			return $build;
		}
		// once: uncached for a debug_usernames user, a second call could name a tree that was never built
		$id = $this->buildId();
		if (empty(go()->getConfig()['debug']) && Build::ensure($id)) {
			return 'min.' . $id . '-' . $iso;
		}
		return $id . '-' . $iso;
	}

	/**
	 * Builds the minified tree of the installed client code unless it exists (cli.php core/Neo/build)
	 *
	 * The neo page builds it itself when it is missing; a deploy script can build it beforehand.
	 *
	 * @return string|null its build id, null when another process is building it or the build failed
	 */
	public function build(): ?string
	{
		$id = $this->buildId();
		return Build::ensure($id) ? $id : null;
	}

	/**
	 * The minified tree a worker build loads, null for the sources
	 */
	private static function treeOf(string $build): ?string
	{
		return preg_match('/^min\.(.+)-\w+$/', $build, $m) ? $m[1] : null;
	}

	private function popupId(): ?string
	{
		$id = $_GET['neoPopup'] ?? null;
		return is_string($id) && preg_match('/^[\w-]{1,100}$/', $id) ? $id : null;
	}

	/**
	 * Build id for the shared worker name
	 *
	 * A SharedWorker lives as long as any GO tab is open, and new tabs connect
	 * to it. Its name carries the GO and neo.mjs versions and a hash of every file of the neo UI
	 * sources (Build::sourceDirs()) and the theme map, so a changed UI gets a new worker instead
	 * of the old code. The neo.mjs version is needed because npm installs its files with a fixed
	 * mtime. Without $config['debug'] it names the minified tree (Build), whose URLs are cached
	 * for good: the hash is of the files' contents (once per cache flush). With debug it is computed
	 * on every page load and the sources are revalidated: path, mtime and size are enough.
	 */
	private function buildId(): string
	{
		// the format too: a deploy that only changes what a tree holds must not keep the cached id
		return $this->cached('neoBuildId-' . Build::FORMAT, fn() => $this->findBuildId());
	}

	private function findBuildId(): string
	{
		$contents = empty(go()->getConfig()['debug']);
		// with debug off everything build.php serves for good: the tree's sources, the engine (also patched under the
		// same version) and the theme (Build::THEME); with debug the neo.mjs version stands for the engine
		$dirs = $contents ? [...Build::sourceDirs(), Build::THEME[0]] : array_diff(Build::sourceDirs(), ['views/neo/node_modules/neo.mjs/src']);
		$dirs = array_map(fn($dir) => GO::config()->root_path . $dir, $dirs);

		// a theme build adds CSS files the worker only knows from its theme map
		$themeMap = GO::config()->root_path . 'views/neo/resources/theme-map.json';
		$hash = hash_init('md5');
		hash_update($hash, Build::FORMAT);
		// unreadable counts as missing: the page renders, the build fails on it (Build::REQUIRED) and the pages load the sources
		hash_update($hash, !is_file($themeMap) || !is_readable($themeMap) ? '0' : ($contents ? md5_file($themeMap) : filemtime($themeMap) . '-' . filesize($themeMap)));
		foreach ($dirs as $dir) {
			foreach (Build::files($dir) as $file) {
				// a dangling or unreadable link counts as a name: the build skips it, the page must still render
				$readable = $file->isFile() && $file->isReadable();
				hash_update($hash, "\n" . $file->getPathname() . ':' . (!$readable ? '-' : ($contents ? md5_file($file->getPathname()) : $file->getMTime() . ':' . $file->getSize())));
			}
		}
		return go()->getVersion() . '-' . $this->neoVersion() . '-' . substr(hash_final($hash), 0, 12);
	}

	/**
	 * Installed neo.mjs version, from views/neo/node_modules/neo.mjs/package.json
	 *
	 * @return string the version, or "0" when neo.mjs is not installed
	 */
	private function neoVersion(): string
	{
		static $version = null;

		if ($version === null) {
			$file = GO::config()->root_path . 'views/neo/node_modules/neo.mjs/package.json';
			$json = is_file($file) ? json_decode((string) file_get_contents($file), true) : null;
			$version = is_array($json) && is_string($json['version'] ?? null) ? $json['version'] : '0';
		}
		return $version;
	}

	/**
	 * All translations of the current language as JSON, served by views/neo/lang.php
	 *
	 * Cached next to the ExtJS language script, so Extjs3::flushCache() (module
	 * install, upgrade) rebuilds it too.
	 */
	public function getLanguageFile(): File
	{
		$iso = go()->getLanguage()->getIsoCode();
		$cacheFile = go()->getDataFolder()->getFile('cache/clientscripts/neo_lang_' . $iso . '.json');

		if (!$cacheFile->exists()) {
			$cacheFile->getFolder()->create();
			$cacheFile->putContents(json_encode(go()->getLanguage()->getAllLanguage()));
		}
		return $cacheFile;
	}

	/**
	 * Languages of the login screen's language menu, like GO.Languages in Extjs3::getLanguageScript()
	 *
	 * @return array [[iso, name], ...]
	 */
	private function languages(): array
	{
		require(\go\core\Environment::get()->getInstallFolder()->getFile('language/languages.php'));

		/** @var array $languages */
		return array_map(fn($code, $name) => [$code, $name], array_keys($languages), $languages);
	}

	/**
	 * The logged-in user's theme as page classes, like MainLayout.js / User.js do in Extjs3:
	 * html.compact for "Compact", body light / dark / system (+ dark by the script for "system")
	 *
	 * @return array{compact: bool, scheme: string}
	 */
	/**
	 * System settings → Appearance like views/Layout.php: the logo and the colours of the
	 * light and dark scheme. The selectors outrank theme-go's token rules (body, body.dark),
	 * which load later; light colours stay out of dark mode as in the classic UI.
	 */
	private function brandingCss(string $root): string
	{
		$settings = go()->getSettings();
		$css = '';

		if ($settings->logoId) {
			// the blob id only busts the cache; rawurlencode() keeps quotes and parentheses out
			$css .= '.neo-theme-go .go-brand, .neo-theme-go .go-login-logo, .neo-theme-go .go-app-launcher-logo { background-image: url(' . $root . 'api/page.php/core/logo?v=' . rawurlencode($settings->logoId) . ') !important; }';
		}

		if ($settings->logoIdDark && go()->getAuthState() && go()->getAuthState()->isAuthenticated()) {
			$css .= '.neo-theme-go.dark .go-brand, .neo-theme-go.dark .go-app-launcher-logo { background-image: url(' . $root . 'api/download.php?blob=' . rawurlencode($settings->logoIdDark) . ') !important; }';
		}

		$light = Page::colorVars($settings, 'Color');
		$dark = Page::colorVars($settings, 'Dark');

		$light && ($css .= 'html body.neo-theme-go:not(.dark) {' . $light . '}');
		$dark && ($css .= 'html body.neo-theme-go.dark {' . $dark . '}');

		return $css;
	}

	/**
	 * The tab icon's tags: $config['favicon'] (as in the classic Layout.php) or the neo N mark
	 * (neo\HomeScreen::favicon()); a relative path is relative to the installation, not to the page's <base>
	 */
	private function favicon(string $root, string $scheme): string
	{
		$favicon = (string) (go()->getConfig()['favicon'] ?? '');
		if ($favicon === '') {
			return neo\HomeScreen::favicon($root, $scheme);
		}
		$url = preg_match('#^([a-z][a-z0-9+.-]*:|/)#i', $favicon) ? $favicon : $root . $favicon;
		return '<link rel="icon" href="' . htmlspecialchars($url) . '">' . "\n";
	}

	private function theme(): array
	{
		$user = go()->getAuthState() && go()->getAuthState()->isAuthenticated()
			? go()->getAuthState()->getUser(['theme', 'themeColorScheme'])
			: null;

		$scheme = $user && in_array($user->themeColorScheme, ['light', 'dark', 'system'], true) ? $user->themeColorScheme : 'light';

		return [
			'compact' => $user && $user->theme === 'Compact',
			'scheme' => $scheme
		];
	}

	public function render(): void
	{
		// a deploy without a GroupOffice version change runs no upgrade, so the page brings the neo tables up to date
		try {
			neo\Schema::migrate();
		} catch (\Throwable $e) {
			ErrorHandler::logException($e, 'neo schema migration');
		}

		$iso = go()->getLanguage()->getIsoCode();
		$build = $this->workerBuild($iso);
		$tree = self::treeOf($build);

		// the minified tree has the layout of the install folder (Build)
		$root = Extjs3::get()->getRelativeUrl();
		$code = $tree === null ? $root : $root . 'views/neo/build.php/' . $tree . '/';

		$config = [
			'appPath' => '../../apps/go/app.mjs',
			'basePath' => '../../',
			'workerBasePath' => '../../node_modules/neo.mjs/src/worker/',
			'environment' => 'development',
			'themes' => ['neo-theme-go'],
			'useFontAwesome' => false,
			// neo's defaults plus InputModality: a menu opened with the mouse shows no active item (GO.menu.List focusOnArrival())
			'mainThreadAddons' => ['DragDrop', 'InputModality', 'Navigator', 'Stylesheet'],
			// one App worker for all GO windows: a dialog can move to a popup window
			'useSharedWorkers' => true,
			// Neural Link (docs/neo-neural-link.md): agents drive the App worker over ws://127.0.0.1:8081
			// with the user's session, so its own switch and only on a debug installation
			'useAiClient' => !empty(go()->getConfig()['debug']) && (go()->getConfig()['neuralLink'] ?? false) === true,
			// custom keys, read by the GO shell
			'goBaseUrl' => $root,
			'goModules' => array_map(fn($s) => $code . ($tree === null ? $s : strtok($s, '?')), $this->moduleFiles('Index.mjs')),
			'goTitle' => GO::config()->title,
			// replaces "GroupOffice", "Group-Office" and {product_name} in texts (src/Translate.mjs t()), like the classic t();
			// not a default (GO\Base\Config, App.php): the texts already say GroupOffice
			'goProductName' => in_array(GO::config()->product_name, ['GroupOffice', 'Group-Office'], true) ? null : GO::config()->product_name,
			'goVersion' => go()->getVersion(),
			// the App worker loads the translations before any view, see src/Translate.mjs
			'goLanguage' => $iso,
			// final unless this is the login screen: the GO_LANGUAGE cookie
			// (?SET_LANGUAGE=) or the logged-in user's language
			'goLanguageFixed' => isset($_COOKIE['GO_LANGUAGE']) || (go()->getAuthState() && go()->getAuthState()->isAuthenticated()),
			'goLanguageUrl' => $root . 'views/neo/lang.php?lang=' . rawurlencode($iso) . '&v=' . $this->getLanguageFile()->getModifiedAt()->format('U'),
			// login screen (go.login.LoginPanel / UsernamePanel): language menu, forgot link, remember box
			'goLanguages' => $this->languages(),
			// My account, Look & feel (GO.lang.holidaySets in Extjs3::getLanguageScript())
			'goHolidaySets' => \go\core\model\Holiday::getHolidaySets(),
			'goLostPasswordUrl' => go()->getSettings()->lostPasswordURL ?: null,
			'goLogoutWhenInactive' => intval(go()->getSettings()->logoutWhenInactive),
			// login screen message (go.login.LoginPanel motd, GO.settings.config.login_message), HTML of an admin
			'goLoginMessage' => go()->getSettings()->loginMessageEnabled ? (go()->getSettings()->loginMessage ?: null) : null,
			// seconds between popup reminder checks (GO.Checker, src/alerts/Reminders.mjs)
			'goCheckerInterval' => intval(GO::config()->checker_interval),
			// login screen "Sign in with ..." buttons of modules (views/neo/login.php)
			'goLoginButtons' => $this->loginButtons(),
			// set in a popup window opened by GO.Window: id of the dialog to adopt
			'goPopup' => $this->popupId(),
			// what the Viewport continues with after login: OAuth authorize / consent, the composer of a mailto: link
			'goEntry' => Webclient::neoEntry($_GET) ?: null,
			// the Dev module (component demos) loads only for developers
			// the installation's setting, not the debugger (debug_usernames): the Dev module registers in the shared worker
			'goDebug' => !empty(go()->getConfig()['debug']),
			// avatar menu "Switch to the classic UI" (docs/neo-switch.md D2)
			'goWebclientSwitch' => Webclient::switchAllowed(),
			// avatar menu "Help" (URL or e-mail address, none when empty) and "About" (MainLayout.js)
			'goSupportLink' => GO::config()->support_link ?: null,
			'goHideAbout' => !empty(GO::config()->hideAbout),
			// shared worker name suffix, passed on to popups (src/Popup.mjs)
			'goBuild' => $build
		];

		$neo = $code . 'views/neo/';
		$theme = $this->theme();
		?><!DOCTYPE html>
<html lang="<?= htmlspecialchars($iso) ?>"<?= $theme['compact'] ? ' class="compact"' : '' ?>>
<head>
	<meta charset="UTF-8">
	<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
	<title><?= htmlspecialchars(GO::config()->title) ?></title>
	<base href="<?= $neo ?>apps/go/">
	<?= $this->favicon($root, $theme['scheme']) ?>
	<?= neo\HomeScreen::head($root, $theme['scheme']) ?>
<?php /* neo 14.1 puts its sheets in cascade layers, and an unlayered sheet beats every layer. Font Awesome and
	the modules' sheets join neo's `neo.rules`, like theme-go (buildScripts/layerGoTheme.mjs), so they compete
	with neo's rules by selector weight and order as before 14.1 */ ?>
	<style>
		@layer <?= implode(', ', self::CSS_LAYERS) ?>;
<?php foreach (array_merge($this->iconStylesheets($root), array_map(fn($css) => $root . $css, $this->moduleFiles('style.css'))) as $css): ?>
		@import url(<?= json_encode($css, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_HEX_TAG) ?>) layer(neo.rules);
<?php endforeach; ?>
	</style>
	<style><?= $this->brandingCss($root) ?></style>
	<style>
		/* shown until neo renders its viewport, which has the same spinner (theme-go shared/_loading.scss: .go-loading and every load mask) */
		.go-boot { align-items: center; color: #707070; display: flex; font: 14px system-ui, sans-serif; gap: 12px; inset: 0; justify-content: center; position: fixed; }
		.go-boot::before { animation: go-boot-spin .8s linear infinite; border: 3px solid #8a8a8a55; border-radius: 50%; border-top-color: #8a8a8a; content: ''; height: 22px; width: 22px; }
		/* the main Viewport and PopupView (popup windows) are both neo viewports */
		body:has(> .neo-viewport) > .go-boot { display: none; }
		@keyframes go-boot-spin { to { transform: rotate(360deg); } }
		@media (prefers-reduced-motion: reduce) { .go-boot::before { animation: none; } }
		/* the home screen app: the splash screen's colour (neo\HomeScreen) until the app shows, no white flash */
		@media (display-mode: standalone) {
			/* the first paint, before any sheet or the boot screen: no white screen between the splash image and the app */
			html { background: #<?= neo\HomeScreen::color() ?>; }
			html:has(body.dark) { background: #<?= neo\HomeScreen::DARK ?>; }
			.go-boot { background: #<?= neo\HomeScreen::color() ?>; color: #fff; }
			body.dark .go-boot { background: #<?= neo\HomeScreen::DARK ?>; }
			.go-boot::before { border-color: #fff5; border-top-color: #fff; }
		}
	</style>
</head>
<body class="<?= $theme['scheme'] ?>">
<div class="go-boot" role="status"><?= htmlspecialchars(go()->t("Loading...")) ?></div>
<script>
	// GO colour scheme "system" follows the OS (go/core/views/extjs3/User.js), src/main/addon/Preferences.mjs
	(() => {
		const query = matchMedia('(prefers-color-scheme: dark)'),
			sync = () => document.body.classList.contains('system') && document.body.classList.toggle('dark', query.matches);
		sync();
		query.addEventListener('change', sync);
	})();
</script>
<script type="module">
	globalThis.Neo = {config: <?= json_encode($config, JSON_UNESCAPED_SLASHES | JSON_HEX_TAG | JSON_HEX_AMP) ?>};
	// see buildId(): neo names its shared workers "neomjs-<type>-worker"
	if (globalThis.SharedWorker) {
		// the language too: views translate their labels once, when created
		const build = <?= json_encode($build, JSON_HEX_TAG) ?>;
		globalThis.SharedWorker = class extends globalThis.SharedWorker {
			constructor(url, options = {}) {
				super(url, {...options, name: (options.name || '') + '-' + build});
			}
		};
	}
	// neo's Main.mjs, after src/main/DomEvents.mjs (a form's id past its fields named "id")
	import("<?= $neo ?>src/main/boot.mjs");
	// neo sends "disconnect" on beforeunload only for apps the shared worker has
	// already started; a window that leaves while its app is booting would stay
	// registered (see apps/go/app.mjs): goWindowLeft retires this page's port in the
	// App worker even before its app registered.
	addEventListener('pagehide', () => {
		const manager = globalThis.Neo?.worker?.Manager;
		manager?.windowId && manager.sendMessage('app', {action: 'goWindowLeft', windowId: manager.windowId});
	});
	// the workers have forgotten this window: a page restored from the back/forward cache starts again
	addEventListener('pageshow', e => e.persisted && location.reload());
</script>
</body>
</html>
<?php
	}
}
