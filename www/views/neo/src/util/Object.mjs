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
