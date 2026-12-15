<?php

namespace go\modules\community\marketplaceserver\lib;

use go\core\util\IpAddress;

/**
 * Resolves the client IP the public endpoints rate-limit on.
 *
 * Same walk as {@see \go\core\http\Request::getRemoteIpAddress()}, which only knows
 * $config['trustedProxies']; this one takes the trusted list as an argument so the
 * module's admin-editable setting can be added to it.
 */
class ClientIp
{
	/**
	 * REMOTE_ADDR, or, when it is a trusted proxy, the rightmost X-Forwarded-For hop
	 * that is not a trusted proxy (the walk stops at a hop that is not an IP).
	 * With no trusted proxies X-Forwarded-For is never used: the caller controls it.
	 *
	 * @param string $remoteAddr the transport peer ($_SERVER['REMOTE_ADDR'])
	 * @param string|null $forwardedFor the X-Forwarded-For header, if any
	 * @param string[] $trustedProxies IPs or CIDR ranges ({@see IpAddress::matches()})
	 * @return string the client IP, '0.0.0.0' without a REMOTE_ADDR
	 */
	public static function resolve(string $remoteAddr, ?string $forwardedFor, array $trustedProxies): string
	{
		$remoteAddr = trim($remoteAddr);
		if ($remoteAddr === '') {
			return '0.0.0.0';
		}
		if (empty($forwardedFor) || empty($trustedProxies) || !IpAddress::inRanges($remoteAddr, $trustedProxies)) {
			return $remoteAddr;
		}

		// Every proxy appends the address it received the request from. Walk back from the proxy that talks to us.
		$client = $remoteAddr;
		foreach (array_reverse(explode(',', $forwardedFor)) as $hop) {
			$hop = trim($hop);
			if (!filter_var($hop, FILTER_VALIDATE_IP)) {
				break;
			}
			$client = $hop;
			if (!IpAddress::inRanges($hop, $trustedProxies)) {
				break;
			}
		}

		return $client;
	}
}
