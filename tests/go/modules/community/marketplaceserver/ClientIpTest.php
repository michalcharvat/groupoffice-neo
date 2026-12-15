<?php
namespace go\modules\community\marketplaceserver;

use go\core\exception\InvalidPropertyValue;
use go\modules\community\marketplaceserver\model\Settings;
use PHPUnit\Framework\TestCase;

/**
 * The public endpoints rate-limit on the client IP. X-Forwarded-For counts only from a
 * trusted proxy: the module's trustedProxies setting and $config['trustedProxies'] together.
 */
class ClientIpTest extends TestCase
{
	private array $server;
	private array $config;
	private string $trustedProxies;

	public static function setUpBeforeClass(): void
	{
		if (!Module::get()->isInstalled()) {
			self::assertTrue((bool) Module::get()->install(), 'Could not install marketplaceserver');
		}
	}

	protected function setUp(): void
	{
		$this->server = $_SERVER;
		$this->config = go()->getConfig();
		$this->trustedProxies = Settings::get()->getTrustedProxies();
	}

	protected function tearDown(): void
	{
		$_SERVER = $this->server;
		go()->setConfig($this->config);
		Settings::get()->setValues(['trustedProxies' => $this->trustedProxies]);
	}

	private function clientIp(array $moduleProxies, array $configProxies, string $remoteAddr, string $forwardedFor): string
	{
		Settings::get()->setValues(['trustedProxies' => implode(', ', $moduleProxies)]);
		go()->setConfig(array_merge($this->config, ['trustedProxies' => $configProxies]));
		$_SERVER['REMOTE_ADDR'] = $remoteAddr;
		$_SERVER['HTTP_X_FORWARDED_FOR'] = $forwardedFor;

		$method = new \ReflectionMethod(Module::class, 'clientIp');
		return $method->invoke(Module::get());
	}

	public function testForwardedForIgnoredWithoutTrustedProxy(): void
	{
		$this->assertSame('203.0.113.9', $this->clientIp([], [], '203.0.113.9', '198.51.100.7'));
	}

	public function testForwardedForIgnoredFromUntrustedPeer(): void
	{
		$this->assertSame('203.0.113.9', $this->clientIp(['10.0.0.1'], ['10.0.0.0/8'], '203.0.113.9', '198.51.100.7'));
	}

	public function testModuleSettingRangeTrusted(): void
	{
		$this->assertSame('198.51.100.7', $this->clientIp(['10.0.0.0/8'], [], '10.1.2.3', '198.51.100.7'));
	}

	public function testConfigEntryTrusted(): void
	{
		$this->assertSame('198.51.100.7', $this->clientIp([], ['10.1.2.3'], '10.1.2.3', '198.51.100.7'));
	}

	public function testWalksPastProxiesFromBothLists(): void
	{
		// client, a module-trusted proxy, then the config-trusted proxy that talks to us
		$this->assertSame('198.51.100.7',
			$this->clientIp(['192.168.0.0/16'], ['10.0.0.1'], '10.0.0.1', '1.2.3.4, 198.51.100.7, 192.168.5.5'));
	}

	public function testWalkStopsAtNonIpHop(): void
	{
		$this->assertSame('192.168.5.5',
			$this->clientIp(['192.168.0.0/16', '10.0.0.1'], [], '10.0.0.1', '198.51.100.7, garbage, 192.168.5.5'));
	}

	public function testInvalidEntryRefused(): void
	{
		$settings = Settings::get();
		$settings->setValues(['trustedProxies' => "10.0.0.1,\n2001:db8::/32, 192.168.0.0/16"]);
		$this->assertSame(['10.0.0.1', '2001:db8::/32', '192.168.0.0/16'], $settings->trustedProxyList());

		foreach (['proxy.example.com', '10.0.0.0/33', '10.0.0.0/x', '10.0.0.0/8/1', '2001:db8::/129', '::ffff:192.0.2.0/120'] as $invalid) {
			try {
				$settings->setValues(['trustedProxies' => '10.0.0.1, ' . $invalid]);
				$this->fail($invalid . ' accepted');
			} catch (InvalidPropertyValue $e) {
				$this->assertSame('settings.trustedProxies', $e->property);
			}
		}
		$this->assertSame(['10.0.0.1', '2001:db8::/32', '192.168.0.0/16'], $settings->trustedProxyList());
	}
}
