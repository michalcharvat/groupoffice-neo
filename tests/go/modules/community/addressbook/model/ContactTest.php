<?php

namespace go\modules\community\addressbook\model;

use go\core\jmap\exception\InvalidArguments;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;
use go\modules\community\addressbook\model\AddressBook;
use go\modules\community\addressbook\model\Contact;

class ContactTest extends TestCase {	

  private function getAddressBook() {
    $addressBook = AddressBook::find()->where(['name' => 'Test'])->single();
    if(!$addressBook) {
      $addressBook = new AddressBook();
      $addressBook->name = "Test";
      $success = $addressBook->save();

      $this->assertEquals(true, $success);
    }
    return $addressBook;
  }

  public function testContact() {
    $addressBook = $this->getAddressBook();

    $contact = new Contact();
    $contact->addressBookId = $addressBook->id;
    $contact->firstName = "John";
    $contact->lastName = "Doe";
    $contact->emailAddresses[0] = (new EmailAddress($contact))->setValues(['email' => 'john@doe.test', 'type' => EmailAddress::TYPE_HOME]);
		$contact->addresses[0] = $a = new Address($contact);

    $a->address =	"Street 1";
    $a->city = "Den Bosch";    
    $a->zipCode = "5222 AE";					
    $a->countryCode = "NL";
    
    $success = $contact->save();

    $this->assertEquals(true, $success);

    $contact = Contact::findById($contact->id);

    $email = $contact->findEmailByType(EmailAddress::TYPE_HOME);
    $email->type = EmailAddress::TYPE_WORK;

    $address = $contact->findAddressByType(Address::TYPE_POSTAL);
    $address->countryCode = "DE";

    $success = $contact->save();

    $this->assertEquals(true, $success);

    $contact = Contact::findById($contact->id);

    $this->assertEquals(EmailAddress::TYPE_WORK, $contact->emailAddresses[0]->type);
    $this->assertEquals("DE", $contact->addresses[0]->countryCode);

    
    $this->assertEquals(true, $success);

		return $contact;

  }

  public function testDoubleSave() {

    $addressBook = $this->getAddressBook();
    
    $contact = new Contact();
    $contact->addressBookId = $addressBook->id;
    $contact->firstName = "John";
    $contact->lastName = "Doe";
    $contact->emailAddresses[0] = (new EmailAddress($contact))->setValues(['email' => 'john@doe.test', 'type' => EmailAddress::TYPE_HOME]);
    $contact->addresses[0] = $a = new Address($contact);
    
//    $contact->setStarred(true);

    $a->address =	"Street 1";
    $a->city = "Den Bosch";    
    $a->zipCode = "5222 AE";					
    $a->countryCode = "NL";

    $success = $contact->save();

    $this->assertEquals(true, $success);

    $success = $contact->save();
    $this->assertEquals(true, $success);    
  }

  public function testDelete() {
    $contact = Contact::find()->orderBy(['id' => 'DESC'])->single();
    
    $success = Contact::delete(['id' => $contact->id]);

    $this->assertEquals(true, $success);
  }

	public function testDuplicateFilterFindsContactsWithEqualProperties(): void
	{
		$ids = [];
		$name = uniqid('duplicate');
		foreach ([$name, $name, $name . ' other'] as $lastName) {
			$contact = new Contact();
			$contact->addressBookId = $this->getAddressBook()->id;
			$contact->lastName = $lastName;
			$contact->emailAddresses[0] = (new EmailAddress($contact))->setValues(['email' => $name . '@example.test']);
			$this->assertTrue($contact->save());
			$ids[] = $contact->id;
		}

		$find = fn(array $properties): array => Contact::find(['id'])
			->filter(['duplicate' => $properties])
			->andWhere('c.id', 'IN', $ids)
			->groupBy(['c.id'])
			->orderBy(['c.id' => 'ASC'])
			->fetchMode(\PDO::FETCH_COLUMN, 0)
			->all();

		// what the "Filter duplicates" dialog sends
		$this->assertEquals([$ids[0], $ids[1]], $find(['name', 'isOrganization', 'addressBookId']));
		$this->assertEquals($ids, $find(['emailAddresses']));
	}

	public static function invalidDuplicateProperties(): array
	{
		return [
			'SQL' => ['name, (SELECT password FROM core_auth_password LIMIT 1)'],
			'quoted column' => ['`name`'],
			'other table' => ['id = 1 OR dup.id'],
			'column of the star table' => ['starred'],
			'unknown property' => ['doesNotExist'],
			'empty' => [''],
			'no string' => [['name']],
		];
	}

	#[DataProvider('invalidDuplicateProperties')]
	public function testDuplicateFilterRefusesAnythingButAContactColumn(mixed $property): void
	{
		$this->expectException(InvalidArguments::class);
		Contact::find()->filter(['duplicate' => ['name', $property]]);
	}
}
