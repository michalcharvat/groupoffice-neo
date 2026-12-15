<?php
namespace go\modules\community\marketplaceserver;

use PHPUnit\Framework\TestCase;

/**
 * The public endpoints rate-limit on the client IP that the core resolves
 * ($config['trustedProxies'], ranges included), not on a list of their own.
 */
class ClientIpTest extends TestCase
{
	private array $server;
	private array $config;

	protected function setUp(): void
	{
		$this->server = $_SERVER;
		$this->config = go()->getConfig();
	}

	protected function tearDown(): void
	{
		$_SERVER = $this->server;
		go()->setConfig($this->config);
	}

	private function clientIp(): string
	{
		$method = new \ReflectionMethod(Module::class, 'clientIp');
		return $method->invoke(Module::get());
	}

	public function testUsesCoreTrustedProxyRanges(): void
	{
		go()->setConfig(array_merge($this->config, ['trustedProxies' => ['10.0.0.0/8']]));
		$_SERVER['REMOTE_ADDR'] = '10.1.2.3';
		$_SERVER['HTTP_X_FORWARDED_FOR'] = '198.51.100.7';

		$this->assertSame('198.51.100.7', $this->clientIp());
	}

	public function testForwardedForIgnoredWithoutTrustedProxy(): void
	{
		go()->setConfig(array_merge($this->config, ['trustedProxies' => []]));
		$_SERVER['REMOTE_ADDR'] = '203.0.113.9';
		$_SERVER['HTTP_X_FORWARDED_FOR'] = '198.51.100.7';

		$this->assertSame('203.0.113.9', $this->clientIp());
	}
}
