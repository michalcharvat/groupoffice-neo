<?php
namespace go\modules\community\marketplaceserver;

use PHPUnit\Framework\TestCase;

/**
 * The pages a customer opens in the browser (e-mail verification, checkout
 * return) are translatable: every text comes from the language file.
 */
class VerifyPageTest extends TestCase
{
	private array $server;

	public static function setUpBeforeClass(): void
	{
		if (!Module::get()->isInstalled()) {
			self::assertTrue((bool) Module::get()->install(), 'Could not install marketplaceserver');
		}
	}

	protected function setUp(): void
	{
		$this->server = $_SERVER;
	}

	protected function tearDown(): void
	{
		$_SERVER = $this->server;
		unset($_GET['token'], $_POST['token'], $_GET['status']);
	}

	private function render(string $method, string $httpMethod = 'GET'): string
	{
		$_SERVER['REQUEST_METHOD'] = $httpMethod;
		ob_start();
		@Module::get()->$method(); // @: headers were already sent by PHPUnit
		return ob_get_clean();
	}

	/**
	 * The visible texts of a page, without the markup and the form values.
	 */
	private function texts(string $html): array
	{
		$html = preg_replace('#<(title|h1|p|button)[^>]*>#', "\n", $html);
		$texts = array_map(fn($t) => trim(preg_replace('/\s*✓$/u', '', html_entity_decode($t))), explode("\n", strip_tags($html)));
		return array_values(array_filter($texts, fn($t) => $t !== ''));
	}

	public static function pages(): array
	{
		return [
			'verify form' => ['pageVerify', 'GET', []],
			'invalid link' => ['pageVerify', 'POST', ['token' => 'bogus']],
			'checkout success' => ['pageCheckoutReturn', 'GET', ['status' => 'success']],
			'checkout canceled' => ['pageCheckoutReturn', 'GET', ['status' => 'cancel']],
		];
	}

	#[\PHPUnit\Framework\Attributes\DataProvider('pages')]
	public function testEveryTextIsInTheLanguageFile(string $method, string $httpMethod, array $params): void
	{
		$_GET = array_merge($_GET, $params);
		$_POST = array_merge($_POST, $params);
		// translated, because go()->t() puts the product name in for "GroupOffice"
		$en = array_map(fn($key) => go()->t($key, 'community', 'marketplaceserver'),
			array_keys(require Module::getPath() . '/language/en.php'));

		$texts = $this->texts($this->render($method, $httpMethod));

		$this->assertNotEmpty($texts);
		foreach ($texts as $text) {
			$this->assertContains($text, $en, 'Not translatable: ' . $text);
		}
	}
}
