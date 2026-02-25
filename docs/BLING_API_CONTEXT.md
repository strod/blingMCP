# Bling ERP API v3 — Complete Context Documentation

> Source: https://developer.bling.com.br/referencia#/
> Scraped and compiled: 2026-02-24
> OpenAPI Spec: `docs/bling-openapi.json` (159 paths, 254 endpoints, 398 schemas)

---

## 1. Overview

Bling is a Brazilian ERP system for small/medium businesses. It handles invoicing (NF-e, NFC-e, NFS-e), inventory, sales orders, purchase orders, contacts, products, logistics, and financial management.

The API is **REST** (JSON), versioned as **v3**, using **OAuth 2.0** (Authorization Code flow) with JWT tokens.

| Property | Value |
|----------|-------|
| Base URL (Production) | `https://api.bling.com.br/Api/v3` |
| Base URL (Test/Docs) | `https://developer.bling.com.br/api/bling` |
| OpenAPI Version | 3.0.0 |
| Auth | OAuth 2.0 Authorization Code + Bearer JWT |
| Response Format | JSON |
| Pagination | `pagina` (page) + `limite` (limit, default 100) |
| Rate Limits | 3 req/sec, 120,000 req/day per account |
| Date Filter Max Range | 1 year |

---

## 2. Authentication

### OAuth 2.0 Flow
1. **Authorization**: Redirect user to `https://bling.com.br/Api/v3/oauth/authorize?response_type=code&client_id={CLIENT_ID}&state={RANDOM_STATE}`
2. **Callback**: Bling redirects back with `?code={AUTHORIZATION_CODE}&state={STATE}` (code expires in 1 min)
3. **Token Exchange**: POST `https://api.bling.com.br/Api/v3/oauth/token` with `grant_type=authorization_code&code={CODE}`, Basic auth header with base64(`client_id:client_secret`)
4. **JWT Migration**: Include header `enable-jwt: 1` on all token requests and API calls (opaque tokens are deprecated)
5. **Access Token**: Expires in 6 hours (21600s). Use `Authorization: Bearer {ACCESS_TOKEN}`
6. **Refresh Token**: Expires in 30 days. POST same endpoint with `grant_type=refresh_token&refresh_token={REFRESH_TOKEN}`

### Token Revocation
- POST `/oauth/revoke` with `token={TOKEN}&token_type_hint={access_token|refresh_token}`
- Advanced: add `revoke_action=logout|uninstall` and `revoke_target=user|company`

### Key Headers (all API requests)
```
Authorization: Bearer {JWT_ACCESS_TOKEN}
Content-Type: application/json
enable-jwt: 1
```

---

## 3. Rate Limits & IP Blocking

| Rule | Limit |
|------|-------|
| Requests per second | 3 |
| Requests per day | 120,000 |
| IP block: errors in 10s | 300 errors → 10 min block |
| IP block: requests in 10s | 600 requests → 10 min block |
| IP block: /oauth/token in 60s | 20 requests → 60 min block |

Response: HTTP `429` with `TOO_MANY_REQUESTS` error type.

---

## 4. Error Handling

| HTTP Code | Error Type | Description |
|-----------|-----------|-------------|
| 400 | `VALIDATION_ERROR` | Field validation failure |
| 400 | `MISSING_REQUIRED_FIELD_ERROR` | Required field missing |
| 400 | `UNKNOWN_ERROR` | Operation could not be completed |
| 401 | `invalid_token` | Access token invalid or expired |
| 403 | `insufficient_scope` | Token lacks required scope |
| 404 | `RESOURCE_NOT_FOUND` | Endpoint or resource not found |
| 429 | `TOO_MANY_REQUESTS` | Rate limit exceeded |
| 500 | `SERVER_ERROR` | Internal server error |

Error response structure:
```json
{
  "error": {
    "type": "ERROR_TYPE",
    "message": "Human-readable message",
    "description": "Detailed description"
  }
}
```

---

## 5. Webhooks

### Available Resources
| Resource | Scope | Actions |
|----------|-------|---------|
| Pedido de Venda (Sales Order) | `order` | created, updated, deleted |
| Produto (Product) | `product` | created, updated, deleted |
| Estoque (Stock) | `stock` | created, updated, deleted |
| Estoque Virtual | `virtual_stock` | updated |
| Produto Fornecedor | `product_supplier` | created, updated, deleted |
| Nota Fiscal (NFe) | `invoice` | created, updated, deleted |
| Nota Fiscal Consumidor (NFCe) | `consumer_invoice` | created, updated, deleted |

### Webhook Payload Structure
```json
{
  "eventId": "UUID",
  "date": "ISO 8601",
  "version": "v1",
  "event": "resource.action",
  "companyId": "hash",
  "data": { ... }
}
```

### Authentication
- Signature via `X-Bling-Signature-256` header (HMAC-SHA256 of payload with client_secret)
- Validate: generate HMAC of payload body with client_secret, compare with header (strip `sha256=` prefix)

### Delivery
- Retries over 3 days with increasing intervals
- Must respond with 2xx within 5 seconds
- After exhausting retries, webhook is auto-disabled
- Events may arrive out of order
- Must handle idempotency (same event may arrive twice)

---

## 6. Complete API Surface — 47 Resource Groups, 254 Endpoints

### 6.1 Anuncios (Listings/Ads) — 7 endpoints
| Method | Path | Description |
|--------|------|-------------|
| GET | `/anuncios` | List ads |
| POST | `/anuncios` | Create ad |
| GET | `/anuncios/{idAnuncio}` | Get ad |
| PUT | `/anuncios/{idAnuncio}` | Update ad |
| DELETE | `/anuncios/{idAnuncio}` | Delete ad |
| POST | `/anuncios/{idAnuncio}/publicar` | Publish ad |
| POST | `/anuncios/{idAnuncio}/pausar` | Pause ad |

### 6.2 Anuncios - Categorias — 2 endpoints
| Method | Path | Description |
|--------|------|-------------|
| GET | `/anuncios/categorias` | List ad categories |
| GET | `/anuncios/categorias/{idCategoria}` | Get ad category |

### 6.3 Borderos — 2 endpoints
| Method | Path | Description |
|--------|------|-------------|
| GET | `/borderos/{idBordero}` | Get bordero |
| DELETE | `/borderos/{idBordero}` | Delete bordero |

### 6.4 Caixas e Bancos (Cash & Banks) — 5 endpoints
| Method | Path | Description |
|--------|------|-------------|
| GET | `/caixas` | List cash/bank entries |
| POST | `/caixas` | Create entry |
| GET | `/caixas/{idCaixa}` | Get entry |
| PUT | `/caixas/{idCaixa}` | Update entry |
| DELETE | `/caixas/{idCaixa}` | Delete entry |

### 6.5 Campos Customizados (Custom Fields) — 8 endpoints
| Method | Path | Description |
|--------|------|-------------|
| GET | `/campos-customizados/modulos` | List modules with custom fields |
| GET | `/campos-customizados/tipos` | List custom field types |
| GET | `/campos-customizados/modulos/{idModulo}` | Get custom fields by module |
| GET | `/campos-customizados/{idCampoCustomizado}` | Get custom field |
| PUT | `/campos-customizados/{idCampoCustomizado}` | Update custom field |
| DELETE | `/campos-customizados/{idCampoCustomizado}` | Delete custom field |
| POST | `/campos-customizados` | Create custom field |
| PATCH | `/campos-customizados/{idCampoCustomizado}/situacoes` | Toggle status |

### 6.6 Canais de Venda (Sales Channels) — 3 endpoints
| Method | Path | Description |
|--------|------|-------------|
| GET | `/canais-venda` | List sales channels |
| GET | `/canais-venda/{idCanalVenda}` | Get sales channel |
| GET | `/canais-venda/tipos` | List sales channel types |

### 6.7 Categorias - Lojas (Store Categories) — 5 endpoints
| Method | Path | Description |
|--------|------|-------------|
| GET | `/categorias/lojas` | List store categories linked to products |
| POST | `/categorias/lojas` | Create store-product category link |
| GET | `/categorias/lojas/{idCategoriaLoja}` | Get link |
| PUT | `/categorias/lojas/{idCategoriaLoja}` | Update link |
| DELETE | `/categorias/lojas/{idCategoriaLoja}` | Remove link |

### 6.8 Categorias - Produtos (Product Categories) — 5 endpoints
| Method | Path | Description |
|--------|------|-------------|
| GET | `/categorias/produtos` | List product categories |
| POST | `/categorias/produtos` | Create product category |
| GET | `/categorias/produtos/{idCategoriaProduto}` | Get product category |
| PUT | `/categorias/produtos/{idCategoriaProduto}` | Update product category |
| DELETE | `/categorias/produtos/{idCategoriaProduto}` | Delete product category |

### 6.9 Categorias - Receitas e Despesas (Revenue/Expense Categories) — 6 endpoints
| Method | Path | Description |
|--------|------|-------------|
| GET | `/categorias/receitas-despesas` | List categories |
| POST | `/categorias/receitas-despesas` | Create category |
| DELETE | `/categorias/receitas-despesas` | Bulk delete categories |
| GET | `/categorias/receitas-despesas/{idCategoria}` | Get category |
| PUT | `/categorias/receitas-despesas/{idCategoria}` | Update category |
| DELETE | `/categorias/receitas-despesas/{idCategoria}` | Delete category |

### 6.10 Contas Financeiras (Financial Accounts) — 2 endpoints
| Method | Path | Description |
|--------|------|-------------|
| GET | `/contas-contabeis` | List financial accounts |
| GET | `/contas-contabeis/{idContaContabil}` | Get financial account |

### 6.11 Contas a Pagar (Accounts Payable) — 6 endpoints
| Method | Path | Description |
|--------|------|-------------|
| GET | `/contas/pagar` | List payables |
| POST | `/contas/pagar` | Create payable |
| GET | `/contas/pagar/{idContaPagar}` | Get payable |
| PUT | `/contas/pagar/{idContaPagar}` | Update payable |
| DELETE | `/contas/pagar/{idContaPagar}` | Delete payable |
| POST | `/contas/pagar/{idContaPagar}/baixar` | Record payment |

### 6.12 Contas a Receber (Accounts Receivable) — 8 endpoints
| Method | Path | Description |
|--------|------|-------------|
| GET | `/contas/receber` | List receivables |
| POST | `/contas/receber` | Create receivable |
| GET | `/contas/receber/{idContaReceber}` | Get receivable |
| PUT | `/contas/receber/{idContaReceber}` | Update receivable |
| DELETE | `/contas/receber/{idContaReceber}` | Delete receivable |
| POST | `/contas/receber/{idContaReceber}/baixar` | Record receipt |
| GET | `/contas/receber/boletos` | List boletos |
| POST | `/contas/receber/boletos/cancelar` | Cancel boletos |

### 6.13 Contatos (Contacts) — 10 endpoints
| Method | Path | Description |
|--------|------|-------------|
| GET | `/contatos` | List contacts |
| POST | `/contatos` | Create contact |
| DELETE | `/contatos` | Bulk delete contacts |
| GET | `/contatos/{idContato}` | Get contact |
| PUT | `/contatos/{idContato}` | Update contact |
| DELETE | `/contatos/{idContato}` | Delete contact |
| GET | `/contatos/{idContato}/tipos` | Get contact types for a contact |
| GET | `/contatos/consumidor-final` | Get "Consumidor Final" data |
| PATCH | `/contatos/{idContato}/situacoes` | Toggle contact status |
| POST | `/contatos/situacoes` | Bulk toggle contact status |

### 6.14 Contatos - Tipos (Contact Types) — 1 endpoint
| Method | Path | Description |
|--------|------|-------------|
| GET | `/contatos/tipos` | List contact types |

### 6.15 Contratos (Contracts) — 5 endpoints
| Method | Path | Description |
|--------|------|-------------|
| GET | `/contratos` | List contracts |
| POST | `/contratos` | Create contract |
| GET | `/contratos/{idContrato}` | Get contract |
| PUT | `/contratos/{idContrato}` | Update contract |
| DELETE | `/contratos/{idContrato}` | Delete contract |

### 6.16 Depositos (Warehouses) — 4 endpoints
| Method | Path | Description |
|--------|------|-------------|
| GET | `/depositos` | List warehouses |
| POST | `/depositos` | Create warehouse |
| GET | `/depositos/{idDeposito}` | Get warehouse |
| PUT | `/depositos/{idDeposito}` | Update warehouse |

### 6.17 Empresas (Companies) — 1 endpoint
| Method | Path | Description |
|--------|------|-------------|
| GET | `/empresas/me/dados-basicos` | Get company basic info |

### 6.18 Estoques (Inventory) — 3 endpoints
| Method | Path | Description |
|--------|------|-------------|
| GET | `/estoques/saldos` | Get stock balances |
| GET | `/estoques/saldos/{idDeposito}` | Get stock balances by warehouse |
| POST | `/estoques` | Create stock entry |

### 6.19 Formas de Pagamentos (Payment Methods) — 7 endpoints
| Method | Path | Description |
|--------|------|-------------|
| GET | `/formas-pagamentos` | List payment methods |
| POST | `/formas-pagamentos` | Create payment method |
| GET | `/formas-pagamentos/{idFormaPagamento}` | Get payment method |
| PUT | `/formas-pagamentos/{idFormaPagamento}` | Update payment method |
| DELETE | `/formas-pagamentos/{idFormaPagamento}` | Delete payment method |
| PATCH | `/formas-pagamentos/{idFormaPagamento}/padrao` | Set as default |
| PATCH | `/formas-pagamentos/{idFormaPagamento}/situacao` | Toggle status |

### 6.20 Grupos de Produtos (Product Groups) — 6 endpoints
| Method | Path | Description |
|--------|------|-------------|
| GET | `/grupos-produtos` | List product groups |
| POST | `/grupos-produtos` | Create product group |
| DELETE | `/grupos-produtos` | Bulk delete product groups |
| GET | `/grupos-produtos/{idGrupoProduto}` | Get product group |
| PUT | `/grupos-produtos/{idGrupoProduto}` | Update product group |
| DELETE | `/grupos-produtos/{idGrupoProduto}` | Delete product group |

### 6.21 Homologacao — 5 endpoints
| Method | Path | Description |
|--------|------|-------------|
| GET | `/homologacao/produtos` | Get homologation product |
| POST | `/homologacao/produtos` | Create homologation product |
| PUT | `/homologacao/produtos/{idProdutoHomologacao}` | Update homologation product |
| DELETE | `/homologacao/produtos/{idProdutoHomologacao}` | Delete homologation product |
| PATCH | `/homologacao/produtos/{idProdutoHomologacao}/situacoes` | Toggle status |

### 6.22 Logisticas (Logistics) — 5 endpoints
| Method | Path | Description |
|--------|------|-------------|
| GET | `/logisticas` | List logistics |
| POST | `/logisticas` | Create logistics |
| GET | `/logisticas/{idLogistica}` | Get logistics |
| PUT | `/logisticas/{idLogistica}` | Update logistics |
| DELETE | `/logisticas/{idLogistica}` | Delete logistics |

### 6.23 Logisticas - Etiquetas (Shipping Labels) — 1 endpoint
| Method | Path | Description |
|--------|------|-------------|
| GET | `/logisticas/etiquetas` | Get shipping labels |

### 6.24 Logisticas - Objetos (Shipping Objects) — 4 endpoints
| Method | Path | Description |
|--------|------|-------------|
| GET | `/logisticas/objetos/{idObjeto}` | Get shipping object |
| PUT | `/logisticas/objetos/{idObjeto}` | Update shipping object |
| DELETE | `/logisticas/objetos/{idObjeto}` | Delete shipping object |
| POST | `/logisticas/objetos` | Create shipping object |

### 6.25 Logisticas - Remessas (Shipments) — 5 endpoints
| Method | Path | Description |
|--------|------|-------------|
| GET | `/logisticas/remessas/{idRemessa}` | Get shipment |
| PUT | `/logisticas/remessas/{idRemessa}` | Update shipment |
| DELETE | `/logisticas/remessas/{idRemessa}` | Delete shipment |
| GET | `/logisticas/{idLogistica}/remessas` | List shipments for logistics |
| POST | `/logisticas/remessas` | Create shipment |

### 6.26 Logisticas - Servicos (Logistics Services) — 5 endpoints
| Method | Path | Description |
|--------|------|-------------|
| GET | `/logisticas/servicos` | List logistics services |
| POST | `/logisticas/servicos` | Create logistics service |
| GET | `/logisticas/servicos/{idLogisticaServico}` | Get logistics service |
| PUT | `/logisticas/servicos/{idLogisticaServico}` | Update logistics service |
| PATCH | `/logisticas/{idLogisticaServico}/situacoes` | Toggle service status |

### 6.27 Naturezas de Operacoes (Operation Natures) — 2 endpoints
| Method | Path | Description |
|--------|------|-------------|
| GET | `/naturezas-operacoes` | List operation natures |
| POST | `/naturezas-operacoes/{idNaturezaOperacao}/obter-tributacao` | Get tax rules |

### 6.28 Notas Fiscais Eletronicas - NFe (Electronic Invoices) — 11 endpoints
| Method | Path | Description |
|--------|------|-------------|
| GET | `/nfe` | List NFe |
| POST | `/nfe` | Create NFe |
| DELETE | `/nfe` | Bulk delete NFe |
| GET | `/nfe/{idNotaFiscal}` | Get NFe |
| PUT | `/nfe/{idNotaFiscal}` | Update NFe |
| POST | `/nfe/{idNotaFiscal}/enviar` | Submit NFe to SEFAZ |
| POST | `/nfe/{idNotaFiscal}/lancar-contas` | Post NFe to accounts |
| POST | `/nfe/{idNotaFiscal}/estornar-contas` | Reverse NFe accounts |
| POST | `/nfe/{idNotaFiscal}/lancar-estoque` | Post NFe to default warehouse |
| POST | `/nfe/{idNotaFiscal}/lancar-estoque/{idDeposito}` | Post NFe to specific warehouse |
| POST | `/nfe/{idNotaFiscal}/estornar-estoque` | Reverse NFe stock |

### 6.29 Notas Fiscais de Consumidor - NFCe (Consumer Invoices) — 10 endpoints
| Method | Path | Description |
|--------|------|-------------|
| GET | `/nfce` | List NFCe |
| POST | `/nfce` | Create NFCe |
| GET | `/nfce/{idNotaFiscalConsumidor}` | Get NFCe |
| PUT | `/nfce/{idNotaFiscalConsumidor}` | Update NFCe |
| POST | `/nfce/{idNotaFiscalConsumidor}/enviar` | Submit NFCe |
| POST | `/nfce/{idNotaFiscalConsumidor}/lancar-contas` | Post to accounts |
| POST | `/nfce/{idNotaFiscalConsumidor}/estornar-contas` | Reverse accounts |
| POST | `/nfce/{idNotaFiscalConsumidor}/lancar-estoque` | Post to default warehouse |
| POST | `/nfce/{idNotaFiscalConsumidor}/lancar-estoque/{idDeposito}` | Post to specific warehouse |
| POST | `/nfce/{idNotaFiscalConsumidor}/estornar-estoque` | Reverse stock |

### 6.30 Notas Fiscais de Servico - NFSe (Service Invoices) — 8 endpoints
| Method | Path | Description |
|--------|------|-------------|
| GET | `/nfse` | List NFSe |
| POST | `/nfse` | Create NFSe |
| GET | `/nfse/{idNotaServico}` | Get NFSe |
| DELETE | `/nfse/{idNotaServico}` | Delete NFSe |
| POST | `/nfse/{idNotaServico}/enviar` | Submit NFSe |
| POST | `/nfse/{idNotaServico}/cancelar` | Cancel NFSe |
| GET | `/nfse/configuracoes` | Get NFSe settings |
| PUT | `/nfse/configuracoes` | Update NFSe settings |

### 6.31 Notificacoes (Notifications) — 3 endpoints
| Method | Path | Description |
|--------|------|-------------|
| GET | `/notificacoes` | List notifications |
| POST | `/notificacoes/{idNotificacao}/confirmar-leitura` | Mark as read |
| GET | `/notificacoes/quantidade` | Get notification count |

### 6.32 Ordens de Producao (Production Orders) — 7 endpoints
| Method | Path | Description |
|--------|------|-------------|
| GET | `/ordens-producao` | List production orders |
| POST | `/ordens-producao` | Create production order |
| GET | `/ordens-producao/{idOrdemProducao}` | Get production order |
| PUT | `/ordens-producao/{idOrdemProducao}` | Update production order |
| DELETE | `/ordens-producao/{idOrdemProducao}` | Delete production order |
| PUT | `/ordens-producao/{idOrdemProducao}/situacoes` | Change status |
| POST | `/ordens-producao/gerar-sob-demanda` | Generate on-demand |

### 6.33 Pedidos - Compras (Purchase Orders) — 10 endpoints
| Method | Path | Description |
|--------|------|-------------|
| GET | `/pedidos/compras` | List purchase orders |
| POST | `/pedidos/compras` | Create purchase order |
| GET | `/pedidos/compras/{idPedidoCompra}` | Get purchase order |
| PUT | `/pedidos/compras/{idPedidoCompra}` | Update purchase order |
| DELETE | `/pedidos/compras/{idPedidoCompra}` | Delete purchase order |
| PATCH | `/pedidos/compras/{idPedidoCompra}/situacoes` | Change status |
| POST | `/pedidos/compras/{idPedidoCompra}/lancar-contas` | Post to accounts |
| POST | `/pedidos/compras/{idPedidoCompra}/estornar-contas` | Reverse accounts |
| POST | `/pedidos/compras/{idPedidoCompra}/lancar-estoque` | Post to stock |
| POST | `/pedidos/compras/{idPedidoCompra}/estornar-estoque` | Reverse stock |

### 6.34 Pedidos - Vendas (Sales Orders) — 14 endpoints
| Method | Path | Description |
|--------|------|-------------|
| GET | `/pedidos/vendas` | List sales orders |
| POST | `/pedidos/vendas` | Create sales order |
| DELETE | `/pedidos/vendas` | Bulk delete sales orders |
| GET | `/pedidos/vendas/{idPedidoVenda}` | Get sales order |
| PUT | `/pedidos/vendas/{idPedidoVenda}` | Update sales order |
| DELETE | `/pedidos/vendas/{idPedidoVenda}` | Delete sales order |
| PATCH | `/pedidos/vendas/{idPedidoVenda}/situacoes/{idSituacao}` | Change status |
| POST | `/pedidos/vendas/{idPedidoVenda}/lancar-estoque/{idDeposito}` | Post to warehouse |
| POST | `/pedidos/vendas/{idPedidoVenda}/lancar-estoque` | Post to default warehouse |
| POST | `/pedidos/vendas/{idPedidoVenda}/estornar-estoque` | Reverse stock |
| POST | `/pedidos/vendas/{idPedidoVenda}/lancar-contas` | Post to accounts |
| POST | `/pedidos/vendas/{idPedidoVenda}/estornar-contas` | Reverse accounts |
| POST | `/pedidos/vendas/{idPedidoVenda}/gerar-nfe` | Generate NFe from order |
| POST | `/pedidos/vendas/{idPedidoVenda}/gerar-nfce` | Generate NFCe from order |

### 6.35 Produtos (Products) — 9 endpoints
| Method | Path | Description |
|--------|------|-------------|
| GET | `/produtos` | List products |
| POST | `/produtos` | Create product |
| DELETE | `/produtos` | Bulk delete products |
| GET | `/produtos/{idProduto}` | Get product |
| PUT | `/produtos/{idProduto}` | Update product |
| DELETE | `/produtos/{idProduto}` | Delete product |
| PATCH | `/produtos/{idProduto}` | Partial update product |
| PATCH | `/produtos/{idProduto}/situacoes` | Toggle status |
| POST | `/produtos/situacoes` | Bulk toggle status |

### 6.36 Produtos - Estruturas (Product Structures/BOM) — 6 endpoints
| Method | Path | Description |
|--------|------|-------------|
| GET | `/produtos/estruturas/{idProdutoEstrutura}` | Get product structure |
| PUT | `/produtos/estruturas/{idProdutoEstrutura}` | Update structure |
| POST | `/produtos/estruturas/{idProdutoEstrutura}/componentes` | Add components |
| DELETE | `/produtos/estruturas/{idProdutoEstrutura}/componentes` | Remove components |
| PATCH | `/produtos/estruturas/{idProdutoEstrutura}/componentes/{idComponente}` | Update component |
| DELETE | `/produtos/estruturas` | Bulk delete structures |

### 6.37 Produtos - Fornecedores (Product Suppliers) — 5 endpoints
| Method | Path | Description |
|--------|------|-------------|
| GET | `/produtos/fornecedores` | List product-suppliers |
| POST | `/produtos/fornecedores` | Create product-supplier |
| GET | `/produtos/fornecedores/{idProdutoFornecedor}` | Get product-supplier |
| PUT | `/produtos/fornecedores/{idProdutoFornecedor}` | Update product-supplier |
| DELETE | `/produtos/fornecedores/{idProdutoFornecedor}` | Delete product-supplier |

### 6.38 Produtos - Lojas (Product-Store Links) — 5 endpoints
| Method | Path | Description |
|--------|------|-------------|
| GET | `/produtos/lojas` | List product-store links |
| POST | `/produtos/lojas` | Create link |
| GET | `/produtos/lojas/{idProdutoLoja}` | Get link |
| PUT | `/produtos/lojas/{idProdutoLoja}` | Update link |
| DELETE | `/produtos/lojas/{idProdutoLoja}` | Remove link |

### 6.39 Produtos - Lotes (Product Lots/Batches) — 8 endpoints
| Method | Path | Description |
|--------|------|-------------|
| GET | `/produtos/lotes` | List product lots |
| PUT | `/produtos/lotes` | Save product lots |
| DELETE | `/produtos/lotes` | Delete product lots |
| GET | `/produtos/lotes/{idLote}` | Get lot |
| PUT | `/produtos/lotes/{idLote}` | Update lot |
| GET | `/produtos/lotes/controla-lote` | Check lot control |
| POST | `/produtos/{idProduto}/lotes/controla-lote/desativar` | Disable lot control |
| PATCH | `/produtos/lotes/{idLote}/status` | Change lot status |

### 6.40 Produtos - Lotes Lancamentos (Lot Entries) — 8 endpoints
| Method | Path | Description |
|--------|------|-------------|
| GET | `/produtos/lotes/{idLote}/lancamentos` | List lot entries |
| POST | `/produtos/lotes/{idLote}/lancamentos` | Create lot entry |
| GET | `/produtos/lotes/lancamentos/{idLancamento}` | Get lot entry |
| PATCH | `/produtos/lotes/lancamentos/{idLancamento}` | Update lot entry note |
| GET | `/produtos/{idProduto}/lotes/{idLote}/depositos/{idDeposito}/saldo` | Get lot balance |
| GET | `/produtos/{idProduto}/lotes/depositos/{idDeposito}/saldo` | Get all lot balances by warehouse |
| GET | `/produtos/{idProduto}/lotes/depositos/{idDeposito}/saldo/soma` | Sum lot balances by warehouse |
| GET | `/produtos/{idProduto}/lotes/saldo/soma` | Total lot balance |

### 6.41 Produtos - Variacoes (Product Variations) — 3 endpoints
| Method | Path | Description |
|--------|------|-------------|
| GET | `/produtos/variacoes/{idProdutoPai}` | Get product with variations |
| POST | `/produtos/variacoes/atributos/gerar-combinacoes` | Generate variation combinations |
| PATCH | `/produtos/variacoes/{idProdutoPai}/atributos` | Rename variation attributes |

### 6.42 Propostas Comerciais (Commercial Proposals) — 7 endpoints
| Method | Path | Description |
|--------|------|-------------|
| GET | `/propostas-comerciais` | List proposals |
| POST | `/propostas-comerciais` | Create proposal |
| DELETE | `/propostas-comerciais` | Bulk delete proposals |
| GET | `/propostas-comerciais/{idPropostaComercial}` | Get proposal |
| PUT | `/propostas-comerciais/{idPropostaComercial}` | Update proposal |
| DELETE | `/propostas-comerciais/{idPropostaComercial}` | Delete proposal |
| PATCH | `/propostas-comerciais/{idPropostaComercial}/situacoes` | Change status |

### 6.43 Servicos (Services) — implied by NFSe, no standalone endpoints

### 6.44 Situacoes (Statuses/Workflow) — 4 endpoints
| Method | Path | Description |
|--------|------|-------------|
| GET | `/situacoes/{idSituacao}` | Get status |
| PUT | `/situacoes/{idSituacao}` | Update status |
| DELETE | `/situacoes/{idSituacao}` | Delete status |
| POST | `/situacoes` | Create status |

### 6.45 Situacoes - Modulos (Status Modules) — 4 endpoints
| Method | Path | Description |
|--------|------|-------------|
| GET | `/situacoes/modulos` | List modules |
| GET | `/situacoes/modulos/{idModuloSistema}` | Get statuses by module |
| GET | `/situacoes/modulos/{idModuloSistema}/acoes` | Get module actions |
| GET | `/situacoes/modulos/{idModuloSistema}/transicoes` | Get module transitions |

### 6.46 Situacoes - Transicoes (Status Transitions) — 4 endpoints
| Method | Path | Description |
|--------|------|-------------|
| GET | `/situacoes/transicoes/{idTransicao}` | Get transition |
| PUT | `/situacoes/transicoes/{idTransicao}` | Update transition |
| DELETE | `/situacoes/transicoes/{idTransicao}` | Delete transition |
| POST | `/situacoes/transicoes` | Create transition |

### 6.47 Usuarios (Users) — 3 endpoints
| Method | Path | Description |
|--------|------|-------------|
| POST | `/usuarios/recuperar-senha` | Password recovery |
| PATCH | `/usuarios/redefinir-senha` | Reset password |
| GET | `/usuarios/verificar-hash` | Validate hash |

### 6.48 Vendedores (Sellers) — 2 endpoints
| Method | Path | Description |
|--------|------|-------------|
| GET | `/vendedores` | List sellers |
| GET | `/vendedores/{idVendedor}` | Get seller |

---

## 7. Pagination & Best Practices

- **Pagination**: Use `pagina` (1-indexed) and `limite` (default 100) query params
- **Date filters**: Use `dataInicial`/`dataFinal` or `dataAlteracaoInicial`/`dataAlteracaoFinal`; max 1 year range
- **Error handling**: Check HTTP status; 4xx = client error, 5xx = server error
- **Security**: Keep `client_secret`, `access_token`, `refresh_token` secret; use HTTPS; validate `state` param; make token requests server-to-server

---

## 8. Summary Statistics

| Metric | Count |
|--------|-------|
| Resource Groups (Tags) | 47 |
| URL Paths | 159 |
| Total Endpoints | 254 |
| Schemas/Models | 398 |
| GET endpoints | ~95 |
| POST endpoints | ~75 |
| PUT endpoints | ~35 |
| PATCH endpoints | ~20 |
| DELETE endpoints | ~29 |

### Largest Resource Groups
1. Pedidos - Vendas (Sales Orders): 14 endpoints
2. Notas Fiscais Eletronicas (NFe): 11 endpoints
3. Contatos (Contacts): 10 endpoints
4. Notas Fiscais Consumidor (NFCe): 10 endpoints
5. Pedidos - Compras (Purchase Orders): 10 endpoints
6. Produtos (Products): 9 endpoints
