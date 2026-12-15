<?php
namespace go\modules\community\marketplaceserver;

use go\core\auth\TemporaryState;
use go\core\model\Acl;
use go\core\model\Group;
use go\core\model\Module as ModuleModel;
use go\core\model\Permission;
use go\core\model\User;
use go\modules\community\marketplaceserver\controller;
use go\modules\community\marketplaceserver\model;
use PHPUnit\Framework\TestCase;

/**
 * A user with the module but without "mayManage" sees only their own customer
 * row, in changes() as well as in query/get.
 */
class AclTest extends TestCase
{
	/** Group with read access to the module, without "mayManage" */
	private static Group $group;
	private static User $reader;
	private static User $other;
	private static model\Customer $ownCustomer;
	private static model\Customer $otherCustomer;
	private static string $customerState;

	public static function setUpBeforeClass(): void
	{
		$authState = go()->getAuthState();
		self::actAs(User::ID_SUPER_ADMIN);

		try {
			$mod = Module::get();
			if (!$mod->isInstalled()) {
				self::assertTrue((bool) $mod->install(), 'Could not install marketplaceserver');
			}

			self::$group = new Group();
			self::$group->name = uniqid('mpsreaders');
			self::assertTrue(self::$group->save(), self::$group->getValidationErrorsAsString());

			$module = ModuleModel::findByName('community', 'marketplaceserver');
			$module->permissions[self::$group->id] = (new Permission($module))
				->setRights(['mayRead' => true, 'mayManage' => false]);
			self::assertTrue($module->save(), $module->getValidationErrorsAsString());

			self::$reader = self::newUser();
			self::$other = self::newUser();

			self::$customerState = model\Customer::getState();
			self::$ownCustomer = model\Customer::findOrCreateForUser(self::$reader->id);
			self::$otherCustomer = model\Customer::findOrCreateForUser(self::$other->id);
			\go\core\orm\EntityType::push();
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
		self::actAs(User::ID_SUPER_ADMIN);

		$ids = [];
		foreach (['reader', 'other'] as $prop) {
			if (isset(self::$$prop)) {
				$ids[] = self::$$prop->id;
			}
		}
		if ($ids) {
			model\Customer::delete(['userId' => $ids]);
			User::delete(['id' => $ids]);
		}

		if (isset(self::$group->id)) {
			$module = ModuleModel::findByName('community', 'marketplaceserver');
			unset($module->permissions[self::$group->id]);
			$module->save();
			Group::delete(['id' => self::$group->id]);
		}

		go()->setAuthState($authState);
	}

	private static function newUser(): User
	{
		$name = uniqid('mpsuser');
		$user = new User();
		$user->setValues([
			'username' => $name,
			'displayName' => $name,
			'email' => $name . '@example.com',
			'password' => 'Pa55word!!xyz'
		]);
		$user->groups = [Group::ID_EVERYONE, self::$group->id];
		self::assertTrue($user->save(), $user->getValidationErrorsAsString());

		return $user;
	}

	private static function actAs(int $userId): void
	{
		go()->setAuthState(new TemporaryState($userId));
	}

	protected function tearDown(): void
	{
		self::actAs(User::ID_SUPER_ADMIN);
	}

	public function testChangesOnlyListOwnCustomer(): void
	{
		self::actAs(self::$reader->id);
		$result = (new controller\Customer())->changes(['sinceState' => self::$customerState])->getArray();

		$this->assertContains((string) self::$ownCustomer->id, $result["changed"]);
		$this->assertNotContains((string) self::$otherCustomer->id, $result['changed'], 'changes() leaked another customer');
		$this->assertNotContains((string) self::$otherCustomer->id, $result['updated']);
	}

	public function testManagerSeesAllChanges(): void
	{
		self::actAs(User::ID_SUPER_ADMIN);
		$result = (new controller\Customer())->changes(['sinceState' => self::$customerState])->getArray();

		$this->assertContains((string) self::$ownCustomer->id, $result["changed"]);
		$this->assertContains((string) self::$otherCustomer->id, $result['changed']);
	}

	/**
	 * A destroyed row can no longer be checked, so a non-manager must reload
	 * instead of keeping a deleted row of their own.
	 */
	public function testDestroyedRowsMakeNonManagersReload(): void
	{
		$user = self::newUser();
		$since = model\Customer::getState();
		$customer = model\Customer::findOrCreateForUser($user->id);
		model\Customer::delete(['id' => $customer->id]);
		User::delete(['id' => $user->id]);
		\go\core\orm\EntityType::push();

		self::actAs(self::$reader->id);
		$this->expectException(\go\core\jmap\exception\CannotCalculateChanges::class);
		(new controller\Customer())->changes(['sinceState' => $since]);
	}

	/**
	 * The owner may only read their customer row, so asking for write access must not return it.
	 */
	public function testPermissionLevelFilterHonoursLevel(): void
	{
		self::actAs(self::$reader->id);
		$ids = fn(int $level) => array_map(fn($c) => (int) $c->id,
			model\Customer::find()->filter(['permissionLevel' => $level])->all());

		$this->assertSame([self::$ownCustomer->id], $ids(Acl::LEVEL_READ));
		$this->assertSame([], $ids(Acl::LEVEL_WRITE), 'a read-only owner got their row for write access');
	}
}
