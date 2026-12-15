<?php
namespace go\modules\community\marketplaceserver;

use go\modules\community\marketplaceserver\model\Settings;
use PHPUnit\Framework\TestCase;

/**
 * The Stripe webhook URL the settings show is built on the server from the
 * configured URL of the installation, subdirectory included.
 */
class SettingsTest extends TestCase
{
	public static function setUpBeforeClass(): void
	{
		if (!Module::get()->isInstalled()) {
			self::assertTrue((bool) Module::get()->install(), 'Could not install marketplaceserver');
		}
	}

	public function testWebhookUrlKeepsTheSubdirectory(): void
	{
		$url = go()->getSettings()->URL;
		try {
			go()->getSettings()->URL = 'https://shop.example.com/go/';
			$this->assertSame('https://shop.example.com/go/api/page.php/community/marketplaceserver/paymentWebhook/stripe', Settings::get()->getWebhookUrl());
			$this->assertSame(Settings::get()->getWebhookUrl(), Settings::get()->toArray()['webhookUrl'] ?? null, 'not sent to the client');
		} finally {
			go()->getSettings()->URL = $url;
		}
	}
}
