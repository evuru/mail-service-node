<?php
// Live test of the PHP SDK against a running server: php live.php '<json>'
declare(strict_types=1);
require __DIR__ . '/../../php/autoload.php';
use Kornekt\Send\{KorSend, KorSendAccount, KorSendException};

$cfg = json_decode($argv[1], true); $o = ['base_url' => $cfg['base_url'], 'max_retries' => 0]; $tag = bin2hex(random_bytes(3));
$ok = function (bool $c, string $w) { if (!$c) { fwrite(STDERR, "FAIL $w\n"); exit(1); } };
$ks = new KorSend($cfg['key'], $o);
$p = ['from' => 'receipts@acme.test', 'to' => "php-$tag@example.com", 'subject' => 'Hi', 'text' => 'hi'];
$a = $ks->emails->send($p, ['idempotency_key' => "php-$tag"]); $b = $ks->emails->send($p, ['idempotency_key' => "php-$tag"]);
$ok($a['id'] === $b['id'], 'idempotency');
for ($i = 0; $i < 30 && $ks->emails->get($a['id'])['last_event'] !== 'sent'; $i++) usleep(300_000);
$ok($ks->emails->get($a['id'])['last_event'] === 'sent', 'sent');
$key = $ks->apiKeys->create(['name' => "php $tag", 'permission' => 'sending_access']);
$sender = new KorSend($key['token'], $o);
$sender->emails->send($p);
try { $sender->domains->list(); $ok(false, 'restricted'); } catch (KorSendException $e) { $ok($e->name === 'restricted_api_key', 'restricted name'); }
$ks->apiKeys->remove($key['id']);
$c = $ks->contacts->create(['email' => "php-$tag@example.com", 'first_name' => 'Php']);
$ok($ks->contacts->get($c['email'])['first_name'] === 'Php', 'contact get');
$found = false; foreach ($ks->contacts->listAll() as $x) { if ($x['id'] === $c['id']) $found = true; }
$ok($found, 'listAll');
$ks->contacts->remove($c['id']);
$t = $ks->templates->create(['name' => "php $tag", 'subject' => 'S', 'html' => '<p>{{x}}</p>']);
$ks->templates->publish($t['id']);
$ok(str_contains($ks->templates->render($t['id'], ['variables' => ['x' => 42]])['html'], '42'), 'render');
$ks->templates->remove($t['id']);
$ks->v1()->send(['template_slug' => 'welcome', 'recipient' => "php1-$tag@example.com", 'data' => ['name' => 'Php']]);
$acc = KorSendAccount::login($cfg['email'], $cfg['password'], $o);
$app = $acc->apps->create(['app_name' => "php $tag"]);
$client = $acc->switchApp($app['_id']);
$ok($acc->activeAppId() === $app['_id'], 'switch');
$client->segments->create(['name' => 'php seg']);
$acc->apps->remove($app['_id']);
echo "php live: ok\n";
