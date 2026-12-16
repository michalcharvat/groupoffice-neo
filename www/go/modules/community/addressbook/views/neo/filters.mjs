import {t} from './util.mjs';

/**
 * Filter definitions of Contact for saved filters and the search (ExtJS Module.js entities Contact filters;
 * text, date and number types): Main, core GO.view.RecipientPicker
 */
export const CONTACT_FILTERS = [
    {name: 'text',          type: 'string', multiple: false, title: t('Query')},
    {name: 'name',          type: 'string', multiple: true,  title: t('Name')},
    {name: 'firstName',     type: 'string', multiple: true,  title: t('First name')},
    {name: 'lastName',      type: 'string', multiple: true,  title: t('Last name')},
    {name: 'email',         type: 'string', multiple: true,  title: t('E-mail')},
    {name: 'phone',         type: 'string', multiple: true,  title: t('Phone')},
    {name: 'address',       type: 'string', multiple: true,  title: t('Address')},
    {name: 'zip',           type: 'string', multiple: true,  title: t('ZIP code')},
    {name: 'city',          type: 'string', multiple: true,  title: t('City')},
    {name: 'state',         type: 'string', multiple: true,  title: t('State')},
    {name: 'country',       type: 'string', multiple: true,  title: t('Country')},
    {name: 'jobTitle',      type: 'string', multiple: true,  title: t('Job title') + '/' + t('LOB')},
    {name: 'department',    type: 'string', multiple: true,  title: t('Department')},
    {name: 'org',           type: 'string', multiple: true,  title: t('Organization')},
    {name: 'orgCity',       type: 'string', multiple: true,  title: t('Organization') + ': ' + t('City')},
    {name: 'orgCountry',    type: 'string', multiple: true,  title: t('Organization') + ': ' + t('Country')},
    {name: 'notes',         type: 'string', multiple: true,  title: t('Notes')},
    {name: 'comment',       type: 'string', multiple: true,  title: t('Comment')},
    {name: 'vatNo',         type: 'string', multiple: true,  title: t('VAT number')},
    {name: 'age',           type: 'number', multiple: false, title: t('Age')},
    {name: 'birthday',      type: 'date',   multiple: false, title: t('Birthday')},
    {name: 'dateofbirth',   type: 'date',   multiple: false, title: t('Date of birth')},
    {name: 'actionDate',    type: 'date',   multiple: false, title: t('Action date')},
    {name: 'lastcontactat', type: 'date',   multiple: false, title: t('Last contact at')},
    {name: 'commentedat',   type: 'date',   multiple: false, title: t('Commented at')},
    {name: 'modifiedat',    type: 'date',   multiple: false, title: t('Modified at')},
    {name: 'createdat',     type: 'date',   multiple: false, title: t('Created at')},
    {name: 'modifiedBy',    type: 'string', multiple: true,  title: t('Modified by')},
    {name: 'createdby',     type: 'string', multiple: true,  title: t('Created by')},
    {name: 'addressBookId', type: 'entity', entity: 'AddressBook', multiple: false, title: t('Address book')},
    {name: 'isOrganization', type: 'select', multiple: false, title: t('Type'), options: [
        {value: true,  title: t('Organization')},
        {value: false, title: t('Contact')}
    ]},
    {name: 'gender',        type: 'select', multiple: true,  title: t('Gender'), options: [
        {value: 'M',  title: t('Male')},
        {value: 'F',  title: t('Female')},
        {value: null, title: t('Unknown')}
    ]},
    {name: 'usergroupid',   type: 'group',  multiple: true,  title: t('User group')},
    {name: 'link',          type: 'link',   multiple: false, title: t('Has links to...')},
    ...[
        ['isUser',            t('Is a user')],
        ['isInGroup',         t('Is in a group')],
        ['hasEmailAddresses', t('Has e-mail addresses')],
        ['hasPhoneNumbers',   t('Has phone numbers')],
        ['hasOrganizations',  t('Has organizations')]
    ].map(([name, title]) => ({name, title, type: 'select', multiple: false, options: [
        {value: true,  title: t('Yes')},
        {value: false, title: t('No')}
    ]}))
];
