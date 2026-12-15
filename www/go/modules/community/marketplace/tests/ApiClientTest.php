<?php

namespace go\modules\community\marketplace\tests;

use go\modules\community\marketplace\lib\ApiClient;
use PHPUnit\Framework\TestCase;

/**
 * Plain http is allowed for local hosts only: the API token travels with
 * every request.
 */
final class ApiClientTest extends TestCase
{
    public function testLocalHosts(): void
    {
        foreach (['http://localhost/', 'http://127.0.0.1:8080/', 'http://192.168.1.5/', 'http://[::1]/', 'http://[fd00::5]:8080/', 'http://groupoffice/', 'http://go.test/'] as $url) {
            $this->assertTrue(ApiClient::isLocalHost($url), $url);
        }
    }

    public function testPublicHosts(): void
    {
        foreach (['http://example.com/', 'http://8.8.8.8/', 'http://[2606:4700:4700::1111]/', 'http://[2606:4700:4700::1111]:8080/'] as $url) {
            $this->assertFalse(ApiClient::isLocalHost($url), $url);
        }
    }
}
