import { describe, it, expect, vi } from 'vitest';
import { fetchAllPages } from '../../../src/tools/pagination.js';
import type { BlingClient } from '../../../src/http/bling-client.js';

function createMockClient(pages: unknown[][]): BlingClient {
  const requestMock = vi.fn();

  for (const page of pages) {
    requestMock.mockResolvedValueOnce({ data: page });
  }

  return { request: requestMock } as unknown as BlingClient;
}

describe('fetchAllPages', () => {
  it('should fetch a single page when data is less than limit', async () => {
    const client = createMockClient([[{ id: 1 }, { id: 2 }]]);

    const result = await fetchAllPages(client, {
      method: 'GET',
      url: '/produtos',
      params: { limite: 100 },
    });

    expect(result.data).toHaveLength(2);
    expect(result.totalPages).toBe(1);
    expect(result.totalItems).toBe(2);
    expect(client.request).toHaveBeenCalledTimes(1);
    expect(client.request).toHaveBeenCalledWith({
      method: 'GET',
      url: '/produtos',
      params: { pagina: 1, limite: 100 },
    });
  });

  it('should fetch multiple pages until data length < limit', async () => {
    const page1 = Array(100).fill({ id: 1 });
    const page2 = Array(100).fill({ id: 2 });
    const page3 = Array(42).fill({ id: 3 });

    const client = createMockClient([page1, page2, page3]);

    const result = await fetchAllPages(client, {
      method: 'GET',
      url: '/contatos',
      params: { limite: 100 },
    });

    expect(result.data).toHaveLength(242);
    expect(result.totalPages).toBe(3);
    expect(result.totalItems).toBe(242);
    expect(client.request).toHaveBeenCalledTimes(3);
  });

  it('should stop on empty data array', async () => {
    const page1 = [{ id: 1 }];
    const page2: unknown[] = [];

    const client = createMockClient([page1, page2]);

    // Page 1 has 1 item < limit 100 → stops after page 1
    const result = await fetchAllPages(client, {
      method: 'GET',
      url: '/test',
      params: { limite: 100 },
    });

    expect(result.data).toHaveLength(1);
    expect(result.totalPages).toBe(1);
    expect(client.request).toHaveBeenCalledTimes(1);
  });

  it('should stop on null/undefined data', async () => {
    const client = { request: vi.fn().mockResolvedValue({}) } as unknown as BlingClient;

    const result = await fetchAllPages(client, {
      method: 'GET',
      url: '/test',
      params: { limite: 50 },
    });

    expect(result.data).toHaveLength(0);
    expect(result.totalPages).toBe(1);
  });

  it('should default limite to 100 when not specified', async () => {
    const client = createMockClient([[{ id: 1 }]]);

    await fetchAllPages(client, {
      method: 'GET',
      url: '/test',
      params: {},
    });

    expect(client.request).toHaveBeenCalledWith(
      expect.objectContaining({
        params: expect.objectContaining({ limite: 100 }),
      }),
    );
  });

  it('should preserve original query params across pages', async () => {
    const page1 = Array(10).fill({ id: 1 });
    const page2 = Array(5).fill({ id: 2 });

    const client = createMockClient([page1, page2]);

    await fetchAllPages(client, {
      method: 'GET',
      url: '/contatos',
      params: { limite: 10, pesquisa: 'john' },
    });

    expect(client.request).toHaveBeenCalledWith({
      method: 'GET',
      url: '/contatos',
      params: { pagina: 1, limite: 10, pesquisa: 'john' },
    });
    expect(client.request).toHaveBeenCalledWith({
      method: 'GET',
      url: '/contatos',
      params: { pagina: 2, limite: 10, pesquisa: 'john' },
    });
  });

  it('should cap at 50 pages for safety', async () => {
    // Create 51 pages of full results
    const fullPage = Array(10).fill({ id: 1 });
    const pages = Array(51).fill(fullPage);

    const client = createMockClient(pages);

    const result = await fetchAllPages(client, {
      method: 'GET',
      url: '/test',
      params: { limite: 10 },
    });

    expect(result.totalPages).toBe(50);
    expect(result.totalItems).toBe(500);
    expect(client.request).toHaveBeenCalledTimes(50);
  });
});
