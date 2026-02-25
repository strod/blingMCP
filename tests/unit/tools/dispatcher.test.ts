import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ToolDispatcher, MissingPathParamError } from '../../../src/tools/dispatcher.js';
import type { BlingClient, BlingRequestConfig } from '../../../src/http/bling-client.js';

function createMockClient(): BlingClient {
  return {
    request: vi.fn().mockResolvedValue({ data: [{ id: 1, nome: 'Test' }] }),
    mapError: vi.fn().mockReturnValue({
      isError: true,
      content: [{ type: 'text', text: 'Error occurred' }],
    }),
    getRateLimitUsage: vi.fn().mockReturnValue({
      used: 0,
      remaining: 115000,
      budget: 115000,
      resetAt: new Date(),
    }),
  } as unknown as BlingClient;
}

describe('ToolDispatcher', () => {
  let dispatcher: ToolDispatcher;
  let mockClient: BlingClient;

  beforeEach(() => {
    mockClient = createMockClient();
    dispatcher = new ToolDispatcher(mockClient);
  });

  describe('dispatch', () => {
    it('should dispatch a simple GET list action', async () => {
      const result = await dispatcher.dispatch('bling_pedidos_vendas', {
        action: 'list',
        pagina: 1,
        limite: 10,
      });

      expect(result.isError).toBeUndefined();
      expect(result.content).toHaveLength(1);
      expect(result.content[0]!.type).toBe('text');
      expect(JSON.parse(result.content[0]!.text as string)).toEqual({
        data: [{ id: 1, nome: 'Test' }],
      });

      expect(mockClient.request).toHaveBeenCalledWith({
        method: 'GET',
        url: '/pedidos/vendas',
        params: { pagina: 1, limite: 10 },
        data: undefined,
      });
    });

    it('should substitute path parameters correctly', async () => {
      const result = await dispatcher.dispatch('bling_pedidos_vendas', {
        action: 'get',
        idPedidoVenda: 12345,
      });

      expect(result.isError).toBeUndefined();
      expect(mockClient.request).toHaveBeenCalledWith({
        method: 'GET',
        url: '/pedidos/vendas/12345',
        params: undefined,
        data: undefined,
      });
    });

    it('should pass body for create actions', async () => {
      const body = { numero: '001', contato: { id: 42 } };

      await dispatcher.dispatch('bling_pedidos_vendas', {
        action: 'create',
        body,
      });

      expect(mockClient.request).toHaveBeenCalledWith({
        method: 'POST',
        url: '/pedidos/vendas',
        params: undefined,
        data: body,
      });
    });

    it('should handle DELETE with path params', async () => {
      await dispatcher.dispatch('bling_pedidos_vendas', {
        action: 'delete',
        idPedidoVenda: 99,
      });

      expect(mockClient.request).toHaveBeenCalledWith({
        method: 'DELETE',
        url: '/pedidos/vendas/99',
        params: undefined,
        data: undefined,
      });
    });

    it('should handle multi-path-param actions', async () => {
      await dispatcher.dispatch('bling_pedidos_vendas', {
        action: 'change_status',
        idPedidoVenda: 100,
        idSituacao: 5,
      });

      expect(mockClient.request).toHaveBeenCalledWith({
        method: 'PATCH',
        url: '/pedidos/vendas/100/situacoes/5',
        params: undefined,
        data: undefined,
      });
    });

    it('should URL-encode path parameters', async () => {
      await dispatcher.dispatch('bling_pedidos_vendas', {
        action: 'get',
        idPedidoVenda: 'abc/def',
      });

      expect(mockClient.request).toHaveBeenCalledWith(
        expect.objectContaining({
          url: '/pedidos/vendas/abc%2Fdef',
        }),
      );
    });

    it('should only include defined query params', async () => {
      await dispatcher.dispatch('bling_pedidos_vendas', {
        action: 'list',
        pagina: 2,
        limite: 50,
        unknownParam: 'ignored',
      });

      expect(mockClient.request).toHaveBeenCalledWith({
        method: 'GET',
        url: '/pedidos/vendas',
        params: { pagina: 2, limite: 50 },
        data: undefined,
      });
    });

    it('should return error for unknown tool', async () => {
      const result = await dispatcher.dispatch('bling_nonexistent', {
        action: 'list',
      });

      expect(result.isError).toBe(true);
      expect(result.content[0]!.text).toContain('Unknown tool');
    });

    it('should return error for missing action parameter', async () => {
      const result = await dispatcher.dispatch('bling_pedidos_vendas', {});

      expect(result.isError).toBe(true);
      expect(result.content[0]!.text).toContain('Missing required "action"');
    });

    it('should return error for unknown action', async () => {
      const result = await dispatcher.dispatch('bling_pedidos_vendas', {
        action: 'nonexistent_action',
      });

      expect(result.isError).toBe(true);
      expect(result.content[0]!.text).toContain('Unknown action');
      expect(result.content[0]!.text).toContain('Available:');
    });

    it('should call mapError when request throws', async () => {
      const apiError = new Error('Network failure');
      (mockClient.request as ReturnType<typeof vi.fn>).mockRejectedValue(apiError);

      const result = await dispatcher.dispatch('bling_pedidos_vendas', {
        action: 'list',
      });

      expect(result.isError).toBe(true);
      expect(mockClient.mapError).toHaveBeenCalledWith(apiError);
    });

    it('should call mapError when path param is missing', async () => {
      const result = await dispatcher.dispatch('bling_pedidos_vendas', {
        action: 'get',
        // missing idPedidoVenda
      });

      expect(result.isError).toBe(true);
      expect(mockClient.mapError).toHaveBeenCalled();
      const errorArg = (mockClient.mapError as ReturnType<typeof vi.fn>).mock.calls[0]![0];
      expect(errorArg).toBeInstanceOf(MissingPathParamError);
    });

    it('should not pass body for GET actions', async () => {
      await dispatcher.dispatch('bling_pedidos_vendas', {
        action: 'list',
        body: { should: 'be ignored' },
      });

      expect(mockClient.request).toHaveBeenCalledWith(
        expect.objectContaining({ data: undefined }),
      );
    });
  });

  describe('auto-pagination', () => {
    it('should fetch all pages when autoPage is true', async () => {
      // Page 1: 100 items, Page 2: 50 items (last page)
      const requestMock = mockClient.request as ReturnType<typeof vi.fn>;
      requestMock
        .mockResolvedValueOnce({ data: Array(100).fill({ id: 1 }) })
        .mockResolvedValueOnce({ data: Array(50).fill({ id: 2 }) });

      const result = await dispatcher.dispatch('bling_pedidos_vendas', {
        action: 'list',
        autoPage: true,
        limite: 100,
      });

      expect(result.isError).toBeUndefined();
      const parsed = JSON.parse(result.content[0]!.text as string);
      expect(parsed.data).toHaveLength(150);
      expect(parsed._pagination).toEqual({
        totalPages: 2,
        totalItems: 150,
        autoPage: true,
      });

      // Should have made 2 requests
      expect(requestMock).toHaveBeenCalledTimes(2);
    });

    it('should not auto-paginate when autoPage is false', async () => {
      const result = await dispatcher.dispatch('bling_pedidos_vendas', {
        action: 'list',
        autoPage: false,
        pagina: 1,
      });

      expect(mockClient.request).toHaveBeenCalledTimes(1);
    });

    it('should not auto-paginate non-paginated actions', async () => {
      await dispatcher.dispatch('bling_pedidos_vendas', {
        action: 'get',
        idPedidoVenda: 1,
        autoPage: true,
      });

      // get is not paginated, should make single request
      expect(mockClient.request).toHaveBeenCalledTimes(1);
    });
  });
});
