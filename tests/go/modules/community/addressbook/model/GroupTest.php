<?php

namespace go\modules\community\addressbook\model;

use PHPUnit\Framework\TestCase;

/**
 * The "text" filter of AddressBookGroup (GroupCombo searches with it)
 */
class GroupTest extends TestCase
{
	private ?AddressBook $addressBook = null;

	protected function setUp(): void
	{
		$this->addressBook = new AddressBook();
		$this->addressBook->name = "GroupTest " . uniqid();
		$this->assertTrue($this->addressBook->save());

		foreach (["Customers", "Suppliers"] as $name) {
			$group = new Group();
			$group->addressBookId = $this->addressBook->id;
			$group->name = $name;
			$this->assertTrue($group->save());
		}
	}

	protected function tearDown(): void
	{
		if ($this->addressBook?->id) {
			AddressBook::delete(['id' => $this->addressBook->id]);
		}
	}

	public function testTextFilterSearchesName(): void
	{
		$names = Group::find()
			->filter(['addressBookId' => $this->addressBook->id, 'text' => 'supp'])
			->selectSingleValue('name')
			->all();

		$this->assertEquals(["Suppliers"], $names);
	}
}
