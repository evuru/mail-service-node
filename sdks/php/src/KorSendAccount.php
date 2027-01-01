<?php

declare(strict_types=1);

namespace Kornekt\Send;

use Kornekt\Send\Generated\KorSendAccountResources;

/** The dashboard side with a session token: apps, members, aliases, organisation, and switching apps. */
final class KorSendAccount
{
    use KorSendAccountResources;

    public readonly HttpClient $http;
    public ?array $user = null;
    private ?string $activeAppId = null;
    private ?KorSend $activeApp = null;

    /** Signs in and returns an account client (token on ->token, user on ->user). */
    public static function login(string $email, string $password, array $options = []): self
    {
        $res = (new HttpClient('/v1', 'none', '', $options))->request('POST', '/auth/login', ['body' => ['email' => $email, 'password' => $password]]);
        $account = new self($res['token'], $options);
        $account->user = $res['user'] ?? null;
        return $account;
    }

    public function __construct(public readonly string $token, array $options = [])
    {
        if ($token === '') throw new \InvalidArgumentException('Missing session token. Use KorSendAccount::login($email, $password).');
        $this->http = new HttpClient('/v1', 'bearer', $token, $options);
        $this->initResources();
    }

    /** Makes an app active and returns a KorSend client for it (you must be a member). */
    public function switchApp(string $appId): KorSend
    {
        $app = $this->apps->get($appId);
        if (empty($app['api_key'])) throw new KorSendException(403, 'forbidden', "This app's key is not available to your account.");
        $this->activeApp = new KorSend($app['api_key'], $this->http->options);
        $this->activeAppId = $appId;
        return $this->activeApp;
    }

    public function activeAppId(): ?string { return $this->activeAppId; }

    public function app(): KorSend
    {
        return $this->activeApp ?? throw new \LogicException('No active app. Call $account->switchApp($appId) first.');
    }

    public function clearActiveApp(): void { $this->activeApp = null; $this->activeAppId = null; }
}
