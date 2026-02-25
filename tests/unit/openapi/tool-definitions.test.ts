import { describe, it, expect } from 'vitest';
import {
  TOOL_REGISTRY,
  ALL_TOOL_NAMES,
  type ToolDefinition,
  type ActionDefinition,
} from '../../../src/tools/generated/tool-definitions.js';

describe('Generated Tool Definitions', () => {
  it('should have 18 domain tools', () => {
    expect(ALL_TOOL_NAMES.length).toBe(18);
    expect(Object.keys(TOOL_REGISTRY).length).toBe(18);
  });

  it('should have 254 total actions across all tools', () => {
    let totalActions = 0;
    for (const tool of Object.values(TOOL_REGISTRY)) {
      totalActions += Object.keys(tool.actions).length;
    }
    expect(totalActions).toBe(254);
  });

  it('should have unique action keys within each tool', () => {
    for (const [toolName, tool] of Object.entries(TOOL_REGISTRY)) {
      const actionKeys = Object.keys(tool.actions);
      const uniqueKeys = new Set(actionKeys);
      expect(uniqueKeys.size).toBe(actionKeys.length);
    }
  });

  it('every action should have valid method', () => {
    const validMethods = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE']);
    for (const tool of Object.values(TOOL_REGISTRY)) {
      for (const [actionKey, action] of Object.entries(tool.actions)) {
        expect(validMethods.has(action.method)).toBe(true);
      }
    }
  });

  it('every action should have a non-empty pathTemplate', () => {
    for (const tool of Object.values(TOOL_REGISTRY)) {
      for (const [actionKey, action] of Object.entries(tool.actions)) {
        expect(action.pathTemplate.startsWith('/')).toBe(true);
      }
    }
  });

  it('pathParams should match {placeholders} in pathTemplate', () => {
    for (const tool of Object.values(TOOL_REGISTRY)) {
      for (const [actionKey, action] of Object.entries(tool.actions)) {
        const placeholders = (action.pathTemplate.match(/\{(\w+)\}/g) ?? []).map(
          (p) => p.slice(1, -1),
        );
        expect(action.pathParams.sort()).toEqual(placeholders.sort());
      }
    }
  });

  it('paginates should only be true for GET endpoints with pagina/page param', () => {
    for (const tool of Object.values(TOOL_REGISTRY)) {
      for (const [actionKey, action] of Object.entries(tool.actions)) {
        if (action.paginates) {
          expect(action.method).toBe('GET');
          const hasPaginaParam = action.queryParams.some(
            (p) => p.name === 'pagina' || p.name === 'page',
          );
          expect(hasPaginaParam).toBe(true);
        }
      }
    }
  });

  it('every queryParam should have name, type, required, and description', () => {
    for (const tool of Object.values(TOOL_REGISTRY)) {
      for (const [actionKey, action] of Object.entries(tool.actions)) {
        for (const param of action.queryParams) {
          expect(typeof param.name).toBe('string');
          expect(param.name.length).toBeGreaterThan(0);
          expect(['string', 'integer', 'number', 'boolean', 'array']).toContain(param.type);
          expect(typeof param.required).toBe('boolean');
          expect(typeof param.description).toBe('string');
        }
      }
    }
  });
});

describe('Specific tool coverage', () => {
  it('bling_produtos should have ~44 actions', () => {
    const tool = TOOL_REGISTRY['bling_produtos']!;
    expect(Object.keys(tool.actions).length).toBe(44);
  });

  it('bling_pedidos_vendas should have list, get, create, update, delete + special actions', () => {
    const tool = TOOL_REGISTRY['bling_pedidos_vendas']!;
    const actionKeys = Object.keys(tool.actions);

    expect(actionKeys).toContain('list');
    expect(actionKeys).toContain('get');
    expect(actionKeys).toContain('create');
    expect(actionKeys).toContain('update');
    expect(actionKeys).toContain('delete');
    expect(actionKeys).toContain('post_stock');
    expect(actionKeys).toContain('reverse_stock');
    expect(actionKeys).toContain('post_accounts');
    expect(actionKeys).toContain('reverse_accounts');
    expect(actionKeys).toContain('generate_nfe');
    expect(actionKeys).toContain('generate_nfce');
  });

  it('bling_nfe should cover /nfe paths and bling_nfce should cover /nfce paths', () => {
    const nfe = TOOL_REGISTRY['bling_nfe']!;
    const nfce = TOOL_REGISTRY['bling_nfce']!;

    for (const action of Object.values(nfe.actions)) {
      expect(action.pathTemplate).toMatch(/^\/nfe/);
    }
    for (const action of Object.values(nfce.actions)) {
      expect(action.pathTemplate).toMatch(/^\/nfce/);
    }
  });

  it('bling_financeiro should consolidate payables, receivables, registers, borderos, accounts', () => {
    const tool = TOOL_REGISTRY['bling_financeiro']!;
    const actionKeys = Object.keys(tool.actions);

    expect(actionKeys.some((k) => k.startsWith('payables_'))).toBe(true);
    expect(actionKeys.some((k) => k.startsWith('receivables_'))).toBe(true);
    expect(actionKeys.some((k) => k.startsWith('registers_'))).toBe(true);
    expect(actionKeys.some((k) => k.startsWith('borderos_'))).toBe(true);
    expect(actionKeys.some((k) => k.startsWith('ledger_accounts_'))).toBe(true);
  });

  it('bling_logistica should have carrier, service, object, label, and shipment actions', () => {
    const tool = TOOL_REGISTRY['bling_logistica']!;
    const actionKeys = Object.keys(tool.actions);

    expect(actionKeys).toContain('list'); // carriers
    expect(actionKeys).toContain('create_service');
    expect(actionKeys).toContain('create_object');
    expect(actionKeys).toContain('list_labels');
    expect(actionKeys).toContain('create_shipment');
  });

  it('bling_empresa should include notifications and users from MISSING resource endpoints', () => {
    const tool = TOOL_REGISTRY['bling_empresa']!;
    const actionKeys = Object.keys(tool.actions);

    expect(actionKeys.some((k) => k.startsWith('notifications_'))).toBe(true);
    expect(actionKeys.some((k) => k.startsWith('users_'))).toBe(true);
  });

  it('bling_contatos should have get_final_consumer action (collision fix)', () => {
    const tool = TOOL_REGISTRY['bling_contatos']!;
    expect(tool.actions['get_final_consumer']).toBeDefined();
    expect(tool.actions['get_final_consumer']!.pathTemplate).toBe('/contatos/consumidor-final');
  });

  it('bling_produtos should have partial_update action (PUT/PATCH collision fix)', () => {
    const tool = TOOL_REGISTRY['bling_produtos']!;
    expect(tool.actions['update']).toBeDefined();
    expect(tool.actions['update']!.method).toBe('PUT');
    expect(tool.actions['partial_update']).toBeDefined();
    expect(tool.actions['partial_update']!.method).toBe('PATCH');
  });
});
