<?php

declare(strict_types=1);

namespace Kornekt\Send;

/** Check Kor Send webhook signatures (Standard Webhooks). */
final class Webhooks
{
    public static function sign(string $secret, string $id, int $timestamp, string $payload): string
    {
        $key = base64_decode(str_starts_with($secret, 'whsec_') ? substr($secret, 6) : $secret);
        return 'v1,' . base64_encode(hash_hmac('sha256', "$id.$timestamp.$payload", $key, true));
    }

    /** Pass the raw body, the headers and the signing secret. Returns the decoded event or throws. */
    public static function verify(string $payload, array $headers, string $secret, int $tolerance = 300): array
    {
        $h = array_change_key_case($headers, CASE_LOWER);
        $get = fn ($k) => is_array($h[$k] ?? null) ? ($h[$k][0] ?? null) : ($h[$k] ?? null);
        [$id, $ts, $sigs] = [$get('webhook-id'), $get('webhook-timestamp'), $get('webhook-signature')];
        if (!$id || !is_numeric($ts) || !$sigs) throw new \UnexpectedValueException('Missing webhook-id, webhook-timestamp or webhook-signature header.');
        if (abs(time() - (int) $ts) > $tolerance) throw new \UnexpectedValueException('The webhook timestamp is too old or too new.');
        $want = self::sign($secret, $id, (int) $ts, $payload);
        foreach (explode(' ', $sigs) as $s) {
            if (hash_equals($want, $s)) return json_decode($payload, true, 512, JSON_THROW_ON_ERROR);
        }
        throw new \UnexpectedValueException('The webhook signature does not match.');
    }
}
