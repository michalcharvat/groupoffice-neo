<?php
namespace go\modules\community\marketplace;

use go\core\auth\TemporaryState;
use go\core\model\Acl;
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
	/** Group with "mayManage", which may look at repositories but not change them */
	private static Group $managers;
	private static User $manager;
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

			self::$managers = new Group();
			self::$managers->name = uniqid('mpmanagers');
			self::assertTrue(self::$managers->save(), self::$managers->getValidationErrorsAsString());
			$module->permissions[self::$managers->id] = (new Permission($module))
				->setRights(['mayRead' => true, 'mayManage' => true]);
			self::assertTrue($module->save(), $module->getValidationErrorsAsString());

			self::$reader = self::newUser(self::$group);
			self::$manager = self::newUser(self::$managers);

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
		foreach (['reader', 'manager'] as $prop) {
			if (isset(self::$$prop->id)) {
				User::delete(['id' => self::$$prop->id]);
			}
		}
		$module = ModuleModel::findByName('community', 'marketplace');
		foreach (['group', 'managers'] as $prop) {
			if (isset(self::$$prop->id)) {
				unset($module->permissions[self::$$prop->id]);
				$module->save();
				Group::delete(['id' => self::$$prop->id]);
			}
		}

		go()->setAuthState($authState);
	}

	private static function newUser(Group $group): User
	{
		$name = uniqid('mpuser');
		$user = new User();
		$user->setValues([
			'username' => $name,
			'displayName' => $name,
			'email' => $name . '@example.com',
			'password' => 'Pa55word!!xyz'
		]);
		$user->groups = [Group::ID_EVERYONE, $group->id];
		self::assertTrue($user->save(), $user->getValidationErrorsAsString());

		return $user;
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

	/**
	 * "mayManage" gives read access only, so asking for write access must not return the repository.
	 */
	public function testPermissionLevelFilterHonoursLevel(): void
	{
		go()->setAuthState(new TemporaryState(self::$manager->id));
		$ids = fn(int $level) => array_map(fn($r) => (int) $r->id,
			model\Repository::find()->filter(['permissionLevel' => $level])->all());

		$this->assertContains(self::$repoId, $ids(Acl::LEVEL_READ));
		$this->assertNotContains(self::$repoId, $ids(Acl::LEVEL_WRITE), 'a read-only manager got a repository for write access');
	}
}
