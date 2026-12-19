/**
 * Collects the items of the shown period from providers (GOUI CalendarAdapter and the
 * providers Main.ts registers): events, holidays, tasks and birthdays.
 *
 *     adapter.onLoad = () => view.update();
 *     await adapter.goto(start, end);
 *     for (const item of adapter.items) { … }
 */
import client         from '../../../../../../views/neo/src/jmap/Client.mjs';
import ModuleRegistry, {folderOf} from '../../../../../../views/neo/src/ModuleRegistry.mjs';
import {translator}   from '../../../../../../views/neo/src/Translate.mjs';
import CalendarItem   from './CalendarItem.mjs';
import calendarData   from './data.mjs';
import {addDays, parseDate, ymd} from './util/date.mjs';
import {userNow} from '../../../../../../views/neo/src/DateUtil.mjs';

const t = translator('community', 'calendar');

/**
 * Opens a record of another module through its route ("#tasks/task/5"), when that module
 * has a neo UI
 */
function openInModule(moduleName, entity, id, windowId) {
    const module = ModuleRegistry.get(moduleName),
          route  = module?.routes?.[entity]?.(id);

    route && Neo.Main.setRoute({value: `${moduleName}/${route}`, windowId})
}

export default class CalendarAdapter {
    /** @member {Object} providers type → provider */
    providers = {}
    /** @member {Function} onLoad called when the items changed */
    onLoad = () => {}
    /** @member {Function} onError */
    onError = e => console.error(e)
    /** @member {String|null} windowId for routes to other modules */
    windowId = null

    /**
     * Day decorators of the modules (ModuleRegistry `calendarDayDecorators`), each with its `module`
     * @member {Object[]} decorators
     */
    decorators = []

    start = null
    end   = null
    /** @member {Boolean} the shown view draws day decorations (WeekView, MonthView): only then they load */
    decorate = false
    /** @member {Number} #generation counts goto() calls: a load of an earlier period is dropped */
    #generation = 0
    /** @member {Map} provider → number of its latest load: an older answer is dropped, a reload drops no other provider's */
    #providerGenerations = new Map()
    /** @member {Set} providers whose latest load has not answered: the period draws once none is left */
    #pending = new Set()
    /** @member {Map} decorator → its last answer {start, end, days: {'YYYY-MM-DD': decoration}} */
    #decorations = new Map()
    /** @member {Map} decorator → number of its latest load: an older answer is dropped */
    #decoratorGenerations = new Map()
    /** @member {Boolean} the providers loaded the shown period: a decorator answer may redraw it */
    #loaded = false
    #destroyed = false

    constructor() {
        let me = this;

        me.registerProviders();
        // a malformed registration is left out: it must not stop the calendar or its push reloads
        me.decorators = ModuleRegistry.getModules('calendarDayDecorators').flatMap(module => {
            const list = Array.isArray(module.calendarDayDecorators) ? module.calendarDayDecorators : [];

            return list.filter(d => typeof d?.load === 'function').map(d => ({
                id      : String(d.id ?? module.name),
                load    : range => d.load(range),
                entities: Array.isArray(d.entities) ? d.entities.filter(e => typeof e === 'string') : [],
                module
            }))
        });

        // events changed elsewhere (push) or by us (own set: its push can come seconds later): reload the period
        const onChanged = changed => {
            if (!me.start) {
                return
            }

            const types = Object.entries(me.providers).filter(([, p]) => p.enabled && p.watch && changed.includes(p.watch)).map(([type]) => type),
                  decorators = me.decorate ? me.decorators.filter(d => d.entities.some(e => changed.includes(e))) : [];

            types.length && me.reload(types);
            decorators.length && me.loadDecorators(decorators)
        };

        client.watch(['CalendarEvent', ...me.decorators.flatMap(d => d.entities || [])]);
        me.removeStateListener  = client.on('stateChange', ({changed}) => onChanged(changed));
        me.removeChangeListener = client.on('change', event => CalendarAdapter.changedAnything(event) && onChanged([event.entity]))
    }

    destroy() {
        this.#destroyed = true;
        this.removeStateListener?.();
        this.removeChangeListener?.()
    }

    /**
     * @summary The client 'change' of an own set changed a record: a set refused for all its records changed nothing
     * @param {Object} event client 'change': {entity, changes: {created, updated, destroyed}}
     * @returns {Boolean}
     */
    static changedAnything({changes}) {
        return ['created', 'updated', 'destroyed'].some(k => changes?.[k]?.length)
    }

    byType(type) {
        return this.providers[type]
    }

    registerProvider(type, provider) {
        this.providers[type] = provider
    }

    /**
     * Loads all enabled providers for the period, then onLoad()
     * @param {Date} start
     * @param {Date} end exclusive
     * @param {Object} [options]
     * @param {Boolean} [options.decorate=false] the view draws day decorations: load them too
     */
    async goto(start, end, {decorate = false} = {}) {
        let me         = this,
            generation = ++me.#generation;

        me.start    = start;
        me.end      = end;
        me.decorate = decorate;
        me.#loaded  = false;
        me.#pending.clear();

        decorate && me.loadDecorators(me.decorators);
        await me.loadProviders(Object.values(me.providers).filter(p => p.enabled), start, end, generation)
    }

    /**
     * Loads providers; a list is only taken when no later load of that provider and no goto() started (a slow
     * response for an older period must not replace the current one). The period draws once every provider's latest
     * load answered, so a reload of one provider while goto() loads keeps goto()'s other providers.
     * @param {Object[]} providers
     * @param {Date} start
     * @param {Date} end
     * @param {Number} generation the goto() count the load belongs to
     */
    async loadProviders(providers, start, end, generation) {
        let me = this;

        if (!providers.length) {
            !me.#destroyed && generation === me.#generation && !me.#pending.size && (me.#loaded = true, me.onLoad());
            return
        }

        // each provider settles on its own: an older load of one (a reload took over) neither holds up nor fails the others
        await Promise.all(providers.map(async p => {
            const own     = (me.#providerGenerations.get(p) || 0) + 1,
                  current = () => !me.#destroyed && generation === me.#generation && own === me.#providerGenerations.get(p);

            me.#providerGenerations.set(p, own);
            me.#pending.add(p);

            let list;

            try {
                list = await p.load(start, end)
            } catch (e) {
                if (!current()) {
                    return
                }

                // its old list may be of another period or filter; the others still draw
                list = [];
                me.onError(e)
            }

            if (!current()) {
                return
            }

            p.list = list || [];
            me.#pending.delete(p);

            if (!me.#pending.size) {
                me.#loaded = true;
                me.onLoad()
            }
        }))
    }

    /**
     * Reloads providers in the current period
     * @param {String[]} [types] all enabled when left out
     */
    async reload(types) {
        let me = this;

        if (!me.start) {
            return
        }

        const providers = Object.entries(me.providers).filter(([type, p]) => p.enabled && (!types || types.includes(type))).map(([, p]) => p);

        await me.loadProviders(providers, me.start, me.end, me.#generation)
    }

    /**
     * @summary Loads the day decorations of the shown period
     *
     * A decorator's answer is taken only when no later load of it started
     * (navigation, a change of its entities, destroy); it redraws only once the providers loaded the period (else
     * the previous period's items would show). A failing decorator is logged and shows nothing.
     * @param {Object[]} decorators
     * @returns {Promise<void>}
     */
    loadDecorators(decorators) {
        let me = this;

        return Promise.all(decorators.map(async d => {
            const generation = (me.#decoratorGenerations.get(d) || 0) + 1,
                  {start, end} = me;
            let days = null;

            me.#decoratorGenerations.set(d, generation);

            try {
                days = await d.load({start: new Date(start), end: new Date(end)})
            } catch (e) {
                console.warn(`calendarDayDecorators ${d.id} of ${d.module?.name}`, e)
            }

            // also when the view moved on to a period or view that started no load of it (year, list, split)
            if (me.#destroyed || generation !== me.#decoratorGenerations.get(d) || !me.decorate || +start !== +me.start || +end !== +me.end) {
                return
            }

            me.#decorations.set(d, {start, end, days: days && typeof days === 'object' ? days : {}});

            // not while a provider still loads: the draw would mix its old list with the others' new ones
            if (me.#loaded && !me.#pending.size) {
                try {
                    me.onLoad()
                } catch (e) {
                    me.onError(e)
                }
            }
        }))
    }

    /**
     * @summary Decorations of a day in the shown period
     *
     * In decorator order, only answers for the shown range (not the previous period's while its new answer is on the
     * way): text and tooltip as strings, iconUrl only when it is a file in the
     * views of the decorator's own module (resolved), else dropped
     * @param {String} date 'YYYY-MM-DD'
     * @returns {Object[]} [{id, icon, iconUrl, text, tooltip}]
     */
    decorations(date) {
        const me     = this,
              result = [];

        if (!me.decorate) {
            return result
        }

        for (const d of me.decorators) {
            const answer = me.#decorations.get(d),
                  o      = answer && +answer.start === +me.start && +answer.end === +me.end ? answer.days[date] : null;

            if (!o || typeof o !== 'object') {
                continue
            }

            const text    = o.text    == null ? '' : String(o.text),
                  tooltip = o.tooltip == null ? '' : String(o.tooltip),
                  iconUrl = CalendarAdapter.moduleFileUrl(d.module, o.iconUrl),
                  icon    = !iconUrl && typeof o.icon === 'string' ? o.icon : null;

            (text || icon || iconUrl) && result.push({id: d.id, icon, iconUrl, text, tooltip})
        }

        return result
    }

    /**
     * @summary A file URL of a module, when it is one
     *
     * The URL resolved against the GO root when it points into the module's views folder, else null
     * @param {Object} module registered module (package, name, module)
     * @param {String} url e.g. 'go/modules/sf/openweather/views/extjs3/themes/default/icons/01d@2x.png',
     * 'modules/email/views/…' for a module without a package
     * @param {String} [base] the GO root, absolute
     * @returns {String|null}
     */
    static moduleFileUrl(module, url, base) {
        if (!module || typeof url !== 'string' || !url) {
            return null
        }

        let resolved;

        try {
            base ??= new URL(client.baseUrl, globalThis.location.href).href;
            resolved = new URL(url, base)
        } catch {
            return null
        }

        // the URL parser removed dot segments (also %2e): the path must still be below the module's views, without
        // an encoded slash a server could decode later
        // modules without a package live in modules/<folder>, not in go/modules
        const dir  = !module.package || module.package === 'legacy' ? `modules/${folderOf(module)}` : `go/modules/${module.package}/${folderOf(module)}`,
              root = new URL(`${dir}/views/`, base);

        return resolved.origin === root.origin && resolved.pathname.startsWith(root.pathname) && !/%2f|%5c/i.test(resolved.pathname) ? resolved.href : null
    }

    /**
     * Items of all enabled providers in the current period
     * @returns {Generator<CalendarItem>}
     */
    *generate() {
        for (const type in this.providers) {
            const p = this.providers[type];

            if (!p.enabled) {
                continue
            }

            for (const item of p.items(this.start, this.end)) {
                item.provider = type;
                yield item
            }
        }
    }

    get items() {
        return this.generate()
    }

    registerProviders() {
        let me    = this,
            prefs = () => calendarData.prefs;

        me.registerProvider('event', {
            enabled: true,
            watch  : 'CalendarEvent',
            list   : [],
            /**
             * Extra filter conditions: inCalendars, inCategories, savedFilter
             * @member {Object} filter
             */
            filter : {inCalendars: []},
            async load(start, end) {
                const {list} = await client.queryGet('CalendarEvent', {
                    filter: {
                        operator  : 'AND',
                        conditions: [
                            {after: ymd(start), before: ymd(end)},
                            ...Object.entries(this.filter).filter(([, v]) => v !== undefined).map(([k, v]) => k === 'savedFilter' ? v : {[k]: v})
                        ]
                    }
                });

                return list
            },
            *items(start, end) {
                // personal calendar first: a merged (same uid) item favours the personal one
                const pId    = String(prefs().personalCalendarId || ''),
                      events = [...this.list].sort((a, b) => (String(b.calendarId) === pId ? 1 : 0) - (String(a.calendarId) === pId ? 1 : 0));

                for (const e of events) {
                    for (const item of CalendarItem.expand(e, start, end)) {
                        if (!item.isDeclined || prefs().showDeclined !== false) {
                            yield item
                        }
                    }
                }
            }
        });

        me.registerProvider('holiday', {
            enabled : !!prefs().holidaysAreVisible,
            checkbox: {color: '025d7b', label: t('Holidays')},
            list    : [],
            async load(start, end) {
                const user = calendarData.user,
                      set  = user.holidayset || user.language || client.user.language || 'en';

                let [lang, country] = set.split('_');
                country ||= lang;
                country === 'uk' && (country = 'gb');

                const response = await client.call('core/Holiday/fetch', {
                    set : country.toUpperCase(),
                    lang: set.replace('_', '-'),
                    from: ymd(start),
                    till: ymd(end)
                });

                return response.list || []
            },
            *items() {
                for (const o of this.list) {
                    yield new CalendarItem({
                        key         : '',
                        start       : parseDate(o.start),
                        extraIcons  : ['family_star'],
                        defaultColor: '025d7b',
                        readOnly    : true,
                        data        : {
                            title          : o.title + (o.region ? ` (${o.region})` : ''),
                            duration       : o.duration || 'P1D',
                            showWithoutTime: true
                        },
                        cal: {name: t('Holidays'), myRights: {}}
                    })
                }
            }
        });

        if (client.hasCapability('go:community:tasks')) {
            me.registerProvider('task', {
                enabled : !!prefs().tasksAreVisible,
                checkbox: {color: '7e472a', label: t('Tasks')},
                watch   : 'Task',
                list    : [],
                async load(start, end) {
                    const range = ymd(start) + '..' + ymd(end),
                          {list} = await client.queryGet('Task', {
                              filter: {
                                  operator  : 'AND',
                                  conditions: [{showInCalendar: true}, {
                                      operator  : 'OR',
                                      conditions: [{start: null, due: null}, {start: range}, {due: range}, {progressUpdated: range}]
                                  }]
                              }
                          });

                    return list
                },
                *items(from, until) {
                    const today = ymd(userNow());

                    for (const task of this.list) {
                        const date  = task.progress === 'completed' ? (task.progressUpdated || today) : (task.due || task.start || today),
                              start = parseDate(String(date).substring(0, 10));

                        if (!start || start < from || start >= until) {
                            continue
                        }

                        yield new CalendarItem({
                            key         : '-',
                            start,
                            readOnly    : true,
                            extraIcons  : [task.progress === 'completed' ? 'task_alt' : 'radio_button_unchecked'],
                            defaultColor: '7e472a',
                            data        : {...task, duration: 'P1D', showWithoutTime: true},
                            cal         : {name: t('Tasks'), myRights: {}},
                            open        : () => openInModule('tasks', 'Task', task.id, me.windowId)
                        })
                    }
                }
            })
        }

        if (client.hasCapability('go:community:addressbook')) {
            me.registerProvider('birthday', {
                enabled : !!prefs().birthdaysAreVisible,
                checkbox: {color: '009c63', label: t('Birthdays')},
                watch   : 'Contact',
                list    : [],
                async load(start, end) {
                    // the birthday filter's end date is inclusive
                    const {list} = await client.queryGet('Contact', {
                        filter    : {isOrganization: false, birthday: ymd(addDays(start, 1)) + '..' + ymd(end)},
                        properties: ['id', 'name', 'birthday']
                    });

                    return list
                },
                *items(from, end) {
                    const sy = from.getFullYear(),
                          ey = end.getFullYear();

                    for (const b of this.list) {
                        const start = parseDate(b.birthday);

                        if (!start) {
                            continue
                        }

                        const born = start.getFullYear();
                        start.setFullYear(Number(b.birthday.split('-')[1]) < 7 ? ey : sy);

                        yield new CalendarItem({
                            key         : '',
                            start,
                            readOnly    : true,
                            extraIcons  : ['cake'],
                            defaultColor: '009c63',
                            data        : {
                                title          : t("{name}'s birthday").replace('{name}', b.name) + ` (${start.getFullYear() - born})`,
                                duration       : 'P1D',
                                showWithoutTime: true
                            },
                            cal : {name: t('Birthdays'), myRights: {}},
                            open: () => openInModule('addressbook', 'Contact', b.id, me.windowId)
                        })
                    }
                }
            })
        }
    }
}
