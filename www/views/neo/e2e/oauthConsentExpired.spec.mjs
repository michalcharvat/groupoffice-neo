import {expect, login, test} from './neuralLink.mjs';

// api/oauth.php sends the user to "?oauthConsent=1" to approve an application (GO.view.OAuthConsentDialog). Opened
// without a pending request (an old link, the request already decided), the server answers 404: the user is told to
// connect the application again, no consent dialog opens and the address loses the query.
test('a consent link without a pending request says it expired, no dialog', async ({page, baseURL}) => {
	await login(page);
	await expect(page.locator('.go-header-avatar')).toBeVisible({timeout: 30000});

	await page.goto(new URL('?oauthConsent=1', baseURL).href);

	await expect(page.locator('.neo-toast').filter({hasText: 'The authorization request expired. Please connect the application again.'}))
		.toHaveCount(1, {timeout: 30000});
	await expect(page.locator('.go-header-avatar')).toBeVisible();
	await expect(page.locator('.go-oauth-consent-dialog')).toHaveCount(0);
	await expect(page).toHaveURL(url => !url.searchParams.has('oauthConsent'))
});
