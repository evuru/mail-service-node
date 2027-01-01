<?php
// Plain PHP test runner (no PHPUnit needed): php tests/run.php
declare(strict_types=1);
require __DIR__ . '/../autoload.php';

use Kornekt\Send\{KorSend, KorSendV1, KorSendDevice, KorSendAccount, KorSendException, Webhooks};

$failed = 0; $passed = 0;
function check(bool $ok, string $what): void { global $failed, $passed; if ($ok) { $passed++; } else { $failed++; fwrite(STDERR, "FAIL: $what\n"); } }

/** A fake transport: records calls and answers from a queue (the last answer repeats). */
function fake(array ...$replies): array {
    $state = new ArrayObject(['calls' => [], 'replies' => $replies ?: [[200, ['object' => 'list', 'data' => [], 'has_more' => false]]]]);
    $fn = function ($method, $url, $headers, $body, $timeout) use ($state) {
        $calls = $state['calls']; $calls[] = compact('method', 'url', 'headers', 'body'); $state['calls'] = $calls;
        $r = $state['replies'];
        [$status, $payload] = count($r) > 1 ? array_shift($r) : $r[0];
        $state['replies'] = $r;
        return [$status, ['content-type' => is_string($payload) ? 'text/plain' : 'application/json', 'retry-after' => '0'], is_string($payload) ? $payload : json_encode($payload)];
    };
    return [$fn, $state];
}
$o = fn ($t) => ['base_url' => 'https://api.test', 'transport' => $t];

// send
[$t, $s] = fake([200, ['id' => 'em_1']]);
$r = (new KorSend('ks_live_x', $o($t)))->emails->send(['to' => 'a@b.test'], ['idempotency_key' => 'o1']);
$c = $s['calls'][0];
check($r === ['id' => 'em_1'], 'send result');
check($c['method'] === 'POST' && $c['url'] === 'https://api.test/v2/emails', 'send route');
check($c['headers']['Authorization'] === 'Bearer ks_live_x' && $c['headers']['Idempotency-Key'] === 'o1', 'send headers');

// errors
[$t] = fake([401, ['statusCode' => 401, 'name' => 'restricted_api_key', 'message' => 'only send']]);
try { (new KorSend('k', $o($t)))->domains->list(); check(false, 'should throw'); }
catch (KorSendException $e) { check($e->name === 'restricted_api_key' && $e->statusCode === 401, 'v2 error'); }
[$t, $s] = fake([401, ['error' => 'Invalid API key']]);
try { (new KorSendV1('uuid', $o($t)))->send(['template_slug' => 'w']); check(false, 'should throw'); }
catch (KorSendException $e) { check($e->name === 'unauthorized' && $e->getMessage() === 'Invalid API key' && $s['calls'][0]['headers']['X-API-KEY'] === 'uuid', 'v1 error'); }

// retries: reads retry, plain sends do not
[$t, $s] = fake([503, 'busy'], [200, ['object' => 'list', 'data' => [], 'has_more' => false]]);
(new KorSend('k', $o($t)))->contacts->list();
check(count($s['calls']) === 2, 'read retried');
[$t, $s] = fake([503, 'busy']);
try { (new KorSend('k', $o($t)))->emails->send(['to' => 'a@b.test']); } catch (KorSendException) {}
check(count($s['calls']) === 1, 'send not retried');

// pagination + batch header + empty body is an object
[$t, $s] = fake([200, ['object' => 'list', 'has_more' => true, 'data' => [['id' => 'c2']]]], [200, ['object' => 'list', 'has_more' => false, 'data' => [['id' => 'c1']]]]);
$ids = array_map(fn ($x) => $x['id'], iterator_to_array((new KorSend('k', $o($t)))->contacts->listAll(['segment_id' => 's1']), false));
check($ids === ['c2', 'c1'] && str_contains($s['calls'][1]['url'], 'after=c2'), 'listAll');
[$t, $s] = fake([200, ['data' => []]]);
$ks = new KorSend('k', $o($t));
$ks->emails->batch([['to' => 'a@b.test']], ['validation' => 'permissive']);
check($s['calls'][0]['headers']['x-batch-validation'] === 'permissive', 'batch header');
$ks->templates->publish('t1');
check($s['calls'][1]['body'] === '{}', 'optional body is {}');

// versions, extend, switching
[$t, $s] = fake([200, ['_id' => 'a1', 'api_key' => 'a1-key']], [200, ['id' => 'em']]);
$ks = new KorSend('uuid', $o($t));
check(KorSend::API_VERSION === 'v2' && $ks->keyType() === 'v1_app_key' && $ks->v1() instanceof KorSendV1, 'versions');
$ks->extend('reports', fn ($http) => $http);
check($ks->reports === $ks->http, 'extend');
$acc = new KorSendAccount('jwt', $o($t));
$app = $acc->switchApp('a1');
$app->emails->send(['to' => 'x@y.test']);
check($acc->activeAppId() === 'a1' && $s['calls'][1]['headers']['Authorization'] === 'Bearer a1-key', 'switchApp');

// webhooks
$secret = 'whsec_' . base64_encode('0123456789abcdef');
$body = '{"type":"email.sent"}'; $ts = time();
$h = ['Webhook-Id' => 'e1', 'Webhook-Timestamp' => (string) $ts, 'Webhook-Signature' => Webhooks::sign($secret, 'e1', $ts, $body)];
check(Webhooks::verify($body, $h, $secret)['type'] === 'email.sent', 'webhook ok');
try { Webhooks::verify($body . ' ', $h, $secret); check(false, 'tamper'); } catch (\UnexpectedValueException) { check(true, 'tamper'); }

// every method in the shared spec
$spec = json_decode(file_get_contents(__DIR__ . '/../../spec/kor-send.sdk.json'), true);
$make = ['v2' => fn ($t) => new KorSend('k', $o($t)), 'v1' => fn ($t) => new KorSendV1('k', $o($t)),
    'device' => fn ($t) => new KorSendDevice('d', $o($t)), 'account' => fn ($t) => new KorSendAccount('t', $o($t))];
$n = 0;
foreach ($spec['clients'] as $key => $cl) {
    foreach ($cl['resources'] as $r) {
        foreach ($r['methods'] as $m) {
            [$t, $s] = fake();
            $client = $make[$key]($t);
            $target = $r['name'] ? $client->{$r['name']} : $client;
            preg_match_all('/\{(\w+)\}/', $m['path'], $mm);
            $args = array_map(fn ($p) => $p === 'version' ? 3 : "p-$p", $mm[1]);
            if (!empty($m['body'])) $args[] = [];
            $out = $target->{$m['name']}(...$args);
            if (!empty($m['paginate'])) iterator_to_array($out);
            $want = 'https://api.test' . $cl['prefix'] . preg_replace_callback('/\{(\w+)\}/', fn ($x) => $x[1] === 'version' ? '3' : "p-{$x[1]}", $m['path']);
            $call = $s['calls'][0];
            check($call['method'] === $m['http'] && explode('?', $call['url'])[0] === $want, "$key {$r['name']}.{$m['name']}");
            $n++;
        }
    }
}
check($n === 161, "spec count $n");
echo "$passed passed, $failed failed\n";
exit($failed ? 1 : 0);
