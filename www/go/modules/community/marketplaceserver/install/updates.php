<?php

// The marketplace server's schema is defined in install.sql.
$updates = [];

// RateLimiter counts attempts per bucket inside a sliding window
// (`WHERE ip = ? AND createdAt >= ?`, same for email), which the single-column
// keys could not serve: the email lookup had no index at all and scanned the
// table on every registration/login attempt. Composite keys cover both; the
// lone createdAt key stays for prune()'s range delete.
$updates["202609211200"][] = "ALTER TABLE `marketplaceserver_reg_attempt` "
    . "DROP KEY `ip`, "
    . "ADD KEY `ip` (`ip`,`createdAt`), "
    . "ADD KEY `email` (`email`,`createdAt`)";

// Was: delete the module's trustedProxies setting (replaced by $config['trustedProxies']).
// That change was never released and is reverted: the setting is admin-editable again,
// and running the delete would wipe the admin's value on a 6.8 -> neo upgrade. The key
// stays because dev databases already recorded it as run.
$updates["202612150300"][] = function () {
};
