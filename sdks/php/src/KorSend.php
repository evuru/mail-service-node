<?php

declare(strict_types=1);

namespace Kornekt\Send;

use Kornekt\Send\Generated\KorSendResources;

/**
 * API v2 client.
 *
 *   $ks = new KorSend('ks_live_...');
 *   $ks->emails->send(['from' => 'Acme <hi@acme.com>', 'to' => 'ada@example.com', 'subject' => 'Hi', 'html' => '<p>Hi</p>']);
 *
 * Errors throw KorSendException. A sending_access key can only call emails->send/batch and
 * messages->send/batch. $ks->v1() is the frozen v1 API with the same key.
 */
final class KorSend
{
    use KorSendResources;

    public const API_VERSION = 'v2';
    public readonly HttpClient $http;
    private readonly string $key;
    /** @var array<string, object> */
    private array $plugins = [];

    public function __construct(?string $apiKey = null, array $options = [])
    {
        $key = $apiKey ?: (getenv('KOR_SEND_API_KEY') ?: null);
        if (!$key) throw new \InvalidArgumentException('Missing API key. Pass it to new KorSend($key) or set KOR_SEND_API_KEY.');
        $this->key = $key;
        $this->http = new HttpClient('/' . self::API_VERSION, 'bearer', $key, $options);
        $this->initResources();
    }

    /** 'v2_key' for ks_live_ keys, 'v1_app_key' for an app's v1 key. */
    public function keyType(): string
    {
        return str_starts_with($this->key, 'ks_live_') ? 'v2_key' : 'v1_app_key';
    }

    /** The frozen v1 client (v1 accepts the app's v1 key only). */
    public function v1(): KorSendV1
    {
        if ($this->keyType() === 'v2_key') throw new \LogicException("v1 only accepts an app's v1 key. Use new KorSendV1(\$appKey).");
        return new KorSendV1($this->key, $this->http->options);
    }

    /** Adds a plug-in resource that shares this client's HTTP layer: $ks->extend('reports', fn ($http) => new Reports($http)). */
    public function extend(string $name, callable $make): self
    {
        if (property_exists($this, $name) || isset($this->plugins[$name])) throw new \LogicException("KorSend already has \"$name\".");
        $this->plugins[$name] = $make($this->http);
        return $this;
    }

    public function __get(string $name): object
    {
        return $this->plugins[$name] ?? throw new \LogicException("KorSend has no \"$name\".");
    }
}
