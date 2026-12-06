import ModuleRegistry from '../../../../views/neo/src/ModuleRegistry.mjs';
import {translator}   from '../../../../views/neo/src/Translate.mjs';

const t = translator('legacy', 'reminders');

// legacy module: every user with access to it may create, edit and delete manual reminders (ReminderController)
ModuleRegistry.register({
    package   : 'legacy',
    name      : 'reminders',
    title     : t('Popup reminders'),
    // classic: reminders.png (a picture, no glyph)
    iconCls   : 'fa fa-bell',
    icon      : 'notifications_active',
    capability: 'go:legacy:reminders',
    mainView  : () => import('./view/RemindersMain.mjs')
});
