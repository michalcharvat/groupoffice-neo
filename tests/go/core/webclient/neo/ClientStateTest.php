<?php
namespace go\core\webclient\neo;

use go\core\auth\TemporaryState;
use go\core\controller\Webclient as WebclientController;
use go\core\jmap\exception\InvalidArguments;
use go\core\model\User;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

/**
 * neo component state on the server (core/Webclient/saveState, table neo_state): only the current user's
 * rows are written
 */
class ClientStateTest extends TestCase
{
	private static array $userIds = [];

	private $authState;

	public static function setUpBeforeClass(): void
	{
		Schema::migrate(); // SchemaTest drops the neo tables
		try {
			foreach ([1, 2] as $i) {
				$name = uniqid('neostate' . $i);
				$user = new User();
				$user->setValues([
					'username' => $name,
					'displayName' => $name,
					'email' => $name . '@example.com',
					'password' => 'Pa55word!!xyz'
				]);
				if (!$user->save()) {
					throw new \RuntimeException(var_export($user->getValidationErrors(), true));
				}
				self::$userIds[] = $user->id;
			}
		} catch (\Throwable $e) {
			self::tearDownAfterClass();
			throw $e;
		}
	}

	public static function tearDownAfterClass(): void
	{
		if (self::$userIds) {
			User::delete(['id' => self::$userIds]);
		}
		self::$userIds = [];
	}

	protected function setUp(): void
	{
		$this->authState = go()->getAuthState();
		go()->getDbConnection()->delete(ClientState::TABLE, ['userId' => self::$userIds])->execute();
	}

	protected function tearDown(): void
	{
		go()->setAuthState($this->authState);
	}

	private function save(int $userId, array $params): array
	{
		go()->setAuthState(new TemporaryState($userId));
		return (new WebclientController())->saveState($params);
	}

	public function testSavesOnlyTheCurrentUsersState(): void
	{
		[$a, $b] = self::$userIds;

		$this->save($a, ['state' => ['notes-grid' => '{"a":1}', 'x.y:z/1' => '{}'], 'userId' => $b]);
		$this->assertSame(['notes-grid' => '{"a":1}', 'x.y:z/1' => '{}'], ClientState::get($a));
		// 'userId' is ignored: another user's state is never written
		$this->assertSame([], ClientState::get($b));

		$this->save($b, ['state' => ['notes-grid' => '{"b":2}']]);
		// replaced, null removes, other names stay
		$this->save($a, ['state' => ['notes-grid' => '{"a":2}', 'x.y:z/1' => null]]);
		$this->assertSame(['notes-grid' => '{"a":2}'], ClientState::get($a));
		$this->assertSame(['notes-grid' => '{"b":2}'], ClientState::get($b));
	}

	public function testResetRemovesOnlyTheCurrentUsersState(): void
	{
		[$a, $b] = self::$userIds;

		$this->save($a, ['state' => ['one' => '1', 'two' => '2']]);
		$this->save($b, ['state' => ['one' => '1']]);

		$this->save($a, ['reset' => true, 'state' => ['three' => '3']]);
		$this->assertSame(['three' => '3'], ClientState::get($a));
		$this->assertSame(['one' => '1'], ClientState::get($b));
	}

	public function testLimitsNamesPerUser(): void
	{
		[$a] = self::$userIds;

		for ($i = 0; $i < ClientState::MAX_PER_USER; $i += ClientState::MAX_PER_CALL) {
			$values = [];
			for ($j = $i; $j < $i + ClientState::MAX_PER_CALL; $j++) {
				$values['n' . $j] = '1';
			}
			$this->save($a, ['state' => $values]);
		}
		// replacing a known name is fine at the limit
		$this->save($a, ['state' => ['n0' => '2']]);

		// refused as a whole: the removal of n1 does not happen either
		try {
			$this->save($a, ['state' => ['n1' => null, 'one-too-many' => '1', 'two-too-many' => '1']]);
			$this->fail('InvalidArguments expected');
		} catch (InvalidArguments $e) {
			$this->assertArrayHasKey('n1', ClientState::get($a));
		}

		$this->expectException(InvalidArguments::class);
		$this->save($a, ['state' => ['one-too-many' => '1']]);
	}

	public function testLimitsBytesPerUser(): void
	{
		[$a] = self::$userIds;

		$value = str_repeat('x', ClientState::MAX_VALUE_BYTES);
		$count = intdiv(ClientState::MAX_TOTAL_BYTES, ClientState::MAX_VALUE_BYTES);
		for ($i = 0; $i < $count; $i++) {
			$this->save($a, ['state' => ['big' . $i => $value]]);
		}

		$this->expectException(InvalidArguments::class);
		$this->save($a, ['state' => ['big' . $count => $value]]);
	}

	public function testNamesAreCaseSensitiveAndMayBeNumeric(): void
	{
		[$a] = self::$userIds;

		$this->save($a, ['state' => ['Grid' => '1', 'grid' => '2', '123' => '3']]);
		$state = ClientState::get($a);
		ksort($state);
		$this->assertSame(['123' => '3', 'Grid' => '1', 'grid' => '2'], $state);

		$this->save($a, ['state' => ['123' => null]]);
		$this->assertArrayNotHasKey('123', ClientState::get($a));
	}

	public function testResetMustBeABoolean(): void
	{
		[$a] = self::$userIds;

		$this->save($a, ['state' => ['one' => '1']]);
		try {
			$this->save($a, ['reset' => 'false', 'state' => ['two' => '2']]);
			$this->fail('InvalidArguments expected');
		} catch (InvalidArguments $e) {
			$this->assertSame(['one' => '1'], ClientState::get($a));
		}
	}

	public static function invalidProvider(): array
	{
		return [
			'string' => ['notes'],
			'list' => [['{}']],
			'invalid name' => [['a b' => '{}']],
			'empty name' => [['' => '{}']],
			'trailing newline' => [["a\n" => '{}']],
			'too long name' => [[str_repeat('a', 191) => '{}']],
			'not a string' => [['a' => ['x' => 1]]],
			'number' => [['a' => 1]],
			'too long value' => [['a' => str_repeat('x', ClientState::MAX_VALUE_BYTES + 1)]],
			'too many' => [array_fill_keys(array_map(fn($i) => 'n' . $i, range(0, ClientState::MAX_PER_CALL)), '1')],
		];
	}

	#[DataProvider('invalidProvider')]
	public function testRefusesInvalidState(mixed $state): void
	{
		[$a] = self::$userIds;

		try {
			$this->save($a, ['state' => $state]);
			$this->fail('InvalidArguments expected');
		} catch (InvalidArguments $e) {
			$this->assertSame([], ClientState::get($a), 'nothing is written');
		}
	}
}
