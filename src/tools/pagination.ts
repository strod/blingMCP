import type { BlingClient, BlingRequestConfig } from '../http/bling-client.js';

const DEFAULT_LIMIT = 100;
const MAX_PAGES = 50; // Safety cap to prevent infinite loops

interface PaginatedResponse {
  data?: unknown[];
  [key: string]: unknown;
}

export interface PaginationResult {
  data: unknown[];
  totalPages: number;
  totalItems: number;
}

/**
 * Fetches all pages of a paginated Bling API endpoint.
 * Pages are fetched sequentially to respect rate limits.
 * Stops when a page returns fewer items than the limit or MAX_PAGES is reached.
 */
export async function fetchAllPages(
  client: BlingClient,
  config: Omit<BlingRequestConfig, 'params'> & { params: Record<string, unknown> },
): Promise<PaginationResult> {
  const allData: unknown[] = [];
  const limite = (config.params['limite'] as number) || DEFAULT_LIMIT;
  let pagina = 1;
  let totalPages = 0;

  while (pagina <= MAX_PAGES) {
    const pageParams = { ...config.params, pagina, limite };
    const response = await client.request<PaginatedResponse>({
      ...config,
      params: pageParams,
    });

    totalPages++;
    const pageData = response?.data;

    if (!Array.isArray(pageData) || pageData.length === 0) {
      break;
    }

    allData.push(...pageData);

    // Stop if this page had fewer items than requested (last page)
    if (pageData.length < limite) {
      break;
    }

    pagina++;
  }

  return {
    data: allData,
    totalPages,
    totalItems: allData.length,
  };
}
