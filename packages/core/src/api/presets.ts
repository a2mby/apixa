import type { ResourcePagination } from "../types/definition.js";
import {
  buildPagination,
  checkPagination,
  type PresetTable,
  type ResolvedPagination,
} from "./pagination.js";

/** Strapi REST: `{ data, meta: { pagination } }`, queried as `pagination[page]`. */
export const STRAPI = {
  page: {
    fields: {
      data: "data",
      total: "meta.pagination.total",
      page: "meta.pagination.page",
      pageSize: "meta.pagination.pageSize",
    },
    params: { page: "pagination[page]", pageSize: "pagination[pageSize]" },
  },
} satisfies PresetTable[string];

/**
 * Backend presets are data only: field paths and query names, never code. A preset ships only for
 * a shape that is a pure field mapping. Each names one concrete package / envelope (not a whole
 * framework) and was checked against what that backend documents; the Laravel ones also against real
 * output of the local Laravel playground (`manual-testing/backends/laravel-backend`).
 */
export const PRESETS = {
  /** Laravel API resource collection (`ProductResource::collection($paginator)`). */
  laravel: {
    page: {
      fields: {
        data: "data",
        total: "meta.total",
        page: "meta.current_page",
        pageSize: "meta.per_page",
      },
      params: { pageSize: "per_page" },
    },
  },
  /** Laravel paginator returned directly: `paginate()` / `cursorPaginate()` JSON. */
  "laravel-paginator": {
    page: {
      fields: { data: "data", total: "total", page: "current_page", pageSize: "per_page" },
      params: { pageSize: "per_page" },
    },
    cursor: {
      fields: { data: "data", nextCursor: "next_cursor", previousCursor: "prev_cursor" },
      params: { pageSize: "per_page" },
    },
  },
  strapi: STRAPI,
  /** Payload CMS REST: `{ docs, totalDocs, page, limit }`. */
  payload: {
    page: {
      fields: { data: "docs", total: "totalDocs", page: "page", pageSize: "limit" },
      params: { pageSize: "limit" },
    },
  },
  /** nestjs-typeorm-paginate (`Pagination<T>`): `{ items, meta }`, queried with `page` / `limit`. */
  nestjs: {
    page: {
      fields: {
        data: "items",
        total: "meta.totalItems",
        page: "meta.currentPage",
        pageSize: "meta.itemsPerPage",
      },
      params: { pageSize: "limit" },
    },
  },
} satisfies Record<string, PresetTable[string]>;

/** Names accepted by `pagination.preset`. */
export const PAGINATION_PRESET_NAMES = Object.keys(PRESETS) as (keyof typeof PRESETS)[];

/** Validate a resource or operation pagination value; throws `ConfigError` naming the offending key. */
export const validatePagination = (
  where: string,
  value: unknown,
  key?: "pagination" | "paginationConfig",
): void => checkPagination(where, value, key, PRESETS);

/** Build the runtime pagination for one operation (`undefined` when absent or `false`). */
export const resolvePagination = (
  resource: string,
  value: ResourcePagination | undefined,
  opName?: string,
): ResolvedPagination | undefined => buildPagination(resource, value, opName, PRESETS);
