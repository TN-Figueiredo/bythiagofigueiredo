import type { HomeChannel } from './types'

/** Nome do canal exibido: `name`; o handle só entra se o nome faltar. */
export function channelDisplayName(channel: Pick<HomeChannel, 'name' | 'handle'> | null, fallbackHandle = ''): string {
  return channel?.name?.trim() || channel?.handle?.trim() || fallbackHandle
}
