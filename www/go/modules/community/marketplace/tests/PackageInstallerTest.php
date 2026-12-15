<?php

namespace go\modules\community\marketplace\tests;

use go\modules\community\marketplace\lib\PackageInstaller;
use PHPUnit\Framework\TestCase;

final class PackageInstallerTest extends TestCase
{
    private string $dir;

    protected function setUp(): void
    {
        $this->dir = sys_get_temp_dir() . '/mp_installer_' . uniqid();
        mkdir($this->dir . '/package/chat', 0777, true);
        file_put_contents($this->dir . '/package/chat/Module.php', 'old');
        mkdir($this->dir . '/extract');
    }

    protected function tearDown(): void
    {
        exec('rm -rf ' . escapeshellarg($this->dir));
    }

    public function testSwapReplacesModuleAndReturnsBackup(): void
    {
        mkdir($this->dir . '/extract/chat');
        file_put_contents($this->dir . '/extract/chat/Module.php', 'new');

        $backup = PackageInstaller::swap($this->dir . '/extract', $this->dir . '/package', 'chat');

        $this->assertSame('new', file_get_contents($this->dir . '/package/chat/Module.php'));
        $this->assertSame('old', file_get_contents($backup . '/Module.php'));
    }

    /**
     * A package whose "chat" entry is a file, not a folder, is refused and the
     * installed module stays where it was.
     */
    public function testSwapWithoutModuleFolderKeepsInstalledModule(): void
    {
        file_put_contents($this->dir . '/extract/chat', 'a file');

        try {
            PackageInstaller::swap($this->dir . '/extract', $this->dir . '/package', 'chat');
            $this->fail('A package without a module folder was installed');
        } catch (\RuntimeException $e) {
        }

        $this->assertSame('old', @file_get_contents($this->dir . '/package/chat/Module.php'), 'the installed module was not restored');
    }

    public function testLockIsExclusive(): void
    {
        $lock = PackageInstaller::lock($this->dir . '/package', 'chat');
        $this->assertNotNull($lock);
        $this->assertNull(PackageInstaller::lock($this->dir . '/package', 'chat'));
        PackageInstaller::unlock($lock);
        $this->assertNotNull(PackageInstaller::lock($this->dir . '/package', 'chat'));
    }

    /**
     * B opened the lock file and waits to lock it while A finishes. If A then
     * removed the file, C would create and lock a new one while B holds the
     * old one: two downloads of one module at the same time.
     */
    public function testUnlockKeepsLockFileForWaitingDownload(): void
    {
        $package = $this->dir . '/package';
        $a = PackageInstaller::lock($package, 'chat');
        $b = fopen($package . '/.marketplace_chat.lock', 'c');

        PackageInstaller::unlock($a);
        $this->assertTrue(flock($b, LOCK_EX | LOCK_NB));

        $this->assertNull(PackageInstaller::lock($package, 'chat'), 'a second download got the lock while another one holds it');
        flock($b, LOCK_UN);
        fclose($b);
    }

    /**
     * When the new module cannot be moved into place the old one comes back,
     * also when the failing rename() throws (GO turns warnings into exceptions).
     */
    public function testFailedMoveRestoresInstalledModule(): void
    {
        mkdir($this->dir . '/extract/chat');
        file_put_contents($this->dir . '/extract/chat/Module.php', 'new');
        chmod($this->dir . '/extract', 0555);   // the new module cannot be moved out
        set_error_handler(function (int $no, string $msg) { throw new \ErrorException($msg, 0, $no); });
        try {
            PackageInstaller::swap($this->dir . '/extract', $this->dir . '/package', 'chat');
            $this->fail('The swap succeeded');
        } catch (\RuntimeException $e) {
            $this->assertStringContainsString('previous version restored', $e->getMessage());
        } finally {
            restore_error_handler();
            chmod($this->dir . '/extract', 0755);
        }

        $this->assertSame('old', file_get_contents($this->dir . '/package/chat/Module.php'));
    }
}
