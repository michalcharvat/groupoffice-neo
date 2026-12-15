<?php
namespace go\modules\community\marketplace;

use go\core\auth\TemporaryState;
use go\core\model\Group;
use go\core\model\Module as ModuleModel;
use go\core\model\Permission;
use go\core\model\User;
use go\core\orm\EntityType;
use go\modules\community\marketplace\controller;
use go\modules\community\marketplace\model;
use PHPUnit\Framework\TestCase;

/**
 * Repositories are visible to administrators and to users with "mayManage"
 * only, in changes() as well as in query/get.
 */
class RepositoryAclTest extends TestCase
{
	/** Group with read access to the module, without "mayManage" */
	private static Group $group;
	private static User $reader;
	private static int $repoId;
	private static string $state;

	public static function setUpBeforeClass(): void
	{
		$authState = go()->getAuthState();
		go()->setAuthState(new TemporaryState(User::ID_SUPER_ADMIN));

		try {
			$mod = Module::get();
			if (!$mod->isInstalled()) {
				self::assertTrue((bool) $mod->install(), 'Could not install marketplace');
			}

			self::$group = new Group();
			self::$group->name = uniqid('mpreaders');
			self::assertTrue(self::$group->save(), self::$group->getValidationErrorsAsString());

			$module = ModuleModel::findByName('community', 'marketplace');
			$module->permissions[self::$group->id] = (new Permission($module))
				->setRights(['mayRead' => true, 'mayManage' => false]);
			self::assertTrue($module->save(), $module->getValidationErrorsAsString());

			$name = uniqid('mpuser');
			self::$reader = new User();
			self::$reader->setValues([
				'username' => $name,
				'displayName' => $name,
				'email' => $name . '@example.com',
				'password' => 'Pa55word!!xyz'
			]);
			self::$reader->groups = [Group::ID_EVERYONE, self::$group->id];
			self::assertTrue(self::$reader->save(), self::$reader->getValidationErrorsAsString());

			self::$state = model\Repository::getState();
			// Saving through the model would contact the server (pinServer), so insert the row and log its change.
			go()->getDbConnection()->insert('marketplace_repository', [
				'name' => 'Test repository',
				'url' => 'https://marketplace.example.com',
				'package' => uniqid('pkg'),
			])->execute();
			self::$repoId = (int) go()->getDbConnection()->getPDO()->lastInsertId();
			model\Repository::findById(self::$repoId)->change(true);
			EntityType::push();
		} catch (\Throwable $e) {
			self::tearDownAfterClass();
			throw $e;
		} finally {
			go()->setAuthState($authState);
		}
	}

	public static function tearDownAfterClass(): void
	{
		$authState = go()->getAuthState();
		go()->setAuthState(new TemporaryState(User::ID_SUPER_ADMIN));

		if (isset(self::$repoId)) {
			go()->getDbConnection()->delete('marketplace_repository', ['id' => self::$repoId])->execute();
		}
		if (isset(self::$reader->id)) {
			User::delete(['id' => self::$reader->id]);
		}
		if (isset(self::$group->id)) {
			$module = ModuleModel::findByName('community', 'marketplace');
			unset($module->permissions[self::$group->id]);
			$module->save();
			Group::delete(['id' => self::$group->id]);
		}

		go()->setAuthState($authState);
	}

	protected function tearDown(): void
	{
		go()->setAuthState(new TemporaryState(User::ID_SUPER_ADMIN));
	}

	public function testChangesHideRepositoriesFromReaders(): void
	{
		go()->setAuthState(new TemporaryState(self::$reader->id));
		$result = (new controller\Repository())->changes(['sinceState' => self::$state])->getArray();

		$this->assertNotContains((string) self::$repoId, $result['changed'], 'changes() leaked a repository id');
		$this->assertNotContains((string) self::$repoId, $result['updated']);
	}

	public function testAdminSeesChanges(): void
	{
		$result = (new controller\Repository())->changes(['sinceState' => self::$state])->getArray();

		$this->assertContains((string) self::$repoId, $result['changed']);
	}
}
