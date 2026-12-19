<?php

namespace go\core\controller;

use go\core\Controller;
use go\core\exception\Forbidden;
use go\core\jmap\exception\InvalidArguments;
use go\core\model\Module;
use go\core\webclient\Neo;
use go\core\webclient\neo\ClientState;
use go\core\webclient\neo\ViewLayout;
use go\core\webclient\OpenModules;
use go\core\webclient\Webclient as WebclientChooser;

/**
 * The user's choice between the neo and the classic webclient (docs/neo-switch.md, D2)
 */
class Webclient extends Controller {

	/**
	 * Remember the webclient for this browser (cookie GO_WEBCLIENT)
	 *
	 * Refused when $config['webclientSwitch'] is false.
	 *
	 * @apiPermission Module access: any logged-in user may choose the client of their own browser; it only sets a cookie for this browser, the classic and the neo client check permissions themselves.
	 * @param array $params ['client' => 'neo' | 'classic']
	 * @return array ['client' => string]
	 * @throws Forbidden
	 * @throws InvalidArguments
	 */
	public function setPreference(array $params): array
	{
		if (!WebclientChooser::switchAllowed()) {
			throw new Forbidden("Switching the webclient is disabled");
		}

		$client = $params['client'] ?? null;
		if ($client !== WebclientChooser::NEO && $client !== WebclientChooser::CLASSIC) {
			throw new InvalidArguments("'client' must be 'neo' or 'classic'");
		}

		WebclientChooser::setPreference($client);

		return ['client' => $client];
	}

	/**
	 * Modules of the logged-in user with a main panel in the classic client, which the neo
	 * apps menu opens there (docs/neo-switch.md, D3)
	 *
	 * @apiPermission Module access: lists only enabled modules the user may read (module ACL), with their title and classic route; the classic client checks permissions again when one opens.
	 * @apiReadOnly
	 * @return array ['list' => [['package' => ?string, 'name' => string, 'title' => string, 'route' => string], ...]]
	 */
	public function classicApps(): array
	{
		return ['list' => Neo::get()->classicApps()];
	}

	/**
	 * Store the logged-in user's last open modules (the module tabs), which the classic and the
	 * neo client open at the next login. The session returns them in 'state' ('open-modules').
	 *
	 * @apiPermission Module access: any logged-in user may store the open modules of their own account; only go_state 'open-modules' of the current user is written, the names are validated and their number limited, and both clients show only modules the user may access.
	 * @param array $params ['modules' => string[]]
	 * @return array ['modules' => string[]]
	 * @throws InvalidArguments
	 */
	public function saveOpenModules(array $params): array
	{
		$modules = OpenModules::validate($params['modules'] ?? null);
		OpenModules::save($modules);

		return ['modules' => $modules];
	}

	/**
	 * Component state of the logged-in user's neo client (grid columns, panel sizes, ...) and the installed
	 * modules; the client reads it with the session (src/jmap/Client.mjs) into session.neoState (src/State.mjs)
	 * and session.installedModules (ModuleRegistry.isInstalled())
	 *
	 * installedModules lists every installed module, also those the user has no right in: the classic client
	 * loads the scripts of every installed module for everyone (go.Modules.isInstalled()), so neo may use a
	 * module's library, e.g. sf/editorjs.
	 *
	 * viewLayouts are the layouts of neo views set for everyone (src/ViewLayout.mjs): names of hidden cards and fields
	 * and the card order, applied by every client.
	 *
	 * @apiPermission Module access: any logged-in user may read the client state of their own account; only rows of the current user in neo_state are read. installedModules gives only the names of the installed modules, no rights or settings, as the classic client does to everyone. viewLayouts hold only card and field names that every user's client must apply, no data.
	 * @apiReadOnly
	 * @return array ['state' => [name => string], 'installedModules' => string[] "go:<package>:<name>", 'viewLayouts' => [viewKey => layout]]
	 */
	public function getState(): array
	{
		return [
			'state' => (object) ClientState::get(go()->getAuthState()->getUserId()),
			'installedModules' => array_map(
				fn(Module $module) => 'go:' . ($module->package ?? 'legacy') . ':' . $module->name,
				Module::getInstalled()
			),
			'viewLayouts' => (object) ViewLayout::getAll()
		];
	}

	/**
	 * Store component state of the logged-in user's neo client (grid columns, panel sizes, ...), which
	 * getState() returns
	 *
	 * @apiPermission Module access: any logged-in user may store the client state of their own account; only rows of the current user in neo_state are written or removed, names and value sizes are validated and their number limited, and the server never interprets the values.
	 * @param array $params ['state' => [name => string|null], 'reset' => bool] reset removes all state first
	 * @return array ['state' => [name => string|null]]
	 * @throws InvalidArguments
	 */
	public function saveState(array $params): array
	{
		$values = ClientState::validate($params['state'] ?? null);
		$reset = $params['reset'] ?? false;
		if (!is_bool($reset)) {
			throw new InvalidArguments("'reset' must be true or false");
		}
		$userId = go()->getAuthState()->getUserId();

		if ($reset) {
			ClientState::reset($userId);
		}
		ClientState::save($userId, $values);

		return ['state' => $values];
	}

	/**
	 * Store the layout of a neo view for everyone (hidden and ordered cards, hidden fields), which getState() returns
	 * to every user; an empty or null layout restores the view's default
	 *
	 * @apiPermission Checked in ViewLayout::save(): admins, and users with the manage right on the module the view belongs to (GO.<package>.<module>.*); a view of no module only admins.
	 * @param array $params ['viewKey' => string, 'layout' => ['order' => string[], 'hidden' => string[], 'hiddenFields' => string[]]|null]
	 * @return array ['viewKey' => string, 'layout' => array|null]
	 * @throws Forbidden
	 * @throws InvalidArguments
	 */
	public function saveViewLayout(array $params): array
	{
		$viewKey = ViewLayout::validateViewKey($params['viewKey'] ?? null);
		// an explicit null resets; a missing layout is an error, not a reset
		if (!array_key_exists('layout', $params)) {
			throw new InvalidArguments("'layout' is required, null restores the default");
		}
		$layout = $params['layout'] === null ? null : ViewLayout::validate($params['layout']);
		ViewLayout::save($viewKey, $layout);

		return ['viewKey' => $viewKey, 'layout' => $layout ?: null];
	}
}
