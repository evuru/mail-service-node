import type { ChannelProvider } from './types';
import { deviceGatewayProvider } from './deviceGateway';

export * from './types';

/**
 * Providers available in the open-source build. Private deployments can add
 * their own (Twilio, Termii, WhatsApp Cloud API, Telegram Bot API, Kornekt)
 * by registering them here or in a fork.
 */
const providers = new Map<string, ChannelProvider>([[deviceGatewayProvider.id, deviceGatewayProvider]]);

export function registerProvider(p: ChannelProvider): void {
  providers.set(p.id, p);
}

export function getProvider(id: string): ChannelProvider | undefined {
  return providers.get(id);
}
