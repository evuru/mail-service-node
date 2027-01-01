<?php

declare(strict_types=1);

namespace Kornekt\Send;

/** HTTP layer shared by every client: JSON, auth, timeouts, retries, errors. Uses ext-curl. */
final class HttpClient
{
    public const SDK_VERSION = '2.0.0-beta.1';
    public const DEFAULT_BASE_URL = 'https://send.kornekt.com';
    private const RETRY_STATUS = [408, 409, 425, 429, 500, 502, 503, 504];

    public readonly string $baseUrl;
    /** @var callable|null fn(string $method, string $url, array $headers, ?string $body, float $timeout): array{int, array, string} */
    private $transport;

    /**
     * @param array{base_url?: string, timeout?: float, max_retries?: int, headers?: array<string,string>, transport?: callable} $options
     */
    public function __construct(
        public readonly string $prefix,
        private readonly string $authKind,
        private readonly string $token,
        public readonly array $options = [],
    ) {
        $this->baseUrl = rtrim($options['base_url'] ?? (getenv('KOR_SEND_BASE_URL') ?: self::DEFAULT_BASE_URL), '/');
        $this->transport = $options['transport'] ?? null;
    }

    /** @param array{query?: array, body?: mixed, headers?: array<string,string>, idempotency_key?: ?string} $opts */
    public function request(string $method, string $path, array $opts = []): mixed
    {
        $headers = ['Accept' => 'application/json', 'User-Agent' => 'kor-send-php/' . self::SDK_VERSION] + ($opts['headers'] ?? []) + ($this->options['headers'] ?? []);
        if ($this->authKind === 'bearer') $headers['Authorization'] = 'Bearer ' . $this->token;
        if ($this->authKind === 'x-api-key') $headers['X-API-KEY'] = $this->token;
        if ($this->authKind === 'device') $headers['Authorization'] = 'Device ' . $this->token;
        if (!empty($opts['idempotency_key'])) $headers['Idempotency-Key'] = $opts['idempotency_key'];
        $body = null;
        if (array_key_exists('body', $opts)) {
            $headers['Content-Type'] = 'application/json';
            $body = json_encode($opts['body'], JSON_THROW_ON_ERROR | JSON_UNESCAPED_SLASHES);
        }
        $url = $this->baseUrl . $this->prefix . $path;
        $query = array_filter($opts['query'] ?? [], fn ($v) => $v !== null);
        if ($query) $url .= '?' . http_build_query(array_map(fn ($v) => is_bool($v) ? ($v ? 'true' : 'false') : $v, $query));
        $canRetry = in_array($method, ['GET', 'HEAD', 'DELETE', 'PUT'], true) || !empty($opts['idempotency_key']);
        $retries = $canRetry ? ($this->options['max_retries'] ?? 2) : 0;
        for ($attempt = 0; ; $attempt++) {
            try {
                [$status, $respHeaders, $raw] = $this->send($method, $url, $headers, $body);
            } catch (\RuntimeException $e) {
                if ($attempt < $retries) { usleep($this->backoff($attempt)); continue; }
                throw new KorSendException(null, 'network_error', $e->getMessage());
            }
            $parsed = self::parse($raw, $respHeaders);
            if ($status >= 200 && $status < 300) return $parsed;
            $retryable = in_array($status, self::RETRY_STATUS, true) && ($status !== 409 || (is_array($parsed) && ($parsed['name'] ?? null) === 'concurrent_idempotent_requests'));
            if ($retryable && $attempt < $retries) {
                $ra = $respHeaders['retry-after'] ?? null;
                usleep(is_numeric($ra) ? (int) (min(60, (float) $ra) * 1_000_000) : $this->backoff($attempt));
                continue;
            }
            throw KorSendException::fromResponse($status, $parsed);
        }
    }

    /** Walks every page of a v2 list. */
    public function paginate(string $path, array $query = [], string $cursor = 'id'): \Generator
    {
        $query = ['limit' => 100] + $query;
        while (true) {
            $page = $this->request('GET', $path, ['query' => $query]);
            $items = $page['data'] ?? [];
            yield from $items;
            if (empty($page['has_more']) || !$items) return;
            $query['after'] = end($items)[$cursor] ?? null;
            if ($query['after'] === null) return;
        }
    }

    public static function parse(string $raw, array $headers): mixed
    {
        if ($raw === '') return null;
        if (str_contains($headers['content-type'] ?? '', 'json')) {
            $v = json_decode($raw, true);
            return json_last_error() === JSON_ERROR_NONE ? $v : $raw;
        }
        return $raw;
    }

    private function backoff(int $attempt): int
    {
        return (int) (min(8, 0.5 * 2 ** $attempt) * (0.75 + mt_rand() / mt_getrandmax() * 0.5) * 1_000_000);
    }

    /** @return array{int, array<string,string>, string} */
    private function send(string $method, string $url, array $headers, ?string $body): array
    {
        $timeout = (float) ($this->options['timeout'] ?? 30);
        if ($this->transport) return ($this->transport)($method, $url, $headers, $body, $timeout);
        $ch = curl_init($url);
        $respHeaders = [];
        curl_setopt_array($ch, [
            CURLOPT_CUSTOMREQUEST => $method,
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_TIMEOUT_MS => (int) ($timeout * 1000),
            CURLOPT_HTTPHEADER => array_map(fn ($k, $v) => "$k: $v", array_keys($headers), $headers),
            CURLOPT_HEADERFUNCTION => function ($ch, $line) use (&$respHeaders) {
                if (str_contains($line, ':')) { [$k, $v] = explode(':', $line, 2); $respHeaders[strtolower(trim($k))] = trim($v); }
                return strlen($line);
            },
        ]);
        if ($body !== null) curl_setopt($ch, CURLOPT_POSTFIELDS, $body);
        $raw = curl_exec($ch);
        if ($raw === false) { $err = curl_error($ch); throw new \RuntimeException("Could not reach {$this->baseUrl}: $err"); }
        return [curl_getinfo($ch, CURLINFO_RESPONSE_CODE), $respHeaders, $raw];
    }
}
