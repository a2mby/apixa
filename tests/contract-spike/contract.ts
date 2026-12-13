/**
 * Apixa Contract model (PROPOSED). Types only: every value is JSON-serializable.
 *
 * Shape = a RESTRICTED subset of OpenAPI 3.1 (Option C). A Contract is therefore also a valid
 * OpenAPI 3.1 document; non-Apixa tools read it unchanged and ignore the optional `x-apixa` hints.
 * Schemas are JSON Schema 2020-12 objects (the OAS 3.1 dialect). Nothing here describes how a
 * client executes a call: no retry, timeout, middleware, transport, transforms, mocks, token
 * providers, functions, Zod instances, generics-as-semantics.
 *
 * Erasable TypeScript only (interfaces/type aliases), so Node can type-strip it.
 */

/* ---------- JSON primitives ---------- */
export type JsonPrimitive = null | boolean | number | string;
export type JsonValue = JsonPrimitive | JsonValue[] | { [key: string]: JsonValue };

/** A JSON Schema 2020-12 schema: a boolean or a plain JSON object. `$ref` may only be a local "#/..." pointer. */
export type JsonSchema = boolean | { [keyword: string]: JsonValue };
export interface Ref {
  $ref: string;
}

/* ---------- document ---------- */
export interface Contract {
  /** Always an OAS 3.1.x version string: it makes every Contract a valid OpenAPI 3.1 document. */
  openapi: `3.1.${number}`;
  info: ContractInfo;
  /** Where the API lives. The first entry is the default base URL; per-path/per-operation servers are outside the profile. */
  servers?: ContractServer[];
  tags?: ContractTag[];
  /** Default security requirements (alternatives). A per-operation `security: []` means "public". */
  security?: SecurityRequirement[];
  paths: Record<string, PathItem>;
  components?: Components;
  /** Optional hints for Apixa clients. Every other tool ignores it. */
  "x-apixa"?: ApixaContractHints;
}

export interface ContractInfo {
  title: string;
  /** Version of the described API contract (semver recommended). Note: OAS defines this as the document version. */
  version: string;
  summary?: string;
  description?: string;
  license?: { name: string; identifier?: string; url?: string };
  contact?: { name?: string; url?: string; email?: string };
  termsOfService?: string;
}

export interface ContractServer {
  url: string;
  description?: string;
  variables?: Record<string, { default: string; enum?: string[]; description?: string }>;
}

export interface ContractTag {
  name: string;
  description?: string;
}

/* ---------- operations ---------- */
export type HttpMethodKey = "get" | "put" | "post" | "delete" | "patch" | "head" | "options";

/** Path keys use OpenAPI templating: "/users/{id}". (Core uses ":id"; the adapter converts.) */
export type PathItem = {
  summary?: string;
  description?: string;
  /** Parameters shared by every operation under this path. */
  parameters?: (Parameter | Ref)[];
} & { [M in HttpMethodKey]?: Operation };

export interface Operation {
  /** Required by the profile; unique across the document. The language-neutral name of the operation. */
  operationId: string;
  tags?: string[];
  summary?: string;
  description?: string;
  deprecated?: boolean;
  parameters?: (Parameter | Ref)[];
  requestBody?: RequestBody | Ref;
  /** Keys: "200", "404", "default" or ranges ("2XX"). At least one entry. */
  responses: Record<string, Response | Ref>;
  /** Overrides the document-level security. `[]` = no authentication. */
  security?: SecurityRequirement[];
  "x-apixa"?: ApixaOperationHint;
}

export interface Parameter {
  name: string;
  in: "path" | "query" | "header";
  description?: string;
  /** Path parameters must set this to true. */
  required?: boolean;
  deprecated?: boolean;
  schema: JsonSchema;
  /** Serialization (OAS `form`/`simple` only): explode:true = repeated keys, explode:false = comma list. */
  style?: "form" | "simple";
  explode?: boolean;
}

export interface RequestBody {
  description?: string;
  required?: boolean;
  /** media type -> schema. The profile supports one entry per operation. */
  content: Record<string, MediaType>;
}

export interface MediaType {
  schema?: JsonSchema;
}

export interface Response {
  /** Required by OpenAPI. */
  description: string;
  headers?: Record<string, Header | Ref>;
  /** media type -> schema. The profile supports one entry per response. Absent = no body (e.g. 204). */
  content?: Record<string, MediaType>;
}

export interface Header {
  description?: string;
  required?: boolean;
  schema: JsonSchema;
}

/* ---------- security: DESCRIPTIONS only ---------- */
/** scheme name -> scopes/roles (empty array for http/apiKey). */
export type SecurityRequirement = Record<string, string[]>;

export interface SecurityScheme {
  type: "http" | "apiKey" | "oauth2" | "openIdConnect" | "mutualTLS";
  description?: string;
  /** apiKey */
  name?: string;
  in?: "header" | "query" | "cookie";
  /** http: "bearer", "basic", ... */
  scheme?: string;
  bearerFormat?: string;
  /** oauth2 / openIdConnect: described only. No credentials, no token endpoints are *called* by the contract. */
  flows?: Record<string, JsonValue>;
  openIdConnectUrl?: string;
}

/* ---------- reusable parts ---------- */
export interface Components {
  /** Named JSON Schema 2020-12 schemas, referenced as "#/components/schemas/Name". */
  schemas?: Record<string, JsonSchema>;
  parameters?: Record<string, Parameter>;
  responses?: Record<string, Response>;
  requestBodies?: Record<string, RequestBody>;
  headers?: Record<string, Header>;
  securitySchemes?: Record<string, SecurityScheme>;
}

/* ---------- Apixa-only hints (ignored by every other tool) ---------- */
export interface ApixaContractHints {
  /** Revision of this profile, so Apixa can evolve it independently of OpenAPI. */
  profile?: `1.${number}.${number}`;
  /** Resource grouping and entity facts, keyed by resource name. */
  resources?: Record<string, ApixaResourceHint>;
}

export interface ApixaResourceHint {
  /** Path prefix of the resource ("/users"). Must be a prefix of its operations' paths. */
  path: string;
  /** Property that identifies an entity ("id"). A fact about the API, not a client option. */
  idKey?: string;
  /** Where the payload sits inside a response envelope ("data"). A wire fact. */
  envelope?: { unwrap: string };
  /** Pagination wire facts. Strategy/param names/field paths only: no parse/build functions. */
  pagination?: ApixaPaginationFacts;
}

export interface ApixaPaginationFacts {
  strategy: "page" | "offset" | "cursor";
  params?: { page?: string; pageSize?: string; cursor?: string; offset?: string };
  fields?: { data?: string; total?: string; nextCursor?: string };
  pageBase?: 0 | 1;
  maxPageSize?: number;
}

export interface ApixaOperationHint {
  /** Which Apixa resource this operation belongs to (otherwise: first tag, then first path segment; strict mode refuses to guess). */
  resource?: string;
  /** Optional Apixa builtin sugar ("getAll", "getById", ...). Other languages ignore it. Must be consistent with method+path. */
  builtin?: string;
  /** Name of the generated client method for a non-builtin operation (default: operationId). */
  name?: string;
}
