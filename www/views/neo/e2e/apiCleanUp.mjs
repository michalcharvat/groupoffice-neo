import {apiSession, credentials, expect} from './neuralLink.mjs';

/**
 * Deletes what a spec left behind through an administrator's own API session, not the page's: a test may end logged
 * out, as another user ("Login as") or behind a failed step. Each call is its own: one that fails doesn't stop the next.
 * @param {String} baseURL
 * @param {Array[]} sweeps [entity, filter, keep(item) → Boolean, properties] each: the items the query finds and keep()
 *     accepts are destroyed
 * @returns {Promise<void>}
 */
export async function apiCleanUp(baseURL, sweeps) {
	const admin  = await apiSession(baseURL, credentials('admin_')),
		  errors = [];

	try {
		for (const [entity, filter, keep, properties = ['id', 'name']] of sweeps) {
			try {
				const [[, {ids}]] = await admin.call([[entity + '/query', {filter}, 'q']]),
					  [[, {list}]] = ids.length ? await admin.call([[entity + '/get', {ids, properties}, 'g']]) : [[, {list: []}]],
					  destroy = list.filter(keep).map(item => item.id);

				if (destroy.length) {
					const [[, {notDestroyed}]] = await admin.call([[entity + '/set', {destroy}, 's']]);

					expect(notDestroyed, `${entity} left behind`).toBeFalsy()
				}
			} catch (e) {
				errors.push(e)
			}
		}
	} finally {
		await admin.dispose()
	}

	if (errors.length) {
		throw errors[0]
	}
}
