<?php

namespace go\core\webclient\neo;

/**
 * The neo client as an app on a phone's or tablet's home screen: the web app manifest
 * (views/neo/manifest.php), the page head's meta tags and the icons and iOS startup (splash)
 * images (views/neo/icon.php)
 *
 * Every image is drawn on request from one white mark (views/neo/resources/images/app-icon.png,
 * rendered from app-icon.svg) on the colour of the neo top bar: System settings → Appearance
 * primary colour or theme-go's #1652a1, and #111318 in dark mode (theme-go _theme.scss
 * --c-header-bg). Android builds its splash screen from the manifest (icon, background_color,
 * name), iOS needs an apple-touch-startup-image per screen size.
 */
class HomeScreen {

	/** theme-go --fg-main, the light top bar */
	public const LIGHT = '1652a1';

	/** theme-go dark --c-header-bg */
	public const DARK = '111318';

	/** raise when app-icon.png or the drawing changes: the image URLs are cached for good */
	private const REVISION = 1;

	/** square icons: apple-touch-icon (180) and the manifest's (192, 512) */
	public const ICON_SIZES = [180, 192, 512];

	/**
	 * iOS screens in CSS pixels and device pixel ratio [width, height, ratio], portrait; each gets a
	 * portrait and a landscape startup image. iOS shows a white screen for a size it has no image for.
	 */
	public const SCREENS = [
		// iPhone
		[320, 568, 2], [375, 667, 2], [414, 736, 3], [375, 812, 3], [414, 896, 2], [414, 896, 3],
		[390, 844, 3], [428, 926, 3], [393, 852, 3], [430, 932, 3], [402, 874, 3], [440, 956, 3], [420, 912, 3],
		// Display Zoom (Settings → Display & Brightness): 6.1" @3 models, iPhone XR/11; the minis where they report their own size
		[320, 693, 3], [375, 812, 2], [360, 780, 3],
		// iPad
		[768, 1024, 2], [744, 1133, 2], [810, 1080, 2], [820, 1180, 2], [834, 1112, 2], [834, 1194, 2],
		[834, 1210, 2], [1024, 1366, 2], [1032, 1376, 2]
	];

	/**
	 * The top bar colour, 6 hex digits without '#'
	 *
	 * @param bool $dark dark colour scheme
	 */
	public static function color(bool $dark = false): string
	{
		if ($dark) {
			return self::DARK;
		}
		$primary = (string) go()->getSettings()->primaryColor;
		// like Page::colorVars(): a setting never adds anything but a colour
		return preg_match('/^[0-9a-f]{6}$/i', $primary) ? strtolower($primary) : self::LIGHT;
	}

	/**
	 * The name on the home screen and the splash screen: System settings → General title
	 */
	public static function title(): string
	{
		return go()->getSettings()->title ?: 'GroupOffice';
	}

	/**
	 * URL of an image
	 *
	 * @param string $base URL of views/neo/, ending in '/', or '' relative to it
	 * @param string $kind 'icon', 'maskable' (Android masks it to its own shape) or 'splash'
	 * @param string $color 6 hex digits
	 */
	public static function imageUrl(string $base, string $kind, int $width, int $height, string $color): string
	{
		return $base . 'icon.php?k=' . $kind . '&s=' . $width . 'x' . $height . '&c=' . $color . '&v=' . rawurlencode(go()->getVersion() . '-' . self::REVISION);
	}

	/**
	 * The web app manifest; icon URLs are relative to views/neo/manifest.php
	 *
	 * @param string $root path of the installation, ending in '/': also the app's id, which browsers resolve
	 *   against the origin, so two installations on one host are two apps
	 */
	public static function manifest(string $root): array
	{
		$color = '#' . self::color();
		$icon = fn(int $size, string $kind) => [
			'src' => self::imageUrl('', $kind, $size, $size, self::color()),
			'sizes' => $size . 'x' . $size,
			'type' => 'image/png',
			'purpose' => $kind === 'maskable' ? 'maskable' : 'any'
		];

		return [
			'id' => $root,
			'name' => self::title(),
			'short_name' => self::title(),
			// the neo client also where the classic client is the default (Webclient::current())
			'start_url' => $root . '?webclient=neo',
			'scope' => $root,
			'display' => 'standalone',
			'orientation' => 'any',
			'background_color' => $color,
			'theme_color' => $color,
			'icons' => [$icon(192, 'icon'), $icon(512, 'icon'), $icon(512, 'maskable')]
		];
	}

	/**
	 * The page head's tags: manifest, theme colour, the iOS home screen tags and startup images
	 *
	 * @param string $root URL of the installation, ending in '/'
	 * @param string $scheme the user's colour scheme: light, dark or system
	 */
	public static function head(string $root, string $scheme): string
	{
		$h = fn(string $s) => htmlspecialchars($s, ENT_QUOTES);
		$light = self::color();
		$color = $scheme === 'dark' ? self::DARK : $light;
		$title = $h(self::title());

		// one URL for good: Chrome updates an installed app from the manifest URL it was installed with
		$html = '<link rel="manifest" href="' . $h($root . 'views/neo/manifest.php') . '">' . "\n";
		if ($scheme === 'system') {
			$html .= '<meta name="theme-color" content="#' . $light . '" media="(prefers-color-scheme: light)">' . "\n"
				. '<meta name="theme-color" content="#' . self::DARK . '" media="(prefers-color-scheme: dark)">' . "\n";
		} else {
			$html .= '<meta name="theme-color" content="#' . $color . '">' . "\n";
		}
		$html .= '<meta name="mobile-web-app-capable" content="yes">' . "\n"
			. '<meta name="apple-mobile-web-app-capable" content="yes">' . "\n"
			. '<meta name="apple-mobile-web-app-title" content="' . $title . '">' . "\n"
			// the page runs under the status bar; the viewport's top inset takes the top bar colour (Viewport.scss)
			. '<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">' . "\n"
			. '<link rel="apple-touch-icon" sizes="180x180" href="' . $h(self::imageUrl($root . 'views/neo/', 'icon', 180, 180, $color)) . '">' . "\n";

		// shortcut: one set in the user's scheme ("system" gets light), iOS keeps the images it found when the app was added
		foreach (self::SCREENS as [$w, $h2, $ratio]) {
			foreach (['portrait' => [$w, $h2], 'landscape' => [$h2, $w]] as $orientation => [$pw, $ph]) {
				$html .= '<link rel="apple-touch-startup-image" media="(device-width: ' . $w . 'px) and (device-height: ' . $h2 . 'px) and (-webkit-device-pixel-ratio: ' . $ratio . ') and (orientation: ' . $orientation . ')" href="'
					. $h(self::imageUrl($root . 'views/neo/', 'splash', $pw * $ratio, $ph * $ratio, $color)) . '">' . "\n";
			}
		}

		return $html;
	}

	/**
	 * Whether an image of this kind and size exists; icon.php draws no other (any size would be a way to load the server)
	 */
	public static function validImage(string $kind, int $width, int $height): bool
	{
		if ($kind === 'icon' || $kind === 'maskable') {
			return $width === $height && in_array($width, self::ICON_SIZES, true);
		}
		if ($kind !== 'splash') {
			return false;
		}
		foreach (self::SCREENS as [$w, $h, $ratio]) {
			if ([$width, $height] === [$w * $ratio, $h * $ratio] || [$width, $height] === [$h * $ratio, $w * $ratio]) {
				return true;
			}
		}
		return false;
	}

	/**
	 * Whether icon.php draws this colour: the top bar's, light or dark, nothing else
	 */
	public static function validColor(string $color): bool
	{
		return $color === self::color() || $color === self::DARK;
	}

	/**
	 * The image as PNG, drawn once and then kept in the temporary folder
	 *
	 * @param string $kind see imageUrl()
	 * @param string $color 6 hex digits
	 */
	public static function cachedImage(string $kind, int $width, int $height, string $color): string
	{
		$file = go()->getTmpFolder()->getFile('neo-home-screen/' . go()->getVersion() . '-' . self::REVISION . "-$kind-{$width}x$height-$color.png");
		if (!$file->exists()) {
			// shortcut: no lock, two first requests both draw it; the image is the same
			$file->putContents(self::image($kind, $width, $height, $color));
		}
		return $file->getContents();
	}

	/**
	 * Draws an image: the white mark centred on the colour
	 *
	 * @param string $kind see imageUrl()
	 * @param string $color 6 hex digits
	 * @return string PNG
	 */
	public static function image(string $kind, int $width, int $height, string $color): string
	{
		$img = imagecreatetruecolor($width, $height);
		[$r, $g, $b] = array_map('hexdec', str_split($color, 2));
		imagefill($img, 0, 0, imagecolorallocate($img, $r, $g, $b));

		$mark = imagecreatefrompng(go()->getEnvironment()->getInstallPath() . '/views/neo/resources/images/app-icon.png');
		imagealphablending($img, true);
		// maskable: inside the safe zone, the circle of 80% Android may cut the rest off by
		$size = (int) round(min($width, $height) * ['icon' => .6, 'maskable' => .5, 'splash' => .25][$kind]);
		imagecopyresampled($img, $mark, intdiv($width - $size, 2), intdiv($height - $size, 2), 0, 0, $size, $size, imagesx($mark), imagesy($mark));

		ob_start();
		imagepng($img, null, 9);
		return ob_get_clean();
	}
}
