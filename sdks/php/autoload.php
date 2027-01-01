<?php
// For use without Composer: require 'path/to/kor-send-php/autoload.php';
spl_autoload_register(function (string $class): void {
    if (!str_starts_with($class, 'Kornekt\\Send\\')) return;
    $file = __DIR__ . '/src/' . str_replace('\\', '/', substr($class, strlen('Kornekt\\Send\\'))) . '.php';
    if (is_file($file)) require $file;
});
