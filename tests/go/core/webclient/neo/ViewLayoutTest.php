<?php
namespace go\core\webclient\neo;

use go\core\auth\TemporaryState;
use go\core\controller\Webclient as WebclientController;
use go\core\exception\Forbidden;
use go\core\jmap\exception\InvalidArguments;
use go\core\model\Module;
use go\core\model\User;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

/**
 * Layouts of neo views for everyone (core/Webclient/saveViewLayout, table neo_view_layout): only admins and managers
 * of the view's module may change them, every user reads them
 */
class ViewLayoutTest extends TestCase
{
	// comments keeps the default module right mayManage (address book has its own rights instead: admins only)
	private const CONTACT = 'GO.community.comments.view.CommentDetail';
	private const CORE = 'GO.detail.Panel';

	/** @var int[] [manager, user] */
	private static array $userIds = [];

	private $authState;

	public static function setUpBeforeClass(): void
	{
		Schema::migrate(); // SchemaTest drops the neo tables
		try {
			foreach (['manager', 'user'] as $role) {
				$name = uniqid('neolayout' . $role);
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
				self::grant($user, $role === 'manager' ? ['mayRead', 'mayManage'] : ['mayRead']);
			}
		} catch (\Throwable $e) {
			self::tearDownAfterClass();
			throw $e;
		}
	}

	/** Rights in the comments module for the user's personal group */
	private static function grant(User $user, array $rights): void
	{
		$module = Module::findByName('community', 'comments');
		$bits = 0;
		foreach ($module->module()->getRights() as $right => $bit) {
			in_array($right, $rights) && $bits |= $bit;
		}
		$groupId = $user->getPersonalGroup()->id;
		go()->getDbConnection()->delete('core_permission', ['moduleId' => $module->id, 'groupId' => $groupId])->execute();
		go()->getDbConnection()->insert('core_permission', ['moduleId' => $module->id, 'groupId' => $groupId, 'rights' => $bits])->execute();
		(new \ReflectionProperty(Module::class, 'userRightsCache'))->setValue(null, []);
	}

	public static function tearDownAfterClass(): void
	{
		if (self::$userIds) {
			User::delete(['id' => self::$userIds]);
		}
		self::$userIds = [];
		(new \ReflectionProperty(Module::class, 'userRightsCache'))->setValue(null, []);
	}

	protected function setUp(): void
	{
		$this->authState = go()->getAuthState();
		go()->getDbConnection()->delete(ViewLayout::TABLE, ['viewKey' => [self::CONTACT, self::CORE]])->execute();
	}

	protected function tearDown(): void
	{
		go()->setAuthState($this->authState);
		go()->getDbConnection()->delete(ViewLayout::TABLE, ['viewKey' => [self::CONTACT, self::CORE]])->execute();
	}

	private function save(int $userId, array $params): array
	{
		go()->setAuthState(new TemporaryState($userId));
		return (new WebclientController())->saveViewLayout($params);
	}

	public function testModuleManagerSavesAndEveryoneReads(): void
	{
		[$manager, $user] = self::$userIds;

		$result = $this->save($manager, ['viewKey' => self::CONTACT, 'layout' => [
			'order' => ['companyCard', 'contactCard', 'companyCard'], 'hidden' => ['comments'], 'hiddenFields' => []
		]]);
		// duplicates and empty lists are dropped
		$expected = ['order' => ['companyCard', 'contactCard'], 'hidden' => ['comments']];
		$this->assertSame($expected, $result['layout']);

		go()->setAuthState(new TemporaryState($user));
		$this->assertSame($expected, (array) (new WebclientController())->getState()['viewLayouts']->{self::CONTACT});

		// null restores the default
		$this->save($manager, ['viewKey' => self::CONTACT, 'layout' => null]);
		$this->assertArrayNotHasKey(self::CONTACT, ViewLayout::getAll());
	}

	public function testAdminMayEditAnyView(): void
	{
		$this->save(1, ['viewKey' => self::CORE, 'layout' => ['hidden' => ['files']]]);
		$this->assertSame(['hidden' => ['files']], ViewLayout::getAll()[self::CORE]);
	}

	public function testUserWithoutManageRightIsRefused(): void
	{
		$this->expectException(Forbidden::class);
		$this->save(self::$userIds[1], ['viewKey' => self::CONTACT, 'layout' => ['hidden' => ['comments']]]);
	}

	public function testRemovingIsRefusedToo(): void
	{
		$this->save(1, ['viewKey' => self::CONTACT, 'layout' => ['hidden' => ['comments']]]);
		try {
			$this->save(self::$userIds[1], ['viewKey' => self::CONTACT, 'layout' => null]);
			$this->fail('A user without the manage right removed a layout');
		} catch (Forbidden) {
			$this->assertArrayHasKey(self::CONTACT, ViewLayout::getAll());
		}
	}

	public function testManagerOfAModuleMayNotEditACoreView(): void
	{
		$this->expectException(Forbidden::class);
		$this->save(self::$userIds[0], ['viewKey' => self::CORE, 'layout' => ['hidden' => ['files']]]);
	}

	public static function invalidParams(): array
	{
		return [
			'no view key' => [['layout' => []]],
			'no layout' => [['viewKey' => self::CONTACT]],
			'too long' => [['viewKey' => self::CONTACT, 'layout' => array_fill_keys(['order', 'hidden', 'hiddenFields'], array_map(fn($i) => str_repeat('k', 180) . $i, range(100, 299)))]],
			'view key not a class name' => [['viewKey' => 'x; DROP', 'layout' => []]],
			'layout a list' => [['viewKey' => self::CONTACT, 'layout' => ['a']]],
			'unknown property' => [['viewKey' => self::CONTACT, 'layout' => ['shown' => ['a']]]],
			'keys not a list' => [['viewKey' => self::CONTACT, 'layout' => ['hidden' => 'a']]],
			'invalid key' => [['viewKey' => self::CONTACT, 'layout' => ['hidden' => ['<b>']]]],
			'too many keys' => [['viewKey' => self::CONTACT, 'layout' => ['hidden' => array_map(fn($i) => 'k' . $i, range(0, ViewLayout::MAX_KEYS))]]],
		];
	}

	#[DataProvider('invalidParams')]
	public function testRefusesInvalidParams(array $params): void
	{
		$this->expectException(InvalidArguments::class);
		$this->save(1, $params);
	}
}
