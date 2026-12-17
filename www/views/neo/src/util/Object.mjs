/**
 * go.util.Object: read and write a value on a dotted path ("foo.bar", "items[]", "items[0].name").
 * `name[]` adds a new item to the array name, `name[2]` uses item 2.
 */

// "items[2]" → ['items', '2'], "items[]" → ['items', ''], "foo" → ['foo', null]
// a saved mapping or other stored data names the path: never walk into the prototype
const UNSAFE = ['__proto__', 'constructor', 'prototype'];

const split = part => {
    const m              = /^(.*)\[(\d*)\]$/.exec(part),
          [name, index]  = m ? [m[1], m[2]] : [part, null];

    if (UNSAFE.includes(name)) {
        throw new Error('Invalid path part: ' + name)
    }

    return [name, index]
};

/**
 * @summary Sets value at the path, creating the objects and arrays on the way.
 * @example applyPath({}, 'foo.bar', 1) // {foo: {bar: 1}}
 * @param {Object} target
 * @param {String} path
 * @param {*} value
 * @returns {Object} the object or array that got the last key
 */
export function applyPath(target, path, value) {
    const parts = path.split('.'),
          last  = parts.pop();

    parts.forEach(part => {
        const [name, index] = split(part);

        if (index === null) {
            target = target[name] ??= {};
            return
        }

        const list = Array.isArray(target[name]) ? target[name] : (target[name] = []);
        index === '' ? list.push(target = {}) : (target = list[index] ??= {})
    });

    const [name, index] = split(last);

    if (index === null) {
        target[name] = value;
        return target
    }

    const list = Array.isArray(target[name]) ? target[name] : (target[name] = []);
    index === '' ? list.push(value) : (list[index] = value);
    return list
}

/**
 * @summary The value at the path, null when a step is missing (`name[]` reads the last item).
 * @param {Object} target
 * @param {String} path
 * @returns {*}
 */
export function fetchPath(target, path) {
    for (const part of path.split('.')) {
        if (target == null) {
            return null
        }

        const [name, index] = split(part);

        target = target[name];

        if (index !== null) {
            target = Array.isArray(target) ? target[index === '' ? target.length - 1 : index] : undefined
        }
    }

    return target ?? null
}

/**
 * @summary Applies a JMAP patch object (GOUI ObjectUtil.patch()): keys are JSON pointers without the leading
 * slash (RFC 6901, "~1" = "/", "~0" = "~"), null removes the key, missing objects on the way are created.
 * @example applyPatch({}, {'participants/u1/participationStatus': 'accepted'})
 * @param {Object} target changed in place
 * @param {Object|null} patch
 * @returns {Object} target
 */
export function applyPatch(target, patch) {
    Object.entries(patch || {}).forEach(([path, value]) => {
        const keys = path.split('/').map(key => key.replace(/~1/g, '/').replace(/~0/g, '~')),
              last = keys.pop();
        let obj = target;

        // a patch from the server must not reach Object.prototype
        if ([...keys, last].some(key => UNSAFE.includes(key))) {
            return
        }

        for (const key of keys) {
            if (obj[key] === null || typeof obj[key] !== 'object') {
                obj[key] = {}
            }
            obj = obj[key]
        }

        value === null ? delete obj[last] : (obj[last] = value)
    });

    return target
}
