import {translator} from '../../../../../../../views/neo/src/Translate.mjs';

const t = translator('community', 'calendar');

/** GOUI modules.register() entity permissions */
export const CALENDAR_LEVELS = () => [
    {value: '', name: t('None')},
    {value: 5,  name: t('Read free/busy')},
    {value: 10, name: t('Read items')},
    {value: 20, name: t('Update private')},
    {value: 25, name: t('RSVP')},
    {value: 30, name: t('Write own')},
    {value: 35, name: t('Write all')},
    {value: 40, name: t('Delete')},
    {value: 50, name: t('Manage')}
];

export const VIEW_LEVELS = () => [
    {value: '', name: t('None')},
    {value: 10, name: t('Read')},
    {value: 30, name: t('Write')},
    {value: 50, name: t('Manage')}
];

