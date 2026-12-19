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
	// a real view whose className names its module (GO.legacy.<module>.*); files keeps the default right mayManage
	// (notes and the address book replace it with their own rights: admins only)
	private const FILE = 'GO.legacy.files.view.FileDetail';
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

	/** Rights in the files module for the user's personal group */
	private static function grant(User $user, array $rights): void
	{
		$module = Module::findByName('legacy', 'files');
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
		go()->getDbConnection()->delete(ViewLayout::TABLE, ['viewKey' => [self::FILE, self::CORE]])->execute();
	}

	protected function tearDown(): void
	{
		go()->setAuthState($this->authState);
		go()->getDbConnection()->delete(ViewLayout::TABLE, ['viewKey' => [self::FILE, self::CORE]])->execute();
		go()->getDbConnection()->delete(ViewLayout::TABLE, (new \go\core\db\Query())->where('viewKey', 'LIKE', self::FILLER . '%'))->execute();
		(new \ReflectionProperty(\go\core\Module::class, 'allowedModules'))->setValue(null, null);
	}

	private const FILLER = 'GO.legacy.files.view.Filler';

	private function save(int $userId, array $params): array
	{
		go()->setAuthState(new TemporaryState($userId));
		return (new WebclientController())->saveViewLayout($params);
	}

	public function testModuleManagerSavesAndEveryoneReads(): void
	{
		[$manager, $user] = self::$userIds;

		$result = $this->save($manager, ['viewKey' => self::FILE, 'layout' => [
			'order' => ['companyCard', 'contactCard', 'companyCard'], 'hidden' => ['comments'], 'hiddenFields' => []
		]]);
		// duplicates and empty lists are dropped
		$expected = ['order' => ['companyCard', 'contactCard'], 'hidden' => ['comments']];
		$this->assertSame($expected, $result['layout']);

		go()->setAuthState(new TemporaryState($user));
		$this->assertSame($expected, (array) (new WebclientController())->getState()['viewLayouts']->{self::FILE});

		// null restores the default
		$this->save($manager, ['viewKey' => self::FILE, 'layout' => null]);
		$this->assertArrayNotHasKey(self::FILE, ViewLayout::getAll());
	}

	public function testAdminMayEditAnyView(): void
	{
		$this->save(1, ['viewKey' => self::CORE, 'layout' => ['hidden' => ['files']]]);
		$this->assertSame(['hidden' => ['files']], ViewLayout::getAll()[self::CORE]);
	}

	public function testUserWithoutManageRightIsRefused(): void
	{
		$this->expectException(Forbidden::class);
		$this->save(self::$userIds[1], ['viewKey' => self::FILE, 'layout' => ['hidden' => ['comments']]]);
	}

	public function testRemovingIsRefusedToo(): void
	{
		$this->save(1, ['viewKey' => self::FILE, 'layout' => ['hidden' => ['comments']]]);
		try {
			$this->save(self::$userIds[1], ['viewKey' => self::FILE, 'layout' => null]);
			$this->fail('A user without the manage right removed a layout');
		} catch (Forbidden) {
			$this->assertArrayHasKey(self::FILE, ViewLayout::getAll());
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
			'no layout' => [['viewKey' => self::FILE]],
			'too long' => [['viewKey' => self::FILE, 'layout' => array_fill_keys(['order', 'hidden', 'hiddenFields'], array_map(fn($i) => str_repeat('k', 180) . $i, range(100, 299)))]],
			'view key not a class name' => [['viewKey' => 'x; DROP', 'layout' => []]],
			'layout a list' => [['viewKey' => self::FILE, 'layout' => ['a']]],
			'unknown property' => [['viewKey' => self::FILE, 'layout' => ['shown' => ['a']]]],
			'keys not a list' => [['viewKey' => self::FILE, 'layout' => ['hidden' => 'a']]],
			'invalid key' => [['viewKey' => self::FILE, 'layout' => ['hidden' => ['<b>']]]],
			'too many keys' => [['viewKey' => self::FILE, 'layout' => ['hidden' => array_map(fn($i) => 'k' . $i, range(0, ViewLayout::MAX_KEYS))]]],
		];
	}

	#[DataProvider('invalidParams')]
	public function testRefusesInvalidParams(array $params): void
	{
		$this->expectException(InvalidArguments::class);
		$this->save(1, $params);
	}

	public function testManagerOfAModuleNotInAllowedModulesIsRefused(): void
	{
		// config.php allowed_modules without files; tearDown() resets the cache
		(new \ReflectionProperty(\go\core\Module::class, 'allowedModules'))->setValue(null, ['community/comments', 'core/core']);
		$this->expectException(Forbidden::class);
		$this->save(self::$userIds[0], ['viewKey' => self::FILE, 'layout' => ['hidden' => ['comments']]]);
	}

	public function testAllLayoutsTogetherAreLimitedInSize(): void
	{
		$conn = go()->getDbConnection();
		$used = (int) $conn->selectSingleValue('COALESCE(SUM(LENGTH(layout)), 0)')->from(ViewLayout::TABLE)->single();
		// layouts that leave 10 bytes free (a TEXT row holds at most 64 KB)
		$free = ViewLayout::MAX_TOTAL_BYTES - $used - 10;
		for ($i = 0; $free > 0; $i++, $free -= 60000) {
			$conn->insert(ViewLayout::TABLE, [
				'viewKey' => self::FILLER . $i,
				'layout' => str_repeat('x', min($free, 60000)),
				'modifiedAt' => new \go\core\util\DateTime()
			])->execute();
		}
		try {
			$this->save(self::$userIds[0], ['viewKey' => self::FILE, 'layout' => ['hidden' => ['comments']]]);
			$this->fail('A layout past MAX_TOTAL_BYTES was saved');
		} catch (InvalidArguments) {
			$this->assertArrayNotHasKey(self::FILE, ViewLayout::getAll());
		}

		// replacing a layout doesn't count its old size
		$this->save(1, ['viewKey' => self::FILLER . '0', 'layout' => ['hidden' => ['comments']]]);
		$this->assertSame(['hidden' => ['comments']], ViewLayout::getAll()[self::FILLER . '0']);
	}
}
