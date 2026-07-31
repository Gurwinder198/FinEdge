import { EventEmitter } from 'node:events';

export const TRANSACTION_CHANGED = 'transaction.changed';

export const bus = new EventEmitter();

// The SSE task (next up) attaches one listener per connected client, so the
// default cap of 10 listeners is not a meaningful signal of a leak here.
// Disable the warning entirely rather than picking an arbitrary higher number.
bus.setMaxListeners(0);
