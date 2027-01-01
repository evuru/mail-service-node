# Kor Send for PHP

```php
use Kornekt\Send\KorSend;
use Kornekt\Send\KorSendException;

$ks = new KorSend('ks_live_...');
try {
    $ks->emails->send(['from' => 'Acme <hello@acme.com>', 'to' => 'ada@example.com',
        'subject' => 'Welcome', 'html' => '<p>Hi</p>'], ['idempotency_key' => 'welcome-ada']);
} catch (KorSendException $e) {
    echo $e->statusCode, ' ', $e->name, ' ', $e->getMessage();
}
foreach ($ks->contacts->listAll() as $contact) { echo $contact['email']; }
```

PHP 8.1+ with ext-curl. Composer (PSR-4) or `require 'autoload.php'`. `$ks->v1()` is the frozen
v1 client, `KorSendAccount::login()->switchApp($id)` switches apps, `Webhooks::verify()` checks
signatures. Every call is listed in ../docs/COVERAGE.md.
