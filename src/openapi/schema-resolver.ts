/**
 * Maps OpenAPI x-api-resource and x-api-action values to domain tools and action keys.
 * Handles the grouping logic for consolidating 254 endpoints into 18 domain tools.
 */

import type { ResolvedEndpoint } from './types.js';

// ─── Domain tool mapping ─────────────────────────────────────────────
// Maps x-api-resource → { tool, prefix }
// prefix is used to disambiguate action keys when multiple resources share a tool.

interface ResourceMapping {
  tool: string;
  prefix: string;
}

const RESOURCE_TO_DOMAIN: Record<string, ResourceMapping> = {
  // bling_produtos
  Produtos: { tool: 'bling_produtos', prefix: '' },
  ProdutosEstruturas: { tool: 'bling_produtos', prefix: 'structures' },
  ProdutosFornecedores: { tool: 'bling_produtos', prefix: 'suppliers' },
  ProdutosLojas: { tool: 'bling_produtos', prefix: 'store_links' },
  Lotes: { tool: 'bling_produtos', prefix: 'lots' },
  LotesLancamentos: { tool: 'bling_produtos', prefix: 'lot_entries' },
  ProdutosVariacoes: { tool: 'bling_produtos', prefix: 'variations' },

  // bling_pedidos_vendas
  PedidosVenda: { tool: 'bling_pedidos_vendas', prefix: '' },

  // bling_pedidos_compras
  PedidosCompra: { tool: 'bling_pedidos_compras', prefix: '' },

  // bling_contatos
  Contatos: { tool: 'bling_contatos', prefix: '' },
  ContatosTipos: { tool: 'bling_contatos', prefix: 'types' },

  // bling_financeiro
  ContasPagar: { tool: 'bling_financeiro', prefix: 'payables' },
  ContasReceber: { tool: 'bling_financeiro', prefix: 'receivables' },
  Caixas: { tool: 'bling_financeiro', prefix: 'registers' },
  Borderos: { tool: 'bling_financeiro', prefix: 'borderos' },
  ContasContabeis: { tool: 'bling_financeiro', prefix: 'ledger_accounts' },

  // bling_nfse
  NFSe: { tool: 'bling_nfse', prefix: '' },

  // bling_estoque
  Estoques: { tool: 'bling_estoque', prefix: '' },
  Depositos: { tool: 'bling_estoque', prefix: 'warehouses' },

  // bling_logistica
  Logisticas: { tool: 'bling_logistica', prefix: '' },

  // bling_anuncios
  Anuncios: { tool: 'bling_anuncios', prefix: '' },
  AnunciosCategorias: { tool: 'bling_anuncios', prefix: 'categories' },
  CanaisVendas: { tool: 'bling_anuncios', prefix: 'channels' },

  // bling_categorias
  CategoriasLojas: { tool: 'bling_categorias', prefix: 'store' },
  CategoriasProdutos: { tool: 'bling_categorias', prefix: 'products' },
  CategoriasReceitasDespesas: { tool: 'bling_categorias', prefix: 'income_expense' },

  // bling_producao
  OrdensProducao: { tool: 'bling_producao', prefix: 'orders' },
  GruposProdutos: { tool: 'bling_producao', prefix: 'groups' },

  // bling_fiscal
  NaturezasOperacoes: { tool: 'bling_fiscal', prefix: 'operations' },
  Situacoes: { tool: 'bling_fiscal', prefix: 'statuses' },
  SituacoesModulos: { tool: 'bling_fiscal', prefix: 'modules' },
  SituacoesTransicoes: { tool: 'bling_fiscal', prefix: 'transitions' },

  // bling_pagamentos
  FormasPagamentos: { tool: 'bling_pagamentos', prefix: '' },

  // bling_propostas
  PropostasComerciais: { tool: 'bling_propostas', prefix: 'proposals' },
  Contratos: { tool: 'bling_propostas', prefix: 'contracts' },

  // bling_empresa
  Empresas: { tool: 'bling_empresa', prefix: '' },
  Vendedores: { tool: 'bling_empresa', prefix: 'sellers' },

  // bling_config
  CamposCustomizados: { tool: 'bling_config', prefix: 'custom_fields' },
  Homologacao: { tool: 'bling_config', prefix: 'homologation' },
};

// ─── NotasFiscais special handling ───────────────────────────────────
// x-api-resource "NotasFiscais" covers both NFe and NFCe endpoints.
// We split them based on path prefix.

function resolveNotasFiscais(path: string): ResourceMapping {
  if (path.startsWith('/nfce')) {
    return { tool: 'bling_nfce', prefix: '' };
  }
  return { tool: 'bling_nfe', prefix: '' };
}

// ─── Missing x-api-resource handling ─────────────────────────────────
// 6 endpoints have no x-api-resource. Map by path.

function resolveMissingResource(path: string): ResourceMapping {
  if (path.startsWith('/notificacoes')) {
    return { tool: 'bling_empresa', prefix: 'notifications' };
  }
  if (path.startsWith('/usuarios')) {
    return { tool: 'bling_empresa', prefix: 'users' };
  }
  // Fallback
  return { tool: 'bling_config', prefix: 'unknown' };
}

// ─── x-api-action → action key mapping ──────────────────────────────

const ACTION_KEY_MAP: Record<string, string> = {
  // Common CRUD
  ObterMultiplos: 'list',
  Obter: 'get',
  Criar: 'create',
  Alterar: 'update',
  Remover: 'delete',
  RemoverMultiplos: 'delete_many',
  CriarMultiplos: 'create_many',

  // Status
  AlterarSituacao: 'change_status',
  AlterarSituacaoMultiplos: 'change_status_many',

  // Stock
  LancarEstoque: 'post_stock',
  LancarEstoqueDeposito: 'post_stock_deposit',
  EstornarEstoque: 'reverse_stock',

  // Accounts
  LancarContas: 'post_accounts',
  EstornarContas: 'reverse_accounts',

  // NFe/NFCe authorization
  Autorizar: 'authorize',
  Cancelar: 'cancel',
  GerarNotaFiscal: 'generate_nfe',
  GerarNotaFiscalConsumidor: 'generate_nfce',

  // Publish/pause (Anuncios)
  Publicar: 'publish',
  Pausar: 'pause',

  // Payments
  BaixarConta: 'record_payment',
  CancelarBoletos: 'cancel_boletos',
  ObterBoletos: 'list_boletos',

  // Attributes
  AlterarAtributo: 'patch_attribute',
  AlterarComponente: 'update_component',
  VincularComponenteMultiplos: 'link_components',
  RemoverComponenteMultiplos: 'unlink_components',
  GerarCombinacoes: 'generate_combinations',

  // Configurations
  AlterarConfiguracoes: 'update_settings',
  ObterConfiguracoes: 'get_settings',

  // Logisticas — services
  ObterServicoLogisticoMultiplos: 'list_services',
  CriarLogisticaServico: 'create_service',
  ObterServicoLogistico: 'get_service',
  AlterarLogisticaServico: 'update_service',
  AlterarSituacaoLogisticaServico: 'change_service_status',

  // Logisticas — objects
  ObterObjetoLogistico: 'get_object',
  AlterarLogisticaObjeto: 'update_object',
  RemoverObjetoLogistico: 'delete_object',
  CriarLogisticaObjeto: 'create_object',

  // Logisticas — labels
  ObterEtiquetaMultiplos: 'list_labels',

  // Logisticas — shipments
  ObterRemessa: 'get_shipment',
  AlterarRemessa: 'update_shipment',
  RemoverRemessa: 'delete_shipment',
  ObterLogisticaRemessaMultiplos: 'list_shipments',
  CriarRemessa: 'create_shipment',

  // Custom fields
  ObterModulosCamposCustomizados: 'list_modules',
  ObterTiposCamposCustomizados: 'list_types',

  // Sales channels
  ObterTiposCanaisVenda: 'list_channel_types',

  // Contacts
  ObterTipoContato: 'get_type',
  ObterTipoContatoMultiplos: 'list_types',

  // Taxes
  ObterTributacao: 'get_taxation',

  // Stock balances
  ObterSaldosEstoque: 'get_balances',
  ObterSaldosEstoqueDeposito: 'get_balance_by_warehouse',
  ObterSaldosLote: 'get_lot_balance',

  // Production
  ObterAcaoMultiplos: 'list',
  ObterMultiplosProdutoControlaLote: 'list_lot_controlled',

  // Situacoes modules
  ObterTransicaoMultiplos: 'list_transitions',
};

// ─── Path-based overrides for known collisions ──────────────────────
// These endpoints share x-api-action values within the same domain
// and need unique action keys derived from their paths.

const PATH_ACTION_OVERRIDES: Record<string, string> = {
  // bling_contatos: both are Obter but different endpoints
  'GET /contatos/consumidor-final': 'get_final_consumer',

  // bling_produtos: different lot balance queries
  'GET /produtos/{idProduto}/lotes/{idLote}/depositos/{idDeposito}/saldo': 'lot_entries_get_lot_deposit_balance',
  'GET /produtos/{idProduto}/lotes/depositos/{idDeposito}/saldo': 'lot_entries_get_product_deposit_balance',
  'GET /produtos/{idProduto}/lotes/depositos/{idDeposito}/saldo/soma': 'lot_entries_get_product_deposit_balance_sum',
  'GET /produtos/{idProduto}/lotes/saldo/soma': 'lot_entries_get_product_balance_sum',

  // bling_produtos: PUT (full update) vs PATCH (partial update) on same path
  'PATCH /produtos/{idProduto}': 'partial_update',

  // bling_produtos: two different change_status operations for lots
  'POST /produtos/{idProduto}/lotes/controla-lote/desativar': 'lots_deactivate_control',

  // bling_fiscal: listing modules vs listing module actions
  'GET /situacoes/modulos/{idModuloSistema}/acoes': 'modules_list_actions',
};

// ─── Public API ──────────────────────────────────────────────────────

export interface DomainEndpoint {
  toolName: string;
  actionKey: string;
  endpoint: ResolvedEndpoint;
}

/**
 * Resolves an endpoint to its domain tool name and action key.
 */
export function resolveEndpointToDomain(endpoint: ResolvedEndpoint): DomainEndpoint {
  let mapping: ResourceMapping;

  if (endpoint.xApiResource === 'NotasFiscais') {
    mapping = resolveNotasFiscais(endpoint.path);
  } else if (endpoint.xApiResource && RESOURCE_TO_DOMAIN[endpoint.xApiResource]) {
    mapping = RESOURCE_TO_DOMAIN[endpoint.xApiResource]!;
  } else {
    mapping = resolveMissingResource(endpoint.path);
  }

  // Check for path-based override first
  const overrideKey = `${endpoint.method} ${endpoint.path}`;
  const override = PATH_ACTION_OVERRIDES[overrideKey];

  let actionKey: string;
  if (override) {
    actionKey = override;
  } else {
    const baseAction = endpoint.xApiAction
      ? (ACTION_KEY_MAP[endpoint.xApiAction] ?? toSnakeCase(endpoint.xApiAction))
      : deriveActionFromMethod(endpoint.method, endpoint.path);

    // Prefix with sub-resource if this is not the primary resource
    actionKey = mapping.prefix
      ? `${mapping.prefix}_${baseAction}`
      : baseAction;
  }

  return {
    toolName: mapping.tool,
    actionKey,
    endpoint,
  };
}

/**
 * Groups resolved endpoints by domain tool name.
 */
export function groupByDomain(
  endpoints: ResolvedEndpoint[],
): Map<string, DomainEndpoint[]> {
  const groups = new Map<string, DomainEndpoint[]>();

  for (const ep of endpoints) {
    const resolved = resolveEndpointToDomain(ep);
    const group = groups.get(resolved.toolName) ?? [];
    group.push(resolved);
    groups.set(resolved.toolName, group);
  }

  return groups;
}

// ─── Helpers ─────────────────────────────────────────────────────────

function toSnakeCase(str: string): string {
  return str
    .replace(/([a-z])([A-Z])/g, '$1_$2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1_$2')
    .toLowerCase();
}

function deriveActionFromMethod(method: string, path: string): string {
  // Fallback for endpoints missing x-api-action
  const lastSegment = path.split('/').pop() ?? '';

  if (lastSegment === 'confirmar-leitura') return 'confirm_read';
  if (lastSegment === 'quantidade') return 'get_count';
  if (lastSegment === 'recuperar-senha') return 'request_password_reset';
  if (lastSegment === 'redefinir-senha') return 'reset_password';
  if (lastSegment === 'verificar-hash') return 'verify_hash';

  switch (method) {
    case 'GET': return 'get';
    case 'POST': return 'create';
    case 'PUT': return 'update';
    case 'PATCH': return 'patch';
    case 'DELETE': return 'delete';
    default: return 'unknown';
  }
}

// ─── Tool descriptions ──────────────────────────────────────────────

export const TOOL_DESCRIPTIONS: Record<string, string> = {
  bling_produtos:
    'Manage products, structures (BOM), suppliers, store links, lots, lot entries, and variations in Bling ERP.',
  bling_pedidos_vendas:
    'Manage sales orders: create, update, delete, change status, post stock/accounts, generate NFe/NFCe.',
  bling_pedidos_compras:
    'Manage purchase orders: CRUD, change status, post/reverse stock and accounts.',
  bling_contatos:
    'Manage contacts (customers, suppliers, etc.) and contact types in Bling ERP.',
  bling_financeiro:
    'Manage accounts payable, accounts receivable, cash registers, borderos, and ledger accounts.',
  bling_nfe:
    'Manage electronic invoices (NFe): create, update, authorize, post stock/accounts.',
  bling_nfce:
    'Manage consumer invoices (NFCe): create, update, authorize, post stock/accounts.',
  bling_nfse:
    'Manage service invoices (NFSe): create, authorize, cancel, manage settings.',
  bling_estoque:
    'Manage stock balances and warehouses (depositos) in Bling ERP.',
  bling_logistica:
    'Manage logistics: carriers, services, tracking objects, shipping labels, and shipments.',
  bling_anuncios:
    'Manage marketplace listings (anuncios), listing categories, and sales channels.',
  bling_categorias:
    'Manage store categories, product categories, and income/expense categories.',
  bling_producao:
    'Manage production orders and product groups.',
  bling_fiscal:
    'Manage tax operations (naturezas de operacoes), status workflows, modules, and transitions.',
  bling_pagamentos:
    'Manage payment methods (formas de pagamento): CRUD, set default, change status.',
  bling_propostas:
    'Manage commercial proposals and contracts.',
  bling_empresa:
    'Access company info, manage sellers, notifications, and user password operations.',
  bling_config:
    'Manage custom fields and homologation (sandbox testing) products.',
};
