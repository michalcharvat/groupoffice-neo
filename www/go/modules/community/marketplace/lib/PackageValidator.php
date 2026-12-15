<?php

namespace go\modules\community\marketplace\lib;

/**
 * Validates a downloaded module ZIP's entry names before extraction. Pure —
 * takes the list of archive entry names and the expected module name, returns
 * an error string or null if safe. Defends against path traversal, absolute
 * paths, and multi/wrong-root archives.
 */
class PackageValidator
{
    /** The most a package may expand to on disk. A module is a few MB. */
    const MAX_EXTRACTED_BYTES = 256 * 1024 * 1024;

    /**
     * Check an opened package before extraction: its entry names (see
     * {@see validateEntries()}) and the size it expands to, so a small download
     * cannot fill the disk (a ZIP bomb).
     *
     * @param \ZipArchive $zip
     * @param string $module the expected single top-level directory
     * @param int $maxBytes
     * @return string|null null = safe; otherwise a human-readable reason
     */
    public static function validateArchive(\ZipArchive $zip, string $module, int $maxBytes = self::MAX_EXTRACTED_BYTES): ?string
    {
        $names = [];
        $bytes = 0;
        for ($i = 0; $i < $zip->numFiles; $i++) {
            $stat = $zip->statIndex($i);
            if ($stat === false || !is_string($stat['name'] ?? null)) {
                // An entry whose name cannot be read would reach the validator
                // as an empty string and pass every path check unexamined.
                return 'Downloaded file has an unreadable ZIP entry';
            }
            $names[] = $stat['name'];
            $bytes += (int) ($stat['size'] ?? 0);
            if ($bytes > $maxBytes) {
                return 'The package expands to more than ' . round($maxBytes / 1048576) . ' MB';
            }
        }
        return self::validateEntries($names, $module);
    }

    /**
     * @param array<string> $entryNames archive entry names (files and dirs)
     * @param string $module the expected single top-level directory
     * @return string|null null = safe; otherwise a human-readable reason
     */
    public static function validateEntries(array $entryNames, string $module): ?string
    {
        // Lowercase only, exactly like the server's Product::internalValidate()
        // and the download controller. Accepting uppercase here would only hide a
        // mismatch: the entry-prefix test below is case-SENSITIVE, so a package
        // built for "Chat" against a module called "chat" must be rejected, not
        // half-accepted.
        if (!preg_match('/^[a-z0-9_]+$/', $module)) {
            return 'Unsafe module name';
        }
        if (count($entryNames) === 0) {
            return 'Empty archive';
        }
        $prefix = $module . '/';
        foreach ($entryNames as $name) {
            $normalized = str_replace('\\', '/', $name);
            if ($normalized === '' ) {
                continue;
            }
            if ($normalized[0] === '/' || preg_match('#^[a-zA-Z]:#', $normalized)) {
                return 'Absolute path in archive: ' . $name;
            }
            if (strpos($normalized, '../') !== false || str_ends_with($normalized, '/..') || $normalized === '..') {
                return 'Path traversal in archive: ' . $name;
            }
            // every entry must live under {module}/
            if ($normalized !== $module && strpos($normalized, $prefix) !== 0) {
                return 'Entry "' . $name . '" is outside the expected module root "' . $module . '/". '
                    . 'A release ZIP must contain exactly one top-level folder named "' . $module . '" '
                    . '(this release\'s module name, case-sensitive) with the module files inside it. '
                    . 'Top-level entries found in this archive: ' . implode(', ', self::topLevelEntries($entryNames)) . '.';
            }
        }
        return null;
    }

    /**
     * The distinct first path segments of the archive entries — for a helpful
     * "what's actually in here vs. what we expected" error message.
     *
     * @param array<string> $entryNames
     * @return array<string>
     */
    private static function topLevelEntries(array $entryNames): array
    {
        $top = [];
        foreach ($entryNames as $name) {
            $n = ltrim(str_replace('\\', '/', $name), '/');
            if ($n === '') {
                continue;
            }
            $seg = explode('/', $n)[0];
            $top[$seg . '/'] = true;
        }
        return array_keys($top);
    }
}
