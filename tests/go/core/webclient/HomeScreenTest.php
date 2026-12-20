<?php
namespace go\core\webclient;

use go\core\webclient\neo\HomeScreen;
use PHPUnit\Framework\TestCase;

/**
 * The neo client as a home screen app: manifest, page head, icons and iOS startup images
 */
class HomeScreenTest extends TestCase
{
	private ?string $primary = null;
	private array $config = [];

	protected function setUp(): void
	{
		$this->primary = go()->getSettings()->primaryColor;
		$this->config = go()->getConfig();
	}

	protected function tearDown(): void
	{
		go()->getSettings()->primaryColor = $this->primary;
		go()->setConfig($this->config);
	}

	/**
	 * The neo page's <head>, with $config['favicon'] set to this value ('' for none)
	 */
	private function neoHead(string $favicon): string
	{
		go()->setConfig(['favicon' => $favicon] + $this->config);
		ob_start();
		try {
			Neo::get()->render();
		} finally {
			$page = ob_get_clean();
		}
		return substr($page, 0, strpos($page, '</head>'));
	}

	public function testManifestMeetsChromeInstallability(): void
	{
		$manifest = json_decode(json_encode(HomeScreen::manifest('/go/')), true, 512, JSON_THROW_ON_ERROR);

		foreach (['id', 'name', 'short_name', 'start_url', 'scope', 'display', 'background_color', 'theme_color', 'icons'] as $key) {
			$this->assertNotEmpty($manifest[$key] ?? null, $key);
		}
		$this->assertSame('standalone', $manifest['display']);
		// the installation's path: its own app, the neo client inside the scope
		$this->assertSame('/go/', $manifest['id']);
		$this->assertSame('/go/', $manifest['scope']);
		$this->assertSame('/go/?webclient=neo', $manifest['start_url']);

		$icons = [];
		foreach ($manifest['icons'] as $icon) {
			$this->assertSame('image/png', $icon['type']);
			$this->assertStringStartsWith('icon.php?', $icon['src']);
			$icons[] = $icon['sizes'] . ' ' . $icon['purpose'];
		}
		$this->assertEqualsCanonicalizing(['192x192 any', '512x512 any', '512x512 maskable'], $icons);
	}

	public function testHeadHasManifestIosTagsAndStartupImages(): void
	{
		$head = HomeScreen::head('/', 'light');

		$this->assertStringContainsString('<link rel="manifest" href="/views/neo/manifest.php">', $head);
		$this->assertStringContainsString('<link rel="apple-touch-icon" sizes="180x180" href="/views/neo/icon.php?k=icon&amp;s=180x180&amp;c=', $head);
		$this->assertStringContainsString('<meta name="apple-mobile-web-app-capable" content="yes">', $head);
		$this->assertStringContainsString('<meta name="mobile-web-app-capable" content="yes">', $head);
		$this->assertStringContainsString('<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">', $head);
		$this->assertStringContainsString('<meta name="apple-mobile-web-app-title" content="', $head);
		// portrait and landscape of every screen, all of them sizes icon.php draws
		preg_match_all('/rel="apple-touch-startup-image" media="[^"]+" href="[^"]+k=splash&amp;s=(\d+)x(\d+)/', $head, $m, PREG_SET_ORDER);
		$this->assertCount(count(HomeScreen::SCREENS) * 2, $m);
		foreach ($m as [, $w, $h]) {
			$this->assertTrue(HomeScreen::validImage('splash', (int) $w, (int) $h), "$w x $h");
		}
		// independent examples: iPhone 14 (390 x 844 @3) and iPad Pro 12.9" (1024 x 1366 @2)
		$this->assertStringContainsString('media="(device-width: 390px) and (device-height: 844px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait)" href="/views/neo/icon.php?k=splash&amp;s=1170x2532&amp;', $head);
		$this->assertStringContainsString('media="(device-width: 390px) and (device-height: 844px) and (-webkit-device-pixel-ratio: 3) and (orientation: landscape)" href="/views/neo/icon.php?k=splash&amp;s=2532x1170&amp;', $head);
		$this->assertStringContainsString('media="(device-width: 1024px) and (device-height: 1366px) and (-webkit-device-pixel-ratio: 2) and (orientation: landscape)" href="/views/neo/icon.php?k=splash&amp;s=2732x2048&amp;', $head);
	}

	public function testCurrentIphonesHaveAStartupImage(): void
	{
		$head = HomeScreen::head('/', 'light');
		// iPhone 15/16 (393x852), 15/16 Plus and Pro Max (430x932), 16 Pro and 17 (402x874), 16/17 Pro Max (440x956),
		// 17 Air (420x912), 6.1" with Display Zoom (320x693): CSS px @3, the image in device pixels
		foreach ([[393, 852], [430, 932], [402, 874], [440, 956], [420, 912], [320, 693]] as [$w, $h]) {
			foreach (['portrait' => [$w, $h], 'landscape' => [$h, $w]] as $orientation => [$pw, $ph]) {
				$this->assertStringContainsString('<link rel="apple-touch-startup-image" media="(device-width: ' . $w . 'px) and (device-height: ' . $h . 'px) and (-webkit-device-pixel-ratio: 3) and (orientation: ' . $orientation . ')" href="/views/neo/icon.php?k=splash&amp;s=' . ($pw * 3) . 'x' . ($ph * 3) . '&amp;', $head);
			}
		}
	}

	public function testNeoPageHeadCarriesTheTags(): void
	{
		$head = $this->neoHead('');

		$this->assertStringContainsString('<link rel="manifest" href="', $head);
		$this->assertStringContainsString('<link rel="apple-touch-icon"', $head);
		// the tab icon: the N mark, not the classic favicon.ico, unless the admin set $config['favicon']
		$this->assertStringContainsString('<link rel="icon" type="image/svg+xml" sizes="any" href="', $head);
		$this->assertSame(count(HomeScreen::FAVICON_SIZES) + 1, substr_count($head, '<link rel="icon"'));
		$this->assertStringNotContainsString('favicon.ico', $head);
		$this->assertStringContainsString('<meta name="apple-mobile-web-app-capable" content="yes">', $head);
		$this->assertSame(count(HomeScreen::SCREENS) * 2, substr_count($head, 'rel="apple-touch-startup-image"'));
		// the boot screen of the installed app has the splash colour
		$this->assertStringContainsString('@media (display-mode: standalone)', $head);
		$this->assertStringContainsString('.go-boot { background: #' . HomeScreen::color() . ';', $head);
		// and the page itself from the first paint: no white screen between the startup image and the boot screen
		$this->assertStringContainsString('html { background: #' . HomeScreen::color() . '; }', $head);
	}

	public function testAdminFaviconReplacesTheNeoIcons(): void
	{
		$head = $this->neoHead('img/a&b.ico');

		$this->assertSame(1, substr_count($head, '<link rel="icon"'));
		$this->assertMatchesRegularExpression('#<link rel="icon" href="[^"]*/img/a&amp;b\.ico">#', $head);
		$this->assertStringNotContainsString('k=favicon', $head);
		$this->assertStringContainsString('<link rel="icon" href="https://cdn.example.com/x.png">', $this->neoHead('https://cdn.example.com/x.png'));
	}

	public function testHeadFollowsColourScheme(): void
	{
		go()->getSettings()->primaryColor = 'AA0011';

		$this->assertStringContainsString('<meta name="theme-color" content="#aa0011">', HomeScreen::head('/', 'light'));
		$dark = HomeScreen::head('/', 'dark');
		$this->assertStringContainsString('<meta name="theme-color" content="#' . HomeScreen::DARK . '">', $dark);
		$this->assertStringContainsString('&amp;c=' . HomeScreen::DARK . '&amp;', $dark);
		$system = HomeScreen::head('/', 'system');
		$this->assertStringContainsString('content="#aa0011" media="(prefers-color-scheme: light)"', $system);
		$this->assertStringContainsString('content="#' . HomeScreen::DARK . '" media="(prefers-color-scheme: dark)"', $system);
	}

	public function testBrandingColourIsUsedOnlyWhenValid(): void
	{
		go()->getSettings()->primaryColor = '0a0b0c';
		$this->assertSame('0a0b0c', HomeScreen::color());
		$this->assertSame('#0a0b0c', HomeScreen::manifest('/')['background_color']);
		$this->assertTrue(HomeScreen::validColor('0a0b0c'));
		$this->assertTrue(HomeScreen::validColor(HomeScreen::DARK));
		$this->assertFalse(HomeScreen::validColor('123456'));

		go()->getSettings()->primaryColor = 'red;}body{';
		$this->assertSame(HomeScreen::LIGHT, HomeScreen::color());
		$this->assertSame(HomeScreen::DARK, HomeScreen::color(true));
	}

	public function testOnlyKnownImageSizes(): void
	{
		$this->assertTrue(HomeScreen::validImage('icon', 180, 180));
		$this->assertTrue(HomeScreen::validImage('maskable', 512, 512));
		$this->assertTrue(HomeScreen::validImage('splash', 1290, 2796));
		$this->assertTrue(HomeScreen::validImage('splash', 2796, 1290));
		$this->assertFalse(HomeScreen::validImage('icon', 9999, 9999));
		$this->assertFalse(HomeScreen::validImage('icon', 180, 192));
		$this->assertFalse(HomeScreen::validImage('splash', 9000, 9000));
		$this->assertFalse(HomeScreen::validImage('other', 180, 180));
	}

	public function testFaviconLinksPngSizesThenSvg(): void
	{
		go()->getSettings()->primaryColor = 'aa0011';
		$tags = HomeScreen::favicon('/go/', 'light');

		preg_match_all('/<link rel="icon" type="image\/png" sizes="(\d+)x\1" href="\/go\/views\/neo\/icon\.php\?k=favicon&amp;s=(\d+)x(\d+)&amp;c=aa0011&amp;v=[^"]+">/', $tags, $m, PREG_SET_ORDER);
		$this->assertSame(['16', '32', '48'], array_column($m, 1));
		foreach ($m as [, $size, $w, $h]) {
			$this->assertSame([$size, $size], [$w, $h]);
			$this->assertTrue(HomeScreen::validImage('favicon', (int) $w, (int) $h));
		}
		// the SVG last: browsers that read it take it over the PNGs
		$this->assertMatchesRegularExpression('/<link rel="icon" type="image\/svg\+xml" sizes="any" href="\/go\/views\/neo\/icon\.php\?k=svg&amp;c=aa0011&amp;v=[^"]+">\n$/', $tags);
		$this->assertStringContainsString('c=' . HomeScreen::DARK . '&amp;', HomeScreen::favicon('/', 'dark'));
		$this->assertFalse(HomeScreen::validImage('favicon', 64, 64));
		$this->assertFalse(HomeScreen::validImage('favicon', 16, 32));
	}

	public function testFaviconSvgIsTheMarkOnTheColour(): void
	{
		$svg = HomeScreen::faviconSvg('1652a1');
		$doc = new \DOMDocument();

		$this->assertTrue($doc->loadXML($svg));
		$this->assertSame('svg', $doc->documentElement->nodeName);
		$this->assertStringContainsString('<rect width="43" height="43" rx="9.73" fill="#1652a1"/>', $svg);
		$this->assertStringContainsString('@media (prefers-color-scheme: dark) { rect { fill: #' . HomeScreen::DARK . ' } }', $svg);
		$this->assertSame(2, $doc->getElementsByTagName('path')->length);
	}

	public function testFaviconPngHasRoundedCornersAndTheMark(): void
	{
		foreach (HomeScreen::FAVICON_SIZES as $size) {
			$img = imagecreatefromstring(HomeScreen::image('favicon', $size, $size, '1652a1'));
			$this->assertSame([$size, $size], [imagesx($img), imagesy($img)]);
			// the corner outside the rounding is transparent, the edge's middle is the colour
			$this->assertSame(127, (imagecolorat($img, 0, 0) >> 24) & 0x7f, "$size corner");
			$this->assertSame(0x1652a1, imagecolorat($img, 0, intdiv($size, 2)) & 0xffffff, "$size edge");
		}
		// the white N: a good part of the square
		$img = imagecreatefromstring(HomeScreen::image('favicon', 48, 48, '1652a1'));
		$white = 0;
		for ($x = 0; $x < 48; $x++) {
			for ($y = 0; $y < 48; $y++) {
				$white += (imagecolorat($img, $x, $y) & 0xffffff) === 0xffffff ? 1 : 0;
			}
		}
		$this->assertGreaterThan(48 * 48 * .15, $white);
	}

	public function testImageIsPngOfTheSizeOnTheColour(): void
	{
		$png = HomeScreen::image('splash', 1170, 2532, '1652a1');
		$img = imagecreatefromstring($png);

		$this->assertStringStartsWith("\x89PNG", $png);
		$this->assertSame([1170, 2532], [imagesx($img), imagesy($img)]);
		// corner: background; centre: the white mark
		$this->assertSame(0x1652a1, imagecolorat($img, 0, 0) & 0xffffff);
		$this->assertSame(0xffffff, imagecolorat($img, 585, 1266 - (int) (1170 * .25 / 2) + 3) & 0xffffff);
	}
}
