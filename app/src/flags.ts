import { Unleash } from 'unleash-client';

/** Every flag this service reads. Add a flag here first, then check it with `flags.isEnabled`. */
export const FLAGS = {
  checkoutNewPricing: 'checkout-new-pricing',
} as const;

export type FlagName = (typeof FLAGS)[keyof typeof FLAGS];

/** The one way the rest of the code asks about flags. */
export interface Flags {
  isEnabled(flag: FlagName, context: { userId: string }): boolean;
  stop(): void;
}

/** Unconfigured means every flag is off, so the service behaves like main without any Unleash setup. */
export const allFlagsOff: Flags = {
  isEnabled: () => false,
  stop: () => undefined,
};

export function createFlags(settings: { baseUrl?: string; sdkToken?: string }): Flags {
  if (!settings.baseUrl || !settings.sdkToken) return allFlagsOff;

  const unleash = new Unleash({
    url: `${settings.baseUrl.replace(/\/$/, '')}/api`,
    appName: 'checkout-service',
    customHeaders: { Authorization: settings.sdkToken },
  });
  // An EventEmitter without an 'error' listener throws, and an unreachable Unleash must not take checkout down.
  unleash.on('error', (err: Error) => console.warn(`[flags] unleash: ${err.message}`));

  return {
    isEnabled: (flag, context) => unleash.isEnabled(flag, context),
    stop: () => unleash.destroy(),
  };
}
