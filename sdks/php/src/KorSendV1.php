<?php

declare(strict_types=1);

namespace Kornekt\Send;

use Kornekt\Send\Generated\KorSendV1Resources;

/** API v1, frozen: it never changes. Uses the app's v1 key (X-API-KEY). */
final class KorSendV1
{
    use KorSendV1Resources;

    public const API_VERSION = 'v1';
    public readonly HttpClient $http;

    public function __construct(string $appKey, array $options = [])
    {
        if ($appKey === '') throw new \InvalidArgumentException('Missing v1 app key.');
        $this->http = new HttpClient('/v1', 'x-api-key', $appKey, $options);
        $this->initResources();
    }
}
