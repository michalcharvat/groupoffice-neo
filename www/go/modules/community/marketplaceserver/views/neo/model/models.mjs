import Model from '../../../../../../../views/neo/node_modules/neo.mjs/src/data/Model.mjs';

/**
 * @summary A row model of a marketplace server entity: the id as a String and the other fields as they come
 * (dates as the server's text, relations as objects).
 * @param {String} name class name below GO.community.marketplaceserver.model
 * @param {String[]} fields the store properties and relation names
 * @returns {Neo.data.Model}
 */
function rowModel(name, fields) {
    class RowModel extends Model {
        static config = {
            className  : 'GO.community.marketplaceserver.model.' + name,
            keyProperty: 'id',
            fields     : [{name: 'id', type: 'String'}, ...fields.map(field => ({name: field}))]
        }
    }

    return Neo.setupClass(RowModel)
}

/**
 * Products tab (classic ProductGrid store fields)
 * @type {Neo.data.Model}
 */
export const ProductModel = rowModel('Product', ['type', 'moduleName', 'title', 'description', 'price', 'currency',
    'active', 'availableUntil', 'sortOrder', 'permissionLevel']);

/**
 * Releases tab and the product dialog's release list (classic ReleaseGrid store fields + the product relation)
 * @type {Neo.data.Model}
 */
export const ReleaseModel = rowModel('Release', ['productId', 'product', 'moduleName', 'version', 'goVersion',
    'publishedAt', 'active', 'permissionLevel']);

/**
 * Customers tab and the Entitlements customer list (classic CustomerGrid store fields + the user relation)
 * @type {Neo.data.Model}
 */
export const CustomerModel = rowModel('Customer', ['userId', 'user', 'displayName', 'companyName', 'verifiedAt',
    'enabled', 'stripeCustomerId', 'createdAt', 'permissionLevel']);

/**
 * Licenses of a customer (classic EntitlementGrid store fields + the product relation)
 * @type {Neo.data.Model}
 */
export const EntitlementModel = rowModel('Entitlement', ['customerId', 'productId', 'product', 'expiresAt',
    'revokedAt', 'source', 'stripeSubscriptionId', 'permissionLevel']);

/**
 * Activity tab (classic ActivityGrid store fields + the customer and product relations)
 * @type {Neo.data.Model}
 */
export const ActivityModel = rowModel('Activity', ['createdAt', 'type', 'customerId', 'customer', 'productId',
    'product', 'moduleName', 'version', 'hostname', 'amount', 'currency', 'ref', 'ip']);
