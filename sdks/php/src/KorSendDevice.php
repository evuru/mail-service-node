<?php

declare(strict_types=1);

namespace Kornekt\Send;

use Kornekt\Send\Generated\KorSendDeviceResources;

/** The phone side of the SMS device gateway, with the token from devices->create. */
final class KorSendDevice
{
    use KorSendDeviceResources;

    public readonly HttpClient $http;

    public function __construct(string $deviceToken, array $options = [])
    {
        if ($deviceToken === '') throw new \InvalidArgumentException('Missing device token.');
        $this->http = new HttpClient('/v2/device', 'device', $deviceToken, $options);
        $this->initResources();
    }
}
