import { describe, it, expect } from 'vitest';
import { resolve } from 'node:path';
import { loadAndDereferenceSpec, extractEndpoints } from '../../../src/openapi/spec-loader.js';

const SPEC_PATH = resolve(__dirname, '../../../docs/bling-openapi.json');

describe('loadAndDereferenceSpec', () => {
  it('should load and dereference the OpenAPI spec', async () => {
    const spec = await loadAndDereferenceSpec(SPEC_PATH);

    expect(spec.openapi).toBe('3.0.0');
    expect(spec.info.title).toBe('Bling API');
    expect(spec.paths).toBeDefined();
    expect(Object.keys(spec.paths).length).toBeGreaterThan(100);
  });

  it('should resolve all $ref pointers', async () => {
    const spec = await loadAndDereferenceSpec(SPEC_PATH);

    // After dereferencing, parameters should have name/in directly
    const anunciosCategoriasGet = spec.paths['/anuncios/categorias']?.['get'];
    expect(anunciosCategoriasGet).toBeDefined();
    expect(anunciosCategoriasGet!.parameters).toBeDefined();

    // First param was a $ref to tipoIntegracao — should now be resolved
    const firstParam = anunciosCategoriasGet!.parameters![0] as { name: string; in: string };
    expect(firstParam.name).toBe('tipoIntegracao');
    expect(firstParam.in).toBe('query');
  });
});

describe('extractEndpoints', () => {
  it('should extract all 254 endpoints', async () => {
    const spec = await loadAndDereferenceSpec(SPEC_PATH);
    const endpoints = extractEndpoints(spec);

    expect(endpoints.length).toBe(254);
  });

  it('should skip the root path', async () => {
    const spec = await loadAndDereferenceSpec(SPEC_PATH);
    const endpoints = extractEndpoints(spec);

    const rootEndpoints = endpoints.filter((ep) => ep.path === '/');
    expect(rootEndpoints.length).toBe(0);
  });

  it('should resolve path parameters correctly', async () => {
    const spec = await loadAndDereferenceSpec(SPEC_PATH);
    const endpoints = extractEndpoints(spec);

    const getProduto = endpoints.find(
      (ep) => ep.path === '/produtos/{idProduto}' && ep.method === 'GET',
    );
    expect(getProduto).toBeDefined();
    expect(getProduto!.pathParams).toHaveLength(1);
    expect(getProduto!.pathParams[0]!.name).toBe('idProduto');
    expect(getProduto!.pathParams[0]!.required).toBe(true);
  });

  it('should resolve query parameters correctly', async () => {
    const spec = await loadAndDereferenceSpec(SPEC_PATH);
    const endpoints = extractEndpoints(spec);

    const listProdutos = endpoints.find(
      (ep) => ep.path === '/produtos' && ep.method === 'GET',
    );
    expect(listProdutos).toBeDefined();
    expect(listProdutos!.queryParams.length).toBeGreaterThan(0);

    const paginaParam = listProdutos!.queryParams.find((p) => p.name === 'pagina');
    expect(paginaParam).toBeDefined();
    expect(paginaParam!.type).toBe('integer');
  });

  it('should detect request body presence', async () => {
    const spec = await loadAndDereferenceSpec(SPEC_PATH);
    const endpoints = extractEndpoints(spec);

    const createProduto = endpoints.find(
      (ep) => ep.path === '/produtos' && ep.method === 'POST',
    );
    expect(createProduto).toBeDefined();
    expect(createProduto!.hasBody).toBe(true);

    const listProdutos = endpoints.find(
      (ep) => ep.path === '/produtos' && ep.method === 'GET',
    );
    expect(listProdutos!.hasBody).toBe(false);
  });

  it('should extract x-api-resource and x-api-action', async () => {
    const spec = await loadAndDereferenceSpec(SPEC_PATH);
    const endpoints = extractEndpoints(spec);

    const listAnuncios = endpoints.find(
      (ep) => ep.path === '/anuncios' && ep.method === 'GET',
    );
    expect(listAnuncios).toBeDefined();
    expect(listAnuncios!.xApiResource).toBe('Anuncios');
    expect(listAnuncios!.xApiAction).toBe('ObterMultiplos');
  });

  it('should handle endpoints without x-api-resource/x-api-action', async () => {
    const spec = await loadAndDereferenceSpec(SPEC_PATH);
    const endpoints = extractEndpoints(spec);

    const notificacoes = endpoints.find(
      (ep) => ep.path === '/notificacoes' && ep.method === 'GET',
    );
    expect(notificacoes).toBeDefined();
    expect(notificacoes!.xApiResource).toBeNull();
    expect(notificacoes!.xApiAction).toBeNull();
  });
});
