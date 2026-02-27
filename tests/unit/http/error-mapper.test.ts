import { describe, it, expect } from 'vitest';
import { ErrorMapper, BlingApiError, type BlingErrorBody } from '../../../src/http/error-mapper.js';

describe('ErrorMapper', () => {
  const mapper = new ErrorMapper();

  describe('toMcpError', () => {
    it('should map VALIDATION_ERROR with hint', () => {
      const body: BlingErrorBody = {
        error: {
          type: 'VALIDATION_ERROR',
          message: 'Não foi possível executar a operação',
          description: 'Ocorreu um erro ao validar os dados recebidos.',
        },
      };

      const result = mapper.toMcpError(400, body);

      expect(result.isError).toBe(true);
      expect(result.content[0]!.text).toContain('VALIDATION_ERROR');
      expect(result.content[0]!.text).toContain('400');
      expect(result.content[0]!.text).toContain('Check the field values');
    });

    it('should map invalid_token with re-auth hint', () => {
      const body: BlingErrorBody = {
        error: {
          type: 'invalid_token',
          message: 'invalid_token',
          description: 'The access token provided has expired',
        },
      };

      const result = mapper.toMcpError(401, body);

      expect(result.content[0]!.text).toContain('invalid_token');
      expect(result.content[0]!.text).toContain('bling_auth');
      expect(result.content[0]!.text).toContain('authorize');
    });

    it('should map insufficient_scope', () => {
      const body: BlingErrorBody = {
        error: {
          type: 'insufficient_scope',
          message: 'insufficient_scope',
          description: 'The request requires higher privileges',
        },
      };

      const result = mapper.toMcpError(403, body);
      expect(result.content[0]!.text).toContain('scope permissions');
    });

    it('should map RESOURCE_NOT_FOUND', () => {
      const body: BlingErrorBody = {
        error: {
          type: 'RESOURCE_NOT_FOUND',
          message: 'Recurso não encontrado',
        },
      };

      const result = mapper.toMcpError(404, body);
      expect(result.content[0]!.text).toContain('RESOURCE_NOT_FOUND');
      expect(result.content[0]!.text).toContain('Verify the ID');
    });

    it('should map TOO_MANY_REQUESTS with limit info', () => {
      const body: BlingErrorBody = {
        error: {
          type: 'TOO_MANY_REQUESTS',
          message: 'Limite de requisições atingido.',
          description: 'O limite de requisições por segundo foi atingido.',
          limit: 3,
          period: 'second',
        },
      };

      const result = mapper.toMcpError(429, body);
      expect(result.content[0]!.text).toContain('TOO_MANY_REQUESTS');
      expect(result.content[0]!.text).toContain('retry automatically');
    });

    it('should map SERVER_ERROR', () => {
      const body: BlingErrorBody = {
        error: {
          type: 'SERVER_ERROR',
          message: 'Não foi possível executar a operação',
          description: 'Um erro interno ocorreu.',
        },
      };

      const result = mapper.toMcpError(500, body);
      expect(result.content[0]!.text).toContain('SERVER_ERROR');
      expect(result.content[0]!.text).toContain('Try again');
    });

    it('should include field details when present (legacy format)', () => {
      const body: BlingErrorBody = {
        error: {
          type: 'VALIDATION_ERROR',
          message: 'Validation failed',
          fields: [
            { name: 'nome', message: 'Campo obrigatório' },
            { name: 'preco', message: 'Deve ser positivo' },
          ],
        },
      };

      const result = mapper.toMcpError(400, body);
      expect(result.content[0]!.text).toContain('nome: Campo obrigatório');
      expect(result.content[0]!.text).toContain('preco: Deve ser positivo');
    });

    it('should include field details in Bling API v3 format (code, msg, element)', () => {
      const body: BlingErrorBody = {
        error: {
          type: 'VALIDATION_ERROR',
          message: 'Não foi possível salvar o contato',
          description: 'O contato não pode ser salvo, pois ocorreram problemas em sua validação.',
          fields: [
            { code: 49, msg: 'O campo CPF/CNPJ é inválido', element: 'cpf_cnpj', namespace: '' },
            { code: 30, msg: 'O campo e-mail é obrigatório', element: 'email' },
          ],
        },
      };

      const result = mapper.toMcpError(400, body);
      expect(result.content[0]!.text).toContain('cpf_cnpj: O campo CPF/CNPJ é inválido');
      expect(result.content[0]!.text).toContain('email: O campo e-mail é obrigatório');
    });

    it('should handle unknown error body gracefully', () => {
      const result = mapper.toMcpError(500, { unexpected: 'format' });

      expect(result.isError).toBe(true);
      expect(result.content[0]!.text).toContain('UNKNOWN');
      expect(result.content[0]!.text).toContain('500');
    });

    it('should handle null body', () => {
      const result = mapper.toMcpError(502, null);
      expect(result.isError).toBe(true);
      expect(result.content[0]!.text).toContain('UNKNOWN');
    });

    it('should handle unknown error types with generic hint', () => {
      const body: BlingErrorBody = {
        error: {
          type: 'SOME_NEW_ERROR',
          message: 'Something new',
        },
      };

      const result = mapper.toMcpError(400, body);
      expect(result.content[0]!.text).toContain('SOME_NEW_ERROR');
      expect(result.content[0]!.text).toContain('API documentation');
    });
  });

  describe('toMcpNetworkError', () => {
    it('should format network errors', () => {
      const result = mapper.toMcpNetworkError('ECONNREFUSED');
      expect(result.isError).toBe(true);
      expect(result.content[0]!.text).toContain('Network error');
      expect(result.content[0]!.text).toContain('ECONNREFUSED');
    });
  });
});

describe('BlingApiError', () => {
  it('should create from valid Bling error response', () => {
    const body: BlingErrorBody = {
      error: {
        type: 'VALIDATION_ERROR',
        message: 'Invalid data',
        description: 'Field X is required',
      },
    };

    const error = BlingApiError.fromResponse(400, body);
    expect(error.statusCode).toBe(400);
    expect(error.errorType).toBe('VALIDATION_ERROR');
    expect(error.errorMessage).toBe('Invalid data');
    expect(error.errorDescription).toBe('Field X is required');
    expect(error.errorBody).toEqual(body);
    expect(error.message).toContain('VALIDATION_ERROR');
  });

  it('should handle non-standard error body', () => {
    const error = BlingApiError.fromResponse(500, { something: 'else' });
    expect(error.statusCode).toBe(500);
    expect(error.errorType).toBe('UNKNOWN');
    expect(error.errorBody).toBeNull();
  });
});
