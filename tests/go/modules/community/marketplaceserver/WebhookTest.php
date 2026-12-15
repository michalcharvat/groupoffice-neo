<?php
namespace go\modules\community\marketplaceserver;

use go\core\auth\TemporaryState;
use go\core\model\User;
use go\modules\community\marketplaceserver\lib\payment\WebhookHandler;
use go\modules\community\marketplaceserver\model;
use PHPUnit\Framework\TestCase;

/**
 * Stripe webhook deliveries: a delivery that is not applied must not be
 * acknowledged with a 2xx, or Stripe never retries it.
 */
class WebhookTest extends TestCase
{
	private const SECRET = 'whsec_phpunit';

	private static User $user;
	private static model\Customer $customer;
	private static int $productId;
	/** @var string|false the stored (encrypted) secret, false when none */
	private static string|false $origSecret = false;
	/** @var string[] event ids delivered by this test */
	private array $eventIds = [];

	public static function setUpBeforeClass(): void
	{
		$authState = go()->getAuthState();
		go()->setAuthState(new TemporaryState(User::ID_SUPER_ADMIN));

		try {
			$mod = Module::get();
			if (!$mod->isInstalled()) {
				self::assertTrue((bool) $mod->install(), 'Could not install marketplaceserver');
			}
			$settings = model\Settings::get();
			self::$origSecret = self::storedSecret();
			$settings->setStripeWebhookSecret(self::SECRET);
			self::assertTrue($settings->save());

			$name = uniqid('mpsbuyer');
			self::$user = new User();
			self::$user->setValues([
				'username' => $name,
				'displayName' => $name,
				'email' => $name . '@example.com',
				'password' => 'Pa55word!!xyz'
			]);
			self::assertTrue(self::$user->save(), self::$user->getValidationErrorsAsString());
			self::$customer = model\Customer::findOrCreateForUser(self::$user->id);

			go()->getDbConnection()->insert('marketplaceserver_product', [
				'type' => 'collection',
				'title' => 'Webhook test product',
			])->execute();
			self::$productId = (int) go()->getDbConnection()->getPDO()->lastInsertId();
		} catch (\Throwable $e) {
			self::tearDownAfterClass();
			throw $e;
		} finally {
			go()->setAuthState($authState);
		}
	}

	public static function tearDownAfterClass(): void
	{
		$db = go()->getDbConnection();
		// Restore the stored row as it was, an absent secret included (the setter keeps a value on empty input).
		$where = ['moduleId' => Module::get()->getModel()->id, 'name' => 'stripeWebhookSecret'];
		$db->delete('core_setting', $where)->execute();
		if (self::$origSecret !== false) {
			$db->insert('core_setting', $where + ['value' => self::$origSecret])->execute();
		}
		if (isset(self::$customer->id)) {
			$db->delete('marketplaceserver_entitlement', ['customerId' => self::$customer->id])->execute();
			$db->delete('marketplaceserver_customer', ['id' => self::$customer->id])->execute();
		}
		if (isset(self::$productId)) {
			$db->delete('marketplaceserver_product', ['id' => self::$productId])->execute();
		}
		if (isset(self::$user->id)) {
			$authState = go()->getAuthState();
			go()->setAuthState(new TemporaryState(User::ID_SUPER_ADMIN));
			User::delete(['id' => self::$user->id]);
			go()->setAuthState($authState);
		}
	}

	private static function storedSecret(): string|false
	{
		return go()->getDbConnection()->selectSingleValue('value')->from('core_setting')
			->where(['moduleId' => Module::get()->getModel()->id, 'name' => 'stripeWebhookSecret'])->single() ?? false;
	}

	protected function tearDown(): void
	{
		$db = go()->getDbConnection();
		if ($this->eventIds) {
			$db->delete('marketplaceserver_payment_event', ['eventId' => $this->eventIds])->execute();
		}
		$db->delete('marketplaceserver_entitlement', ['customerId' => self::$customer->id])->execute();
		$db->delete('marketplaceserver_activity', ['customerId' => self::$customer->id])->execute();
		$db->delete('marketplaceserver_activity', ['ref' => ['pi_phpunit']])->execute();
	}

	/**
	 * Deliver a signed Stripe event.
	 *
	 * @return array{0: int, 1: array<string, mixed>}
	 */
	private function deliver(array $event): array
	{
		$this->eventIds[] = $event['id'];
		$payload = json_encode($event);
		$t = time();
		$header = 't=' . $t . ',v1=' . hash_hmac('sha256', $t . '.' . $payload, self::SECRET);

		return WebhookHandler::handle('stripe', $payload, fn(string $name) => strcasecmp($name, 'Stripe-Signature') === 0 ? $header : null);
	}

	private function purchase(string $eventId): array
	{
		return [
			'id' => $eventId,
			'type' => 'checkout.session.completed',
			'data' => ['object' => [
				'payment_status' => 'paid',
				'payment_intent' => 'pi_phpunit',
				'amount_total' => 1000,
				'currency' => 'eur',
				'metadata' => ['customerId' => self::$customer->id, 'productId' => self::$productId],
			]],
		];
	}

	public function testPurchaseGrantsEntitlement(): void
	{
		[$status] = $this->deliver($this->purchase(uniqid('evt_')));

		$this->assertSame(200, $status);
		$this->assertTrue($this->entitled());
	}

	/**
	 * The duplicate check runs before the transaction. When the database fails
	 * there, the gateway must get an error so it delivers the event again.
	 */
	public function testDatabaseFailureBeforeProcessingIsNot2xx(): void
	{
		$db = go()->getDbConnection();
		$db->exec('RENAME TABLE marketplaceserver_payment_event TO marketplaceserver_payment_event_away');
		try {
			[$status] = $this->deliver($this->purchase(uniqid('evt_')));
		} finally {
			$db->exec('RENAME TABLE marketplaceserver_payment_event_away TO marketplaceserver_payment_event');
		}

		$this->assertGreaterThanOrEqual(500, $status);
	}

	/**
	 * Stripe does not guarantee the order of events: the refund of a payment
	 * can arrive before the purchase that it refunds.
	 */
	public function testRefundBeforePurchaseLeavesNoEntitlement(): void
	{
		[$status] = $this->deliver([
			'id' => uniqid('evt_'),
			'type' => 'charge.refunded',
			'data' => ['object' => ['refunded' => true, 'payment_intent' => 'pi_phpunit', 'amount_refunded' => 1000, 'currency' => 'eur']],
		]);
		$this->assertSame(200, $status);

		[$status] = $this->deliver($this->purchase(uniqid('evt_')));
		$this->assertSame(200, $status);

		$this->assertFalse($this->entitled(), 'a refunded payment licensed the customer');
	}

	/**
	 * The activity row is the only trace of a refund that came before its
	 * purchase, so a refund that cannot be logged must be delivered again.
	 */
	public function testRefundThatCannotBeLoggedIsNot2xx(): void
	{
		$db = go()->getDbConnection();
		$db->exec('RENAME TABLE marketplaceserver_activity TO marketplaceserver_activity_away');
		try {
			[$status] = $this->deliver([
				'id' => uniqid('evt_'),
				'type' => 'charge.refunded',
				'data' => ['object' => ['refunded' => true, 'payment_intent' => 'pi_phpunit', 'amount_refunded' => 1000, 'currency' => 'eur']],
			]);
		} finally {
			$db->exec('RENAME TABLE marketplaceserver_activity_away TO marketplaceserver_activity');
		}

		$this->assertGreaterThanOrEqual(500, $status);
	}

	/**
	 * Two deliveries of one event at the same time both pass the duplicate
	 * check; the second then fails on the unique event id. That one was applied
	 * by the first, so it is acknowledged instead of retried.
	 */
	public function testConcurrentDuplicateIsAcknowledged(): void
	{
		$eventId = uniqid('evt_');
		$db = go()->getDbConnection();
		// The other delivery records the event while this one applies it.
		$db->exec("CREATE TRIGGER phpunit_concurrent_event BEFORE INSERT ON marketplaceserver_entitlement FOR EACH ROW "
			. "INSERT INTO marketplaceserver_payment_event (eventId, gateway, processedAt) VALUES (" . $db->getPDO()->quote($eventId) . ", 'stripe', NOW())");
		try {
			[$status, $body] = $this->deliver($this->purchase($eventId));
		} finally {
			$db->exec('DROP TRIGGER phpunit_concurrent_event');
		}

		$this->assertSame(200, $status, var_export($body, true));
		$this->assertTrue($body['duplicate'] ?? false);
	}

	private function entitled(): bool
	{
		$row = model\Entitlement::find()
			->where(['customerId' => self::$customer->id, 'productId' => self::$productId])
			->single();
		return $row && $row->isActive();
	}
}
