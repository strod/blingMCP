import { describe, it, expect } from 'vitest';
import {
  resolveEndpointToDomain,
  groupByDomain,
  TOOL_DESCRIPTIONS,
} from '../../../src/openapi/schema-resolver.js';
import type { ResolvedEndpoint } from '../../../src/openapi/types.js';

function makeEndpoint(overrides: Partial<ResolvedEndpoint>): ResolvedEndpoint {
  return {
    path: '/test',
    method: 'GET',
    summary: 'Test endpoint',
    tags: [],
    xApiResource: null,
    xApiAction: null,
    pathParams: [],
    queryParams: [],
    hasBody: false,
    ...overrides,
  };
}

describe('resolveEndpointToDomain', () => {
  it('should map Produtos to bling_produtos with no prefix', () => {
    const ep = makeEndpoint({
      path: '/produtos',
      xApiResource: 'Produtos',
      xApiAction: 'ObterMultiplos',
    });
    const result = resolveEndpointToDomain(ep);
    expect(result.toolName).toBe('bling_produtos');
    expect(result.actionKey).toBe('list');
  });

  it('should map ProdutosFornecedores to bling_produtos with suppliers_ prefix', () => {
    const ep = makeEndpoint({
      path: '/produtos/fornecedores',
      xApiResource: 'ProdutosFornecedores',
      xApiAction: 'ObterMultiplos',
    });
    const result = resolveEndpointToDomain(ep);
    expect(result.toolName).toBe('bling_produtos');
    expect(result.actionKey).toBe('suppliers_list');
  });

  it('should split NotasFiscais by path: /nfe → bling_nfe', () => {
    const ep = makeEndpoint({
      path: '/nfe',
      xApiResource: 'NotasFiscais',
      xApiAction: 'ObterMultiplos',
    });
    const result = resolveEndpointToDomain(ep);
    expect(result.toolName).toBe('bling_nfe');
    expect(result.actionKey).toBe('list');
  });

  it('should split NotasFiscais by path: /nfce → bling_nfce', () => {
    const ep = makeEndpoint({
      path: '/nfce',
      xApiResource: 'NotasFiscais',
      xApiAction: 'ObterMultiplos',
    });
    const result = resolveEndpointToDomain(ep);
    expect(result.toolName).toBe('bling_nfce');
    expect(result.actionKey).toBe('list');
  });

  it('should handle missing x-api-resource for /notificacoes', () => {
    const ep = makeEndpoint({
      path: '/notificacoes',
      method: 'GET',
      xApiResource: null,
      xApiAction: null,
    });
    const result = resolveEndpointToDomain(ep);
    expect(result.toolName).toBe('bling_empresa');
    expect(result.actionKey).toContain('notifications');
  });

  it('should handle missing x-api-resource for /usuarios', () => {
    const ep = makeEndpoint({
      path: '/usuarios/recuperar-senha',
      method: 'POST',
      xApiResource: null,
      xApiAction: null,
    });
    const result = resolveEndpointToDomain(ep);
    expect(result.toolName).toBe('bling_empresa');
    expect(result.actionKey).toContain('users');
  });

  it('should use path override for contatos/consumidor-final', () => {
    const ep = makeEndpoint({
      path: '/contatos/consumidor-final',
      method: 'GET',
      xApiResource: 'Contatos',
      xApiAction: 'Obter',
    });
    const result = resolveEndpointToDomain(ep);
    expect(result.toolName).toBe('bling_contatos');
    expect(result.actionKey).toBe('get_final_consumer');
  });

  it('should use path override for PATCH /produtos/{idProduto}', () => {
    const ep = makeEndpoint({
      path: '/produtos/{idProduto}',
      method: 'PATCH',
      xApiResource: 'Produtos',
      xApiAction: 'Alterar',
    });
    const result = resolveEndpointToDomain(ep);
    expect(result.toolName).toBe('bling_produtos');
    expect(result.actionKey).toBe('partial_update');
  });

  it('should map common CRUD actions correctly', () => {
    const actions: Array<[string, string]> = [
      ['ObterMultiplos', 'list'],
      ['Obter', 'get'],
      ['Criar', 'create'],
      ['Alterar', 'update'],
      ['Remover', 'delete'],
    ];

    for (const [xApiAction, expectedKey] of actions) {
      const ep = makeEndpoint({
        path: '/pedidos/vendas',
        xApiResource: 'PedidosVenda',
        xApiAction,
      });
      const result = resolveEndpointToDomain(ep);
      expect(result.actionKey).toBe(expectedKey);
    }
  });

  it('should map special actions correctly', () => {
    const ep = makeEndpoint({
      path: '/pedidos/vendas/{idPedidoVenda}/lancar-estoque',
      xApiResource: 'PedidosVenda',
      xApiAction: 'LancarEstoque',
    });
    const result = resolveEndpointToDomain(ep);
    expect(result.actionKey).toBe('post_stock');
  });

  it('should map logistica sub-resource actions', () => {
    const ep = makeEndpoint({
      path: '/logisticas/servicos',
      xApiResource: 'Logisticas',
      xApiAction: 'CriarLogisticaServico',
    });
    const result = resolveEndpointToDomain(ep);
    expect(result.toolName).toBe('bling_logistica');
    expect(result.actionKey).toBe('create_service');
  });

  it('should fall back to snake_case for unknown x-api-action', () => {
    const ep = makeEndpoint({
      path: '/test',
      xApiResource: 'Produtos',
      xApiAction: 'SomeNewAction',
    });
    const result = resolveEndpointToDomain(ep);
    expect(result.actionKey).toBe('some_new_action');
  });
});

describe('groupByDomain', () => {
  it('should group endpoints by domain tool name', () => {
    const endpoints = [
      makeEndpoint({ path: '/produtos', xApiResource: 'Produtos', xApiAction: 'ObterMultiplos' }),
      makeEndpoint({ path: '/produtos/{idProduto}', xApiResource: 'Produtos', xApiAction: 'Obter' }),
      makeEndpoint({ path: '/contatos', xApiResource: 'Contatos', xApiAction: 'ObterMultiplos' }),
    ];

    const groups = groupByDomain(endpoints);
    expect(groups.size).toBe(2);
    expect(groups.get('bling_produtos')!.length).toBe(2);
    expect(groups.get('bling_contatos')!.length).toBe(1);
  });

  it('should merge sub-resources into the same domain tool', () => {
    const endpoints = [
      makeEndpoint({ path: '/produtos', xApiResource: 'Produtos', xApiAction: 'ObterMultiplos' }),
      makeEndpoint({ path: '/produtos/fornecedores', xApiResource: 'ProdutosFornecedores', xApiAction: 'ObterMultiplos' }),
      makeEndpoint({ path: '/produtos/lojas', xApiResource: 'ProdutosLojas', xApiAction: 'ObterMultiplos' }),
    ];

    const groups = groupByDomain(endpoints);
    expect(groups.size).toBe(1);

    const produtosActions = groups.get('bling_produtos')!;
    expect(produtosActions.length).toBe(3);
    expect(produtosActions.map((a) => a.actionKey).sort()).toEqual(['list', 'store_links_list', 'suppliers_list']);
  });
});

describe('TOOL_DESCRIPTIONS', () => {
  it('should have descriptions for all 18 domain tools', () => {
    const expectedTools = [
      'bling_produtos', 'bling_pedidos_vendas', 'bling_pedidos_compras',
      'bling_contatos', 'bling_financeiro', 'bling_nfe', 'bling_nfce',
      'bling_nfse', 'bling_estoque', 'bling_logistica', 'bling_anuncios',
      'bling_categorias', 'bling_producao', 'bling_fiscal',
      'bling_pagamentos', 'bling_propostas', 'bling_empresa', 'bling_config',
    ];

    for (const tool of expectedTools) {
      expect(TOOL_DESCRIPTIONS[tool]).toBeDefined();
      expect(TOOL_DESCRIPTIONS[tool]!.length).toBeGreaterThan(10);
    }
  });
});
