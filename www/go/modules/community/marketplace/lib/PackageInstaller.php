<?php

namespace go\modules\community\marketplace\lib;

/**
 * Puts an extracted module package in place: one download per module at a
 * time, and the module that was there is kept until the new one is in place.
 * Pure filesystem code, no GO app context.
 */
final class PackageInstaller
{
    /**
     * Take the download lock of a module.
     *
     * @param string $packageDir
     * @param string $module
     * @return resource|null null when another download of the module holds it
     */
    public static function lock(string $packageDir, string $module)
    {
        $lock = @fopen(self::lockPath($packageDir, $module), 'c');
        if ($lock === false) {
            return null;
        }
        if (!flock($lock, LOCK_EX | LOCK_NB)) {
            fclose($lock);
            return null;
        }
        return $lock;
    }

    /**
     * Release a lock taken with {@see lock()}. The lock file stays: a download
     * that opened it meanwhile would lock the removed file while the next one
     * creates and locks a new file, and both would run at once.
     *
     * @param resource $lock
     * @return void
     */
    public static function unlock($lock): void
    {
        flock($lock, LOCK_UN);
        fclose($lock);
    }

    private static function lockPath(string $packageDir, string $module): string
    {
        return $packageDir . '/.marketplace_' . $module . '.lock';
    }

    /**
     * Move {$extractDir}/{$module} to {$packageDir}/{$module}. A module that is
     * already there is renamed to a backup first and restored when the move fails.
     *
     * @param string $extractDir
     * @param string $packageDir
     * @param string $module
     * @return string|null the backup of the replaced module, for the caller to remove
     * @throws \RuntimeException when the new module is not in place; the old one is then untouched or restored
     */
    public static function swap(string $extractDir, string $packageDir, string $module): ?string
    {
        // Checked before the backup, so a refused package leaves the installed
        // module in place. validateEntries() lets through an archive whose only
        // entry is a FILE named exactly {module}.
        if (!is_dir($extractDir . '/' . $module)) {
            throw new \RuntimeException('The package does not contain a "' . $module . '" folder');
        }
        $moduleDir = $packageDir . '/' . $module;
        $backup = null;
        if (is_dir($moduleDir)) {
            $backup = $packageDir . '/.' . $module . '.bak-' . time();
            if (!rename($moduleDir, $backup)) {
                throw new \RuntimeException('Could not back up existing module');
            }
        }
        if (!self::rename($extractDir . '/' . $module, $moduleDir)) {
            // Restore the backup; if THAT also fails the module dir is missing:
            // name the surviving backup for manual recovery.
            if ($backup && !self::rename($backup, $moduleDir)) {
                throw new \RuntimeException('CRITICAL: module "' . $module . '" directory is missing and automatic restore failed. Recover it manually from: ' . $backup);
            }
            throw new \RuntimeException('Could not move new module into place' . ($backup ? ' (previous version restored)' : ''));
        }
        return $backup;
    }

    /**
     * rename() that reports failure as false also where an error handler turns
     * its warning into an exception (GO does), so the backup is still restored.
     */
    private static function rename(string $from, string $to): bool
    {
        try {
            return rename($from, $to);
        } catch (\Throwable $e) {
            return false;
        }
    }
}
