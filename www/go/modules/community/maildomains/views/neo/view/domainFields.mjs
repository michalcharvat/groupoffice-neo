import {nameHeaderHtml} from '../../../../../../../views/neo/src/detail/cells.mjs';
import {domainStatusHtml, loadPrincipalNames, principalName, quotaRenderer, t, usageRenderer} from './util.mjs';

/**
 * @summary The fields of the domain detail (ModuleRegistry `detailFields` MailDomain), placed by DomainDetail's
 * field card and the layout. GOUI header: status, domain, description; owner and quotas.
 * @module GO.community.maildomains.view.domainFields
 */
export default [{
    key  : 'domain',
    label: () => t('Domain'),
    cell : false,
    value: d => ({html: nameHeaderHtml({
        avatar  : domainStatusHtml(d),
        title   : d.domain,
        subtitle: d.description || null
    })})
}, {
    key  : 'userId',
    label: () => t('User'),
    // the owner's name may not be known yet
    value: async d => {
        await loadPrincipalNames([d.userId]);
        return principalName(d.userId) || t('Not found')
    }
}, {
    key  : 'totalQuota',
    label: () => t('Quota'),
    value: d => quotaRenderer({value: d.totalQuota})
}, {
    key  : 'sumUsedQuota',
    label: () => t('Used quota'),
    value: d => usageRenderer({value: d.sumUsedQuota})
}];
