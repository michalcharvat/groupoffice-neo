<?php
namespace go\modules\community\marketplace;

use go\core\auth\TemporaryState;
use go\core\model\User;
use go\core\util\Crypt;
use go\core\validate\ErrorCode;
use go\modules\community\marketplace\model;
use PHPUnit\Framework\TestCase;

/**
 * The stored API token is sent to the repository URL, so a new URL needs a
 * new token: otherwise saving it would hand the old token to the new address.
 */
class RepositoryTest extends TestCase
{
	private int $repoId;
	private $authState;

	public static function setUpBeforeClass(): void
	{
		if (!Module::get()->isInstalled()) {
			self::assertTrue((bool) Module::get()->install(), 'Could not install marketplace');
		}
	}

	protected function setUp(): void
	{
		$this->authState = go()->getAuthState();
		go()->setAuthState(new TemporaryState(User::ID_SUPER_ADMIN));
		// Saving through the model would contact the server, so insert the row.
		go()->getDbConnection()->insert('marketplace_repository', [
			'name' => 'Test repository',
			'url' => 'https://marketplace.example.com',
			'package' => uniqid('pkg'),
			'token' => Crypt::encrypt('the-old-token'),
		])->execute();
		$this->repoId = (int) go()->getDbConnection()->getPDO()->lastInsertId();
	}

	protected function tearDown(): void
	{
		go()->getDbConnection()->delete('marketplace_repository', ['id' => $this->repoId])->execute();
		go()->setAuthState($this->authState);
	}

	public function testNewUrlWithoutNewTokenIsRefused(): void
	{
		$repo = model\Repository::findById($this->repoId);
		// Nothing listens there: if the old token were sent, saving fails with a connection error instead.
		$repo->url = 'http://127.0.0.1:9/';

		$this->assertFalse($repo->save());
		$this->assertSame(ErrorCode::REQUIRED, $repo->getValidationError('token')['code'] ?? null, $repo->getValidationErrorsAsString());
	}

	public function testNewUrlWithNewTokenContactsServer(): void
	{
		$repo = model\Repository::findById($this->repoId);
		$repo->url = 'http://127.0.0.1:9/';
		$repo->setToken('a-new-token');

		$this->assertFalse($repo->save());
		$this->assertSame(ErrorCode::INVALID_INPUT, $repo->getValidationError('token')['code'] ?? null, $repo->getValidationErrorsAsString());
	}
}
