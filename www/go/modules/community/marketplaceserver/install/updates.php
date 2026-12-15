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

// The module's own trustedProxies setting (exact IPs only) is replaced by the
// core's $config['trustedProxies'] (ranges allowed). config.php can't be written
// from here, so a value that was set is named for the admin to move.
$updates["202612150300"][] = function () {
    $moduleId = go()->getDbConnection()->selectSingleValue('id')->from('core_module')
        ->where(['package' => 'community', 'name' => 'marketplaceserver'])->single();
    $where = ['moduleId' => $moduleId, 'name' => 'trustedProxies'];
    $value = trim((string) go()->getDbConnection()->selectSingleValue('value')->from('core_setting')->where($where)->single());
    if ($value !== '') {
        echo "marketplaceserver: the trusted proxies setting was removed. Add them to \$config['trustedProxies'] in config.php: "
            . var_export(array_values(array_filter(array_map('trim', explode(',', $value)))), true) . "\n";
    }
    go()->getDbConnection()->delete('core_setting', $where)->execute();
};
