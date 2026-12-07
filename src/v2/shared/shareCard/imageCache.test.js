import { describe, expect, it, vi } from 'vitest';
import { createImageCache } from './imageCache.js';

describe('createImageCache', () => {
  it('loads each source once and hands back the same image', async () => {
    const load = vi.fn(async (src) => ({ src }));
    const get = createImageCache(load);
    const [a, b] = await Promise.all([get('/logo.png'), get('/logo.png')]);
    const c = await get('/logo.png');
    expect(a).toBe(b);
    expect(a).toBe(c);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('keeps different sources apart', async () => {
    const load = vi.fn(async (src) => ({ src }));
    const get = createImageCache(load);
    await get('/a.png');
    await get('/b.png');
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('does not remember a failure, so the next call tries again', async () => {
    const load = vi.fn()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce({ src: '/a.png' });
    const get = createImageCache(load);
    await expect(get('/a.png')).rejects.toThrow('offline');
    await expect(get('/a.png')).resolves.toEqual({ src: '/a.png' });
    expect(load).toHaveBeenCalledTimes(2);
  });
});
