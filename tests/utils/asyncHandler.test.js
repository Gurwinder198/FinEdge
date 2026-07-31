import { jest } from '@jest/globals';
import asyncHandler from '../../src/utils/asyncHandler.js';

describe('asyncHandler', () => {
  it('forwards a rejected promise to next', async () => {
    const boom = new Error('boom');
    const next = jest.fn();
    await asyncHandler(async () => {
      throw boom;
    })({}, {}, next);
    expect(next).toHaveBeenCalledWith(boom);
  });

  it('does not call next when the handler resolves', async () => {
    const next = jest.fn();
    await asyncHandler(async () => 'ok')({}, {}, next);
    expect(next).not.toHaveBeenCalled();
  });
});
