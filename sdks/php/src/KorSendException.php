<?php

declare(strict_types=1);

namespace Kornekt\Send;

/** An API error. $name is machine-readable, such as validation_error or restricted_api_key. */
final class KorSendException extends \RuntimeException
{
    private const NAMES = [400 => 'bad_request', 401 => 'unauthorized', 403 => 'forbidden', 404 => 'not_found', 409 => 'conflict',
        413 => 'payload_too_large', 422 => 'validation_error', 429 => 'rate_limit_exceeded', 500 => 'internal_server_error',
        502 => 'bad_gateway', 503 => 'service_unavailable', 504 => 'gateway_timeout'];

    public function __construct(public readonly ?int $statusCode, public readonly string $name, string $message, public readonly array $details = [])
    {
        parent::__construct($message, $statusCode ?? 0);
    }

    public static function fromResponse(int $status, mixed $body): self
    {
        $fallback = self::NAMES[$status] ?? ($status >= 500 ? 'internal_server_error' : 'api_error');
        if (is_array($body)) {
            if (is_string($body['name'] ?? null) && is_string($body['message'] ?? null)) {
                $details = array_diff_key($body, ['statusCode' => 1, 'name' => 1, 'message' => 1]);
                return new self($status, $body['name'], $body['message'], $details);
            }
            if (is_string($body['error'] ?? null)) return new self($status, $fallback, $body['error'], array_diff_key($body, ['error' => 1]));
        }
        $text = is_string($body) && trim($body) !== '' ? substr(trim($body), 0, 500) : "Request failed with status $status";
        return new self($status, $fallback, $text);
    }
}
