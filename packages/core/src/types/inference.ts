import type { ResolveMockFixtures } from "../mock/fixtures.js";
import type { AllBuiltinOpName, OperationFnContext } from "./builtins.js";
import type {
  ApiRootConfig,
  BulkOptions,
  BulkResult,
  LogicalPaginationInput,
  PaginatedResult,
  FileFieldOptions,
  OperationDefinition,
  OperationRunDefinition,
  OperationPreset,
  CursorResult,
  OffsetResult,
  OpenOffsetResult,
  OpenPageResult,
  PageResult,
  PaginationPreset,
  PaginationStrategy,
  QueryOptions,
  EntityBrandOf,
  ResourceDefinition,
  ResourcePagination,
} from "./definition.js";
import type { PathParams, QueryParams } from "./http.js";
import type { MockDatasetCatalog, MockDatasetId } from "./mock-datasets.js";
import type { KeyCase, KeyTransformConfig, TransformKeys } from "./transform.js";
import type {
  ApiResponse,
  BatchResponse,
  GetManySort,
  BinaryResponseType,
  RequestOptions,
  ResponseType,
  ResponseTypeData,
} from "./transport.js";
import type { OPERATION_METADATA, OperationMetadata } from "../api/metadata.js";
import type {
  InferSchemaInput,
  InferSchemaOutput,
  OperationSchema,
  StandardSchemaV1,
} from "./standard-schema.js";

export type { BuiltinOpName, ExtendedBuiltinOpName, AllBuiltinOpName } from "./builtins.js";
export type { MockDatasetIds } from "./mock-datasets.js";
import type { OperationMockHandler } from "./mock-handler.js";

type IsAny<T> = 0 extends 1 & T ? true : false;
type Conventions = typeof import("../operation/conventions.js").BUILTIN_CONVENTIONS;

// ---------------------------------------------------------------------------------------------
// Mock data → entity type (Part D6). Dataset id → catalog type; array → element; provider →
// resolved element. Anything undeterminable (empty array, any, unknown) becomes `unknown`.
// ---------------------------------------------------------------------------------------------

type Opaque =
  | Date
  | RegExp
  | Blob
  | ArrayBuffer
  | Map<unknown, unknown>
  | Set<unknown>
  | ((...args: never[]) => unknown);

/** Widen literal record values so inline data yields a useful entity (`"Ali"` → `string`). */
export type Widen<T> =
  IsAny<T> extends true
    ? unknown
    : T extends string
      ? string
      : T extends number
        ? number
        : T extends boolean
          ? boolean
          : T extends bigint
            ? bigint
            : T extends Opaque
              ? T
              : T extends readonly (infer E)[]
                ? Widen<E>[]
                : T extends object
                  ? { -readonly [K in keyof T]: Widen<T[K]> }
                  : T;

type AllKeys<U> = U extends unknown ? keyof U : never;
type ValueAt<U, K extends PropertyKey> = U extends unknown
  ? K extends keyof U
    ? U[K]
    : never
  : never;
type Simplify<T> = { [K in keyof T]: T[K] } & {};

/**
 * Merge a union of record shapes into one entity (keys missing from some records become
 * optional), so `[{ id: 1, a: "x" }, { id: 2, a: "y" }]` infers `{ id: number; a: string }`.
 */
export type MergeRecords<T> = [T] extends [Opaque]
  ? T
  : [T] extends [readonly (infer A)[]]
    ? MergeRecords<A>[]
    : [T] extends [object]
      ? Simplify<
          { [K in Extract<keyof T, PropertyKey>]: MergeRecords<ValueAt<T, K>> } & {
            [K in Exclude<AllKeys<T>, keyof T>]?: MergeRecords<ValueAt<T, K>>;
          }
        >
      : T;

type ElementOf<A> =
  IsAny<A> extends true
    ? unknown
    : A extends readonly (infer E)[]
      ? [E] extends [never]
        ? unknown
        : IsAny<E> extends true
          ? unknown
          : unknown extends E
            ? unknown
            : MergeRecords<Widen<E>>
      : unknown;

type MockDataOf<M> = M extends { data: infer D } ? D : M;

export type MockEntityOf<M> =
  MockDataOf<M> extends infer D
    ? D extends MockDatasetId
      ? MockDatasetCatalog[D]["entity"]
      : D extends readonly unknown[]
        ? ResolveMockFixtures<ElementOf<D>>
        : D extends (...args: never[]) => infer Ret
          ? ResolveMockFixtures<ElementOf<Awaited<Ret>>>
          : unknown
    : unknown;

export type MockIdKeyOf<M> = M extends { idKey: infer K extends string }
  ? K
  : MockDataOf<M> extends infer D
    ? D extends MockDatasetId
      ? MockDatasetCatalog[D]["idKey"]
      : "id"
    : "id";

// ---------------------------------------------------------------------------------------------
// Resource typing context: runtime config R + metadata Meta + inherited root transforms.
// ---------------------------------------------------------------------------------------------

/** Inherited root settings that affect resource types. */
export interface RootTypes {
  requestKeys: KeyCase | undefined;
  responseKeys: KeyCase | undefined;
  responseTransform?: KeyTransformConfig | undefined;
  responseParser?: unknown;
  /** `true` only when `settings.validation.strict` is the literal `true`. */
  strict?: boolean;
  /** `true` only with `edition: "next"`. */
  next?: boolean;
}

type KeysOf<C, Dir extends "request" | "response"> = C extends {
  transforms: { [P in Dir]: { keys: infer K extends KeyCase } };
}
  ? K
  : undefined;

type TransformRuleOf<C, Dir extends "request" | "response"> = C extends {
  transforms: { [P in Dir]: infer Rule extends KeyTransformConfig };
}
  ? Rule
  : undefined;

/** Legacy `response.parse`, or `settings.response.parse` when the legacy field is absent. `false` disables. */
type LayerParse<Layer> = Layer extends { response: false }
  ? false
  : Layer extends { response: { parse: infer Legacy } }
    ? [Legacy] extends [undefined]
      ? Layer extends { settings: { response: { parse: infer Modern } } }
        ? [Modern] extends [undefined]
          ? never
          : Modern
        : never
      : Legacy
    : Layer extends { settings: { response: { parse: infer Modern } } }
      ? [Modern] extends [undefined]
        ? never
        : Modern
      : never;

export type RootTypesOf<Config, InheritedStrict extends boolean = false, InheritedParse = never> = {
  requestKeys: KeysOf<Config, "request">;
  responseKeys: KeysOf<Config, "response">;
  responseTransform: TransformRuleOf<Config, "response">;
  responseParser: [LayerParse<Config>] extends [never] ? InheritedParse : LayerParse<Config>;
  strict: Config extends { settings: { validation: { strict: infer S extends boolean } } }
    ? S
    : InheritedStrict;
  next: Config extends { edition: "next" } ? true : false;
};

type ResponseKeys<R, Root extends RootTypes> = R extends {
  transforms: { response: false };
}
  ? undefined
  : KeysOf<R, "response"> extends KeyCase
    ? KeysOf<R, "response">
    : Root["responseKeys"];

type ResponseTransform<R, Root extends RootTypes> = R extends {
  transforms: { response: false };
}
  ? undefined
  : TransformRuleOf<R, "response"> extends KeyTransformConfig
    ? TransformRuleOf<R, "response">
    : Root["responseTransform"] extends KeyTransformConfig
      ? Root["responseTransform"]
      : ResponseKeys<R, Root>;

type HasMock<R> = R extends { mock: infer M } ? ([M] extends [undefined] ? false : true) : false;

/**
 * Entity as stored / returned by the backend (or mock data), before response transforms. `Meta` is
 * the resource's `ApiState` entry (the entity type itself); `unknown` when none is declared.
 */
type SourceEntity<R, Meta> = unknown extends Meta
  ? R extends { mock: infer M }
    ? MockEntityOf<M>
    : unknown
  : Meta;

/** The resource `schema.entity`, also under its older name `response`. */
type ResourceResponseSchema<R> = R extends {
  schema:
    { entity: infer S extends StandardSchemaV1 } | { response: infer S extends StandardSchemaV1 };
}
  ? S
  : never;

/** Entity schema output. It is already the post-transform public value, so keys are not converted again. */
type SchemaOut<R> = [ResourceResponseSchema<R>] extends [never]
  ? never
  : InferSchemaOutput<ResourceResponseSchema<R>>;

/** Public entity: schema output when a resource entity schema exists, otherwise the transformed source. */
export type EntityOf<R, Meta, Root extends RootTypes = RootTypes> = [SchemaOut<R>] extends [never]
  ? TransformKeys<SourceEntity<R, Meta>, ResponseTransform<R, Root>>
  : SchemaOut<R>;

type IdKey<R> = R extends { idKey: infer K extends string }
  ? K
  : R extends { mock: infer M }
    ? MockIdKeyOf<M>
    : "id";
type PublicIdKey<R, Root extends RootTypes> =
  ResponseKeys<R, Root> extends KeyCase
    ? import("./transform.js").ConvertKey<IdKey<R>, ResponseKeys<R, Root> & KeyCase>
    : IdKey<R>;

/** Identity type from the entity's id field; `string | number` when unknown. */
export type IdOf<R, Meta, Root extends RootTypes = RootTypes> = [SchemaOut<R>] extends [never]
  ? SourceEntity<R, Meta> extends infer E
    ? unknown extends E
      ? string | number
      : IdKey<R> extends keyof E
        ? E[IdKey<R>] extends string | number
          ? E[IdKey<R>]
          : string | number
        : string | number
    : string | number
  : SchemaOut<R> extends infer E
    ? PublicIdKey<R, Root> extends keyof E
      ? E[PublicIdKey<R, Root>] extends string | number
        ? E[PublicIdKey<R, Root>]
        : string | number
      : "id" extends keyof E
        ? E["id"] extends string | number
          ? E["id"]
          : string | number
        : string | number
    : string | number;

type Known<T> = unknown extends T ? false : true;

/** Caller side of the resource `schema.input`; `never` when it is not declared. */
type InputOf<R> = R extends { schema: { input: infer S extends StandardSchemaV1 } }
  ? InferSchemaInput<S>
  : never;

/** `create` body: `schema.input`, else the public entity with its id optional. */
type CreateOf<R, Meta, Root extends RootTypes, Name extends string> = [InputOf<R>] extends [never]
  ? WithoutPathKeys<DerivedCreateOf<R, Meta, Root>, R, Root, Name>
  : InputOf<R>;
/** Edition "next": a body derived from the entity leaves out what the path already carries (F-062). */
type WithoutPathKeys<
  Body,
  R,
  Root extends RootTypes,
  Name extends string,
> = Root["next"] extends true
  ? Known<Body> extends true
    ? Omit<Body, PathParamName<FullPath<R, Name, OperationOrEmpty<R, Name>>>>
    : Body
  : Body;
type OperationOrEmpty<R, Name extends string> = [RuntimeOperation<R, Name>] extends [never]
  ? {}
  : RuntimeOperation<R, Name>;
type DerivedCreateOf<R, Meta, Root extends RootTypes> =
  EntityOf<R, Meta, Root> extends infer E
    ? Known<E> extends true
      ? PublicIdKey<R, Root> extends keyof E
        ? Simplify<Omit<E, PublicIdKey<R, Root>> & Partial<Pick<E, PublicIdKey<R, Root>>>>
        : E
      : unknown
    : unknown;

type UpdateOf<R, Meta, Root extends RootTypes, Name extends string> = (
  [InputOf<R>] extends [never]
    ? WithoutPathKeys<EntityOf<R, Meta, Root>, R, Root, Name>
    : InputOf<R>
) extends infer E
  ? Known<E> extends true
    ? Partial<E>
    : unknown
  : unknown;

// ---------------------------------------------------------------------------------------------
// File fields: reads keep the entity's `string` / `string[]`; eligible write inputs swap those
// fields for native `File | Blob` values. Names refer to the public entity (post response keys).
// ---------------------------------------------------------------------------------------------

type FileInput = File | Blob;

/** Declared file-field names of a resource config; `never` when absent or not a literal. */
type FileNamesOf<R> = R extends { fileFields: infer F }
  ? F extends readonly (infer N)[]
    ? Extract<N, string>
    : F extends object
      ? Extract<keyof F, string>
      : never
  : never;

/** File fields that apply to builtin `Name`: none when that operation forces `dataFormat: "json"`. */
type FileNamesFor<R, Name extends string> = [FileNamesOf<R>] extends [never]
  ? never
  : string extends FileNamesOf<R>
    ? never
    : Name extends keyof ResourceOpsOf<R>
      ? ResourceOpsOf<R>[Name] extends { dataFormat: "json" }
        ? never
        : FileNamesOf<R>
      : FileNamesOf<R>;

/** `string` → file, `string[]` → file array; `null` / `undefined` stay. */
type FileInputOf<V> = V extends string
  ? FileInput
  : V extends readonly string[]
    ? readonly FileInput[]
    : V;

type WithFileInputs<Body, Names extends string> = [Names] extends [never]
  ? Body
  : Known<Body> extends true
    ? Simplify<{ [K in keyof Body]: K extends Names ? FileInputOf<Body[K]> : Body[K] }>
    : Body;

/** Entity keys whose type can hold a file reference (`string`, `string[]`, optionally nullable). */
type FileFieldCandidates<E> = {
  [K in keyof E & string]-?: [NonNullable<E[K]>] extends [never]
    ? never
    : [NonNullable<E[K]>] extends [string | FileInput | readonly (string | FileInput)[]]
      ? K
      : never;
}[keyof E & string];

/** `getAll` items: the entity array. A `schema.response` replaces the whole public result instead. */
export type ListOf<R, Meta = unknown, Root extends RootTypes = RootTypes> = EntityOf<
  R,
  Meta,
  Root
>[];

/**
 * Strategy of a pagination setting. A trailing `?` marks a custom object configuration, whose
 * `total` / `nextCursor` are optional (the standard envelope and presets require them).
 */
type PagMode = PaginationStrategy | "page?" | "offset?";
/**
 * Whether `M` is a pagination mode. `[undefined] extends [PagMode]` is true without
 * `strictNullChecks`, so "not paginated" is tested for first; a plain list stays an array there too.
 */
type IsPagMode<M> = [M] extends [never]
  ? true
  : [M] extends [undefined]
    ? false
    : [M] extends [PagMode]
      ? true
      : false;

/** Custom `fields` objects are strict for exactly the optional fields they declare. */
type CustomMode<P, T extends PaginationStrategy> = P extends { parseList: unknown }
  ? T extends "cursor"
    ? "cursor"
    : `${T}?`
  : P extends { fields: infer F }
    ? T extends "page"
      ? F extends { total: string }
        ? "page"
        : "page?"
      : T extends "offset"
        ? F extends { total: string; pageSize: string }
          ? "offset"
          : "offset?"
        : "cursor"
    : T;

type PaginationModeOf<P> = [P] extends [false | undefined]
  ? undefined
  : P extends true | PaginationPreset
    ? "page"
    : P extends PaginationStrategy
      ? P
      : P extends { preset: PaginationPreset }
        ? P extends { strategy: infer T extends PaginationStrategy }
          ? T
          : "page"
        : P extends { strategy: infer T extends PaginationStrategy }
          ? CustomMode<P, T>
          : undefined;

type ResourcePaginationOf<R> = R extends { paginationConfig: infer P } ? P : undefined;

type Pagination<R> = PaginationModeOf<ResourcePaginationOf<R>>;

type EffectiveOpPagination<R, Op, DefaultResource = undefined> = [Op] extends [never]
  ? DefaultResource
  : Op extends { pagination: infer OP }
    ? [OP] extends [false]
      ? undefined
      : [OP] extends [true]
        ? DefaultResource extends PagMode
          ? DefaultResource
          : "page"
        : [OP] extends [undefined]
          ? DefaultResource
          : PaginationModeOf<OP>
    : DefaultResource;

type OptInPagination<R, Op> = [Op] extends [never]
  ? undefined
  : EffectiveOpPagination<R, Op, Pagination<R>> extends infer Res
    ? Op extends { pagination: infer OP }
      ? [OP] extends [false | undefined]
        ? undefined
        : Res
      : undefined
    : undefined;

type GetAllPagination<R> = EffectiveOpPagination<R, RuntimeOperation<R, "getAll">, Pagination<R>>;

type PaginationModeQuery<Query, Mode> = Mode extends "page" | "page?"
  ? Query & { page?: number; pageSize?: number }
  : Mode extends "cursor"
    ? Query & { cursor?: string; before?: string; pageSize?: number }
    : Mode extends "offset" | "offset?"
      ? Query & { offset?: number; pageSize?: number }
      : Query;

/** What `extras` of a pagination object adds to the page. A mocked list has no such keys. */
type ExtrasOf<R, P> = P extends { extras: infer S extends StandardSchemaV1 }
  ? HasMock<R> extends true
    ? Partial<InferSchemaOutput<S>>
    : InferSchemaOutput<S>
  : unknown;
/** Extras of the configuration an operation paginates with: its own object, else the resource's. */
type OpExtras<R, Op> = [Op] extends [never]
  ? ExtrasOf<R, ResourcePaginationOf<R>>
  : Op extends { pagination: infer P }
    ? [P] extends [true | undefined]
      ? ExtrasOf<R, ResourcePaginationOf<R>>
      : ExtrasOf<R, P>
    : ExtrasOf<R, ResourcePaginationOf<R>>;

/** Normalized result for a strategy over items of type `Item`. */
type ResultFor<Item, Mode> = Mode extends "page"
  ? PageResult<Item>
  : Mode extends "page?"
    ? OpenPageResult<Item>
    : Mode extends "cursor"
      ? CursorResult<Item>
      : Mode extends "offset"
        ? OffsetResult<Item>
        : Mode extends "offset?"
          ? OpenOffsetResult<Item>
          : never;

type WrapPaginated<Res, Mode> =
  IsPagMode<Mode> extends true
    ? unknown extends Res
      ? ResultFor<unknown, Mode>
      : Res extends readonly (infer Item)[]
        ? ResultFor<Item, Mode>
        : Res
    : Res;

type ApplyOpPagination<Op, Mode, Rt = never, Extras = unknown> =
  IsPagMode<Mode> extends true
    ? Omit<Op, "response" | "query"> & {
        response: PagedResponse<InferResponse<Op>, Mode, Rt, Extras>;
        query: PaginationModeQuery<InferQuery<Op>, Mode>;
      }
    : Op;

/** Page result of an operation: rows from `schema.item` when declared, plus the declared extras. */
type PagedResponse<Res, Mode, Rt, Extras> = ([SchemaPart<Rt, "item">] extends [never]
  ? WrapPaginated<Res, Mode>
  : ResultFor<InferSchemaOutput<SchemaPart<Rt, "item">>, Mode>) &
  Extras;

/** Shared live/mock pagination contract (Part E26). */
export type PaginatedListOf<R, Meta = unknown, Root extends RootTypes = RootTypes> =
  IsPagMode<GetAllPagination<R>> extends true
    ? ListOf<R, Meta, Root> extends readonly (infer Item)[]
      ? ResultFor<Item, GetAllPagination<R>>
      : never
    : ListOf<R, Meta, Root>;

export type PaginationQueryOf<R, Meta = unknown> = PaginationModeQuery<
  QueryParams,
  GetAllPagination<R>
>;

/** Filter object for `findFirst`: a `schema.query` input, else known entity fields, else generic query params. */
type FilterOf<R, Meta, Root extends RootTypes, Rt = never> = [SchemaPart<Rt, "query">] extends [
  never,
]
  ? InfersQuery<Rt> extends true
    ? EntityFilter<EntityOf<R, Meta, Root>>
    : DefaultFilter<R, Meta, Root>
  : InferSchemaInput<SchemaPart<Rt, "query">>;
/** `schema.query: "infer"`: entity fields with a comparable value, one or several of them (F-017). */
type EntityFilter<E> =
  Known<E> extends true
    ? {
        [
          K in keyof E as [NonNullable<E[K]>] extends [string | number | boolean | Date] ? K : never
        ]?: E[K] | readonly NonNullable<E[K]>[];
      }
    : QueryParams;
type InfersQuery<Rt> = [Rt] extends [never]
  ? false
  : Rt extends { schema: { query: "infer" } }
    ? true
    : false;
type DefaultFilter<R, Meta, Root extends RootTypes> =
  EntityOf<R, Meta, Root> extends infer E
    ? Known<E> extends true
      ? Partial<E> & QueryParams
      : QueryParams
    : QueryParams;

/** Lookup field for `getBy`: string/number entity keys when known, else string. */
type LookupFieldOf<R, Meta, Root extends RootTypes> =
  EntityOf<R, Meta, Root> extends infer E
    ? Known<E> extends true
      ? {
          [K in Extract<keyof E, string>]-?: NonNullable<E[K]> extends string | number
            ? [NonNullable<E[K]>] extends [never]
              ? never
              : K
            : never;
        }[Extract<keyof E, string>]
      : string
    : string;

// ---------------------------------------------------------------------------------------------
// Operation shapes and signatures.
// ---------------------------------------------------------------------------------------------

type EntityBuiltinOps<R, Meta, Root extends RootTypes> = {
  getAll: { path: ""; response: PaginatedListOf<R, Meta, Root>; query: PaginationQueryOf<R, Meta> };
  getById: { path: "/:id"; response: EntityOf<R, Meta, Root> };
  getBy: { path: ""; response: EntityOf<R, Meta, Root> | null };
  create: {
    path: "";
    body: WithFileInputs<CreateOf<R, Meta, Root, "create">, FileNamesFor<R, "create">>;
    response: EntityOf<R, Meta, Root>;
  };
  update: {
    path: "/:id";
    body: WithFileInputs<UpdateOf<R, Meta, Root, "update">, FileNamesFor<R, "update">>;
    response: EntityOf<R, Meta, Root>;
  };
  delete: { path: "/:id"; response: void };
  patch: {
    path: "/:id";
    body: WithFileInputs<UpdateOf<R, Meta, Root, "patch">, FileNamesFor<R, "patch">>;
    response: EntityOf<R, Meta, Root>;
  };
  count: { path: "/count"; response: number; query: QueryParams };
  createMany: {
    path: "/bulk";
    body: WithFileInputs<CreateOf<R, Meta, Root, "createMany">, FileNamesFor<R, "createMany">>[];
    response: EntityOf<R, Meta, Root>[];
  };
  deleteMany: { path: "/bulk"; body: IdOf<R, Meta, Root>[]; response: void };
};

/** The function behind a function operation (`fn` or `{ run: fn }`); `never` otherwise. */
type FnOf<Op> = Op extends (...args: never[]) => unknown
  ? Op
  : Op extends { run: infer F extends (...args: never[]) => unknown }
    ? F
    : never;

/** Strip the leading `OperationFnContext` parameter a runtime custom-operation function takes. */
type StripCtx<F> = F extends (ctx: OperationFnContext, ...args: infer A) => infer Ret
  ? (...args: A) => Ret
  : F;

type DefaultPath<Name extends string> = Name extends keyof Conventions
  ? Conventions[Name]["path"]
  : "";

export type EffectivePath<Name extends string, Op> = Op extends { path: infer P }
  ? P extends string
    ? P
    : DefaultPath<Name>
  : DefaultPath<Name>;

type ResourcePathOf<R> = R extends { path: infer P } ? (P extends string ? P : "") : "";
type TrimTrailingSlash<S extends string> = S extends `${infer R}/` ? TrimTrailingSlash<R> : S;

export type ConcatPaths<Base extends string, Rel extends string> = Rel extends ""
  ? TrimTrailingSlash<Base>
  : Rel extends `http://${string}` | `https://${string}`
    ? Rel
    : Rel extends `/${string}`
      ? `${TrimTrailingSlash<Base>}${Rel}`
      : `${TrimTrailingSlash<Base>}/${Rel}`;

export type FullPath<R, Name extends string, Op> =
  ResourcePathOf<R> extends infer Base extends string
    ? string extends Base
      ? EffectivePath<Name, Op>
      : ConcatPaths<Base, EffectivePath<Name, Op>>
    : EffectivePath<Name, Op>;

/** `\\:` is a literal colon, so what follows it is not a parameter. */
type LiteralColons<T extends string> = T extends `${infer A}\\:${infer B}`
  ? LiteralColons<`${A}/${B}`>
  : T;
type PathParamName<T extends string> = PathParamNameOf<LiteralColons<T>>;
type PathParamNameOf<T extends string> = T extends `http://${infer Rest}` | `https://${infer Rest}`
  ? Rest extends `${string}/${infer Path}`
    ? PathParamNameOf<`/${Path}`>
    : never
  : T extends `${string}:${infer Param}/${infer Rest}`
    ? Param | PathParamNameOf<`/${Rest}`>
    : T extends `${string}:${infer Param}`
      ? Param
      : never;
type PathParamsOf<Path extends string> = [PathParamName<Path>] extends [never]
  ? PathParams
  : { [K in PathParamName<Path>]: string | number };

type InferResponse<Op> = Op extends { response: infer R } ? R : unknown;

/**
 * A literal non-JSON `responseType` on the runtime operation sets its `response` type. Applied
 * after the runtime override and before `response.parse` and `defineApi<T>()` metadata, so
 * explicit metadata wins. A widened `ResponseType` (not a literal) leaves the type alone.
 */
type ApplyResponseType<Op> = Op extends { responseType: infer RT extends ResponseType }
  ? [ResponseType] extends [RT]
    ? Op
    : RT extends BinaryResponseType
      ? Omit<Op, "response"> & { response: ResponseTypeData<RT> }
      : RT extends "auto"
        ? Omit<Op, "response"> & { response: unknown }
        : Op
  : Op;

/** Strip runtime `response` hook config before merging over inferred operation shapes. */
type SanitizeRuntimeOp<Op> = [Op] extends [never]
  ? never
  : Op extends (...args: never[]) => unknown
    ? Op
    : Op extends object
      ? Omit<Op, "response">
      : Op;

/** Parser output is intermediate: builtin HTTP shaping determines the public result. */
type ParsedEntity<T> = T extends readonly unknown[] ? never : Extract<T, object | null>;
type ParsedBuiltinResult<Name, T, Mode> = Name extends "exists"
  ? boolean
  : Name extends "count"
    ? number
    : Name extends "delete" | "deleteMany"
      ? void
      : Name extends "findFirst" | "getBy"
        ? (T extends readonly (infer Item)[] ? ParsedEntity<Item> : ParsedEntity<T>) | null
        : Name extends "getAll" | "getMany"
          ? IsPagMode<Mode> extends true
            ? WrapPaginated<Extract<T, readonly unknown[] | { data: readonly unknown[] }>, Mode>
            : Extract<T, readonly unknown[]>
          : Name extends "createMany"
            ? Extract<T, readonly unknown[]>
            : Name extends "getById" | "create" | "update" | "patch"
              ? ParsedEntity<T>
              : T;

type AsParser<P> = [P] extends [never | undefined | false] ? never : { response: { parse: P } };

/** The resource as a collection read sees it: `list.parse` stands in for the resource parser (F-012). */
type ListScope<R, Name> = Name extends "getAll" | "getMany" | "findFirst" | "getBy"
  ? R extends { list: { parse: infer P } }
    ? { response: { parse: P } }
    : R
  : R;

type InheritedParser<R, Op, Root extends RootTypes> = [Op] extends [never]
  ? InheritedParser<R, {}, Root>
  : [LayerParse<Op>] extends [never]
    ? [LayerParse<R>] extends [never]
      ? AsParser<Root["responseParser"]>
      : AsParser<LayerParse<R>>
    : AsParser<LayerParse<Op>>;

/**
 * A typed `response.parse` overrides the inferred result unless `Keep` is true.
 * `Keep` is the resource entity schema: its output is what the call returns, after parse.
 */
type ApplyResponseParser<
  Op,
  RawOp = Op,
  Name = never,
  Mode = undefined,
  Keep = false,
> = Op extends { responseType: BinaryResponseType }
  ? Op
  : Keep extends true
    ? Op
    : [RawOp] extends [never]
      ? Op
      : RawOp extends {
            response: { parse: (...args: never[]) => infer R };
          }
        ? [Awaited<R>] extends [void | undefined]
          ? Op
          : unknown extends Awaited<R>
            ? Op
            : Omit<Op, "response"> & {
                response: [Name] extends [never]
                  ? Awaited<R>
                  : ParsedBuiltinResult<Name, Awaited<R>, Mode>;
              }
        : Op;

type InferQuery<Op> = Op extends { query: infer Q } ? Q : QueryParams;
type DefaultMethod<Name extends string> = Name extends
  keyof Conventions | `own ${infer Builtin extends keyof Conventions}`
  ? Conventions[Name extends keyof Conventions ? Name : Builtin]["method"]
  : "GET";
type BodyMethod = "POST" | "PUT" | "PATCH" | "DELETE";
/** `Next`: in edition "next" a `DELETE` has no body unless the operation says so (F-004). */
type HasBody<Name extends string, Op, Next = false> = Op extends { hasBody: infer H }
  ? H
  : Name extends "deleteMany"
    ? true
    : Name extends "delete"
      ? false
      : (Op extends { method: infer M } ? M : DefaultMethod<Name>) extends (
            Next extends true ? Exclude<BodyMethod, "DELETE"> : BodyMethod
          )
        ? true
        : false;
type InferBody<Op> = Op extends { body: infer B } ? B : unknown;

/** `select`: the requested fields `K` of each record; the envelope and `null` stay. */
type ProjectRecords<Data, K> = Data extends readonly (infer Item)[]
  ? PickFields<Item, K>[]
  : Data extends PaginatedResult
    ? Omit<Data, "data"> & { data: PickFields<Data["data"][number], K>[] }
    : PickFields<Data, K>;
// Key remapping, not `Pick`: TypeScript then sees equal methods of a recursive entity as equal.
type PickFields<T, K> = T extends null | undefined ? T : { [P in keyof T as Extract<P, K>]: T[P] };
/** Field names `select` accepts for a result: those of its records. */
type FieldsOf<Data> = Data extends readonly (infer Item)[]
  ? Extract<keyof Item, string>
  : Data extends PaginatedResult
    ? Extract<keyof Data["data"][number], string>
    : Data extends null
      ? never
      : Extract<keyof Data, string>;

export type CallResult<Data, O, Full = Data> = [O] extends [undefined]
  ? Data
  : O extends { select: readonly (infer K)[] }
    ? O extends { full: true }
      ? ApiResponse<ProjectRecords<Full, K>>
      : ProjectRecords<Data, K>
    : O extends { full: true }
      ? ApiResponse<Full>
      : Data;

type MergeOp<Base, Override> = [Override] extends [never]
  ? Base
  : [Override] extends [undefined]
    ? Base
    : Override extends true
      ? Base
      : [FnOf<Override>] extends [never]
        ? Omit<Base, keyof Override> & Override
        : StripCtx<FnOf<Override>>;

/** Non-disabled runtime operation entries. */
type OperationOverrides<Ops> = Ops extends { preset: unknown }
  ? Omit<Ops, "preset">
  : Ops extends readonly unknown[] | string
    ? {}
    : Ops;
export type ResourceOpsOf<R> = R extends { operations: infer Ops }
  ? OperationOverrides<Ops> extends infer Overrides
    ? Overrides extends Record<string, unknown>
      ? {
          [K in keyof Overrides as Overrides[K] extends false ? never : K]-?: Exclude<
            Overrides[K],
            false | undefined
          >;
        }
      : {}
    : {}
  : {};

// ---------------------------------------------------------------------------------------------
// Schemas (ADR-006): the runtime `schema` of an operation defines its body / query input and its
// response output. Path parameters stay outside schemas.
// ---------------------------------------------------------------------------------------------

/** One validator of a runtime operation's `schema`; `never` when the operation does not declare it. */
type SchemaPart<Op, K extends "body" | "query" | "item" | "response"> = Op extends {
  schema: infer S;
}
  ? S extends { [P in K]: infer V }
    ? V extends StandardSchemaV1
      ? V
      : never
    : never
  : never;

type WithSchemaBody<Base, S> = [S] extends [never]
  ? Base
  : Omit<Base, "body"> & { body: InferSchemaInput<S & StandardSchemaV1> };
type WithSchemaQuery<Base, S> = [S] extends [never]
  ? Base
  : Omit<Base, "query"> & { query: InferSchemaInput<S & StandardSchemaV1> };
type WithSchemaResponse<Base, S> = [S] extends [never]
  ? Base
  : Omit<Base, "response"> & { response: InferSchemaOutput<S & StandardSchemaV1> };

/** Request side: body and query input come from the schemas (applied before pagination wraps the query). */
type ApplySchemaRequest<Base, Rt, Entity = unknown> = Base extends (...args: never[]) => unknown
  ? Base
  : InfersQuery<Rt> extends true
    ? Omit<WithSchemaBody<Base, SchemaPart<Rt, "body">>, "query"> & { query: EntityFilter<Entity> }
    : WithSchemaQuery<WithSchemaBody<Base, SchemaPart<Rt, "body">>, SchemaPart<Rt, "query">>;

/**
 * Response side: applied after pagination wrapping, because a response schema validates the final
 * public result (for example the whole page envelope), never just the items.
 */
type ApplySchemaResponse<Base, Rt> = Base extends (...args: never[]) => unknown
  ? Base
  : WithSchemaResponse<ApplyBulk<Base, Rt>, SchemaPart<Rt, "response">>;

/** `bulk`: one entry per item of the response; `schema.item` types it (F-025). */
type ApplyBulk<Base, Rt> = [Rt] extends [never]
  ? Base
  : Rt extends { bulk: BulkOptions }
    ? Omit<Base, "response"> & {
        response: BulkResult<
          [SchemaPart<Rt, "item">] extends [never]
            ? unknown
            : InferSchemaOutput<SchemaPart<Rt, "item">>
        >;
      }
    : Base;

/** Query input of a request-style builtin that has no other query type. */
type SchemaQueryOr<Rt, Fallback, Entity = unknown> = [SchemaPart<Rt, "query">] extends [never]
  ? InfersQuery<Rt> extends true
    ? EntityFilter<Entity>
    : Fallback
  : InferSchemaInput<SchemaPart<Rt, "query">>;

// ---- operation selection (mirrors operation/expand.ts exactly) ----

type Convention<Name extends AllBuiltinOpName> = Conventions[Name];
type PresetSelected<Preset, Name extends AllBuiltinOpName> = Preset extends "all"
  ? true
  : Preset extends "crud"
    ? Convention<Name>["extended"] extends false
      ? true
      : false
    : Preset extends "read"
      ? Convention<Name>["access"] extends "read"
        ? true
        : false
      : Preset extends readonly unknown[]
        ? number extends Preset["length"]
          ? boolean
          : Name extends Preset[number]
            ? true
            : false
        : boolean;
type SelectionWithOverrides<
  Overrides,
  Name extends AllBuiltinOpName,
  Base,
> = Name extends keyof Overrides
  ? [Extract<Overrides[Name], false>] extends [never]
    ? [Extract<Overrides[Name], undefined>] extends [never]
      ? true
      : Base | true
    : [Exclude<Overrides[Name], false>] extends [never]
      ? false
      : boolean
  : Base;
type Selected<R, Name extends AllBuiltinOpName> = "operations" extends keyof R
  ? R extends { operations: infer Ops }
    ? Ops extends string | readonly unknown[]
      ? PresetSelected<Ops, Name>
      : Ops extends { preset: unknown }
        ? SelectionWithOverrides<
            OperationOverrides<Ops>,
            Name,
            PresetSelected<Ops extends { preset: infer P } ? P : "all", Name>
          >
        : string extends keyof Ops
          ? boolean
          : SelectionWithOverrides<Ops, Name, true>
    : boolean
  : true;
/** Builtin names that are certainly present for a resource config. */
export type KnownOpName<R> = {
  [Name in AllBuiltinOpName]: [Selected<R, Name>] extends [true] ? Name : never;
}[AllBuiltinOpName];
/** Builtin names that may be present (config is not narrow enough to decide). */
export type MaybeOpName<R> = {
  [Name in AllBuiltinOpName]: [Selected<R, Name>] extends [true] | [false] ? never : Name;
}[AllBuiltinOpName];

type EntityBuiltinName =
  | "getById"
  | "create"
  | "update"
  | "patch"
  | "getBy"
  | "findFirst"
  | "getAll"
  | "getMany"
  | "createMany";

/** Entity before a resource response schema runs. Key transforms still apply. */
type WireEntity<R, Meta, Root extends RootTypes> = TransformKeys<
  SourceEntity<R, Meta>,
  ResponseTransform<R, Root>
>;

type OptOutResult<Name, R, Meta, Root extends RootTypes> = Name extends "getBy" | "findFirst"
  ? WireEntity<R, Meta, Root> | null
  : Name extends "getAll" | "getMany" | "createMany"
    ? WireEntity<R, Meta, Root>[]
    : WireEntity<R, Meta, Root>;

/** `schema: { entity: false }` skips the resource entity schema, so the result is not its output. */
type ApplyEntityOptOut<Name, R, Meta, Root extends RootTypes, Base> = Name extends EntityBuiltinName
  ? [RuntimeOperation<R, Name>] extends [never]
    ? Base
    : RuntimeOperation<R, Name> extends { schema: { entity: false } }
      ? Omit<Base, "response"> & { response: OptOutResult<Name, R, Meta, Root> }
      : Base
  : Base;

type KeepEntitySchema<Name, R> = [SchemaOut<R>] extends [never]
  ? false
  : Name extends EntityBuiltinName
    ? [RuntimeOperation<R, Name>] extends [never]
      ? true
      : RuntimeOperation<R, Name> extends { schema: { entity: false } }
        ? false
        : true
    : false;

type PublicEntity<R, Meta, Root extends RootTypes, Name extends string> = [
  RuntimeOperation<R, Name>,
] extends [never]
  ? EntityOf<R, Meta, Root>
  : RuntimeOperation<R, Name> extends { schema: { entity: false } }
    ? WireEntity<R, Meta, Root>
    : EntityOf<R, Meta, Root>;

type EffectiveOpDef<
  Name extends AllBuiltinOpName,
  R,
  Meta,
  Root extends RootTypes,
> = Name extends "getAll"
  ? ApplySchemaResponse<
      ApplyOpPagination<
        ApplySchemaRequest<
          ApplyResponseParser<
            ApplyResponseType<
              ApplyEntityOptOut<
                Name,
                R,
                Meta,
                Root,
                MergeOp<
                  EntityBuiltinOps<R, Meta, Root>[Name & keyof EntityBuiltinOps<R, Meta, Root>],
                  SanitizeRuntimeOp<
                    Name extends keyof ResourceOpsOf<R> ? ResourceOpsOf<R>[Name] : never
                  >
                >
              >
            >,
            InheritedParser<ListScope<R, Name>, RuntimeOperation<R, Name>, Root>,
            Name,
            GetAllPagination<R>,
            KeepEntitySchema<Name, R>
          >,
          RuntimeOperation<R, Name>,
          EntityOf<R, Meta, Root>
        >,
        GetAllPagination<R>,
        RuntimeOperation<R, Name>,
        OpExtras<R, RuntimeOperation<R, Name>>
      >,
      RuntimeOperation<R, Name>
    >
  : ApplySchemaResponse<
      ApplySchemaRequest<
        ApplyResponseParser<
          ApplyResponseType<
            ApplyEntityOptOut<
              Name,
              R,
              Meta,
              Root,
              MergeOp<
                EntityBuiltinOps<R, Meta, Root>[Name & keyof EntityBuiltinOps<R, Meta, Root>],
                SanitizeRuntimeOp<
                  Name extends keyof ResourceOpsOf<R> ? ResourceOpsOf<R>[Name] : never
                >
              >
            >
          >,
          InheritedParser<ListScope<R, Name>, RuntimeOperation<R, Name>, Root>,
          Name,
          undefined,
          KeepEntitySchema<Name, R>
        >,
        RuntimeOperation<R, Name>,
        EntityOf<R, Meta, Root>
      >,
      RuntimeOperation<R, Name>
    >;
type RuntimeOperation<R, Name extends string> = Name extends keyof ResourceOpsOf<R>
  ? ResourceOpsOf<R>[Name]
  : never;

type ResourceParamName<R> = PathParamName<ResourcePathOf<R>>;

type LookupValue<R, Meta, Root extends RootTypes, K extends string> =
  EntityOf<R, Meta, Root> extends infer E
    ? Known<E> extends true
      ? K extends keyof E
        ? NonNullable<E[K]>
        : never
      : string | number
    : string | number;

type GetByOptions<R, Op, Params extends string> = RequestOptions<InferQuery<Op>> &
  SelectOption<SelectFields<RuntimeOperation<R, "getBy">, InferResponse<Op>>> &
  ([Params] extends [never] ? {} : { params: { [P in Params]: string | number } });

type GetByCall<
  R,
  Meta,
  Root extends RootTypes,
  Op = EffectiveOpDef<"getBy", R, Meta, Root>,
  Params extends string = Exclude<PathParamName<FullPath<R, "getBy", Op>>, "field" | "value">,
> = <
  K extends LookupFieldOf<R, Meta, Root>,
  O extends GetByOptions<R, Op, Params> = GetByOptions<R, Op, Params>,
>(
  field: K,
  value: LookupValue<R, Meta, Root, NoInfer<K>>,
  ...options: [Params] extends [never]
    ? [options?: O & ForbiddenCallOptions]
    : [options: O & ForbiddenCallOptions]
) => Promise<
  CallResult<InferResponse<Op>, O, FullResult<RuntimeOperation<R, "getBy">, InferResponse<Op>>>
>;

type SpecialResponse<Name extends string, R, Meta, Root extends RootTypes, Default> = [
  SchemaPart<RuntimeOperation<R, Name>, "response">,
] extends [never]
  ? ApplyResponseParser<
      ApplyResponseType<
        SanitizeRuntimeOp<
          [RuntimeOperation<R, Name>] extends [never] ? {} : RuntimeOperation<R, Name>
        >
      >,
      InheritedParser<ListScope<R, Name>, RuntimeOperation<R, Name>, Root>,
      Name,
      OptInPagination<R, RuntimeOperation<R, Name>>,
      KeepEntitySchema<Name, R>
    > extends { response: infer Res }
    ? unknown extends Res
      ? Default
      : Res
    : Default
  : InferSchemaOutput<SchemaPart<RuntimeOperation<R, Name>, "response">>;

type FindFirstResult<R, Meta, Root extends RootTypes> = SpecialResponse<
  "findFirst",
  R,
  Meta,
  Root,
  PublicEntity<R, Meta, Root, "findFirst"> | null
>;

type SpecialClientFn<Name extends string, R, Meta, Root extends RootTypes> = Name extends "exists"
  ? CallWithOptions<
      [id: IdOf<R, Meta, Root>],
      Exclude<
        PathParamName<
          FullPath<
            R,
            "exists",
            [RuntimeOperation<R, "exists">] extends [never] ? {} : RuntimeOperation<R, "exists">
          >
        >,
        FirstPathParam<
          EffectivePath<
            "exists",
            [RuntimeOperation<R, "exists">] extends [never] ? {} : RuntimeOperation<R, "exists">
          >
        >
      >,
      SchemaQueryOr<RuntimeOperation<R, "exists">, QueryParams>,
      SpecialResponse<"exists", R, Meta, Root, boolean>
    >
  : Name extends "getMany"
    ? BatchCall<
        R,
        Meta,
        Root,
        PathParamName<
          FullPath<
            R,
            "getMany",
            [RuntimeOperation<R, "getMany">] extends [never] ? {} : RuntimeOperation<R, "getMany">
          >
        >,
        PaginationModeQuery<
          SchemaQueryOr<RuntimeOperation<R, "getMany">, QueryParams, EntityOf<R, Meta, Root>>,
          OptInPagination<R, RuntimeOperation<R, "getMany">>
        >,
        [SchemaPart<RuntimeOperation<R, "getMany">, "response">] extends [never]
          ? IsPagMode<OptInPagination<R, RuntimeOperation<R, "getMany">>> extends true
            ? PagedResponse<
                SpecialResponse<"getMany", R, Meta, Root, PublicEntity<R, Meta, Root, "getMany">[]>,
                OptInPagination<R, RuntimeOperation<R, "getMany">>,
                RuntimeOperation<R, "getMany">,
                OpExtras<R, RuntimeOperation<R, "getMany">>
              >
            : SpecialResponse<"getMany", R, Meta, Root, PublicEntity<R, Meta, Root, "getMany">[]>
          : SpecialResponse<"getMany", R, Meta, Root, PublicEntity<R, Meta, Root, "getMany">[]>
      >
    : Name extends "findFirst"
      ? CallWithOptions<
          [],
          PathParamName<
            FullPath<
              R,
              Name,
              [RuntimeOperation<R, Name>] extends [never] ? {} : RuntimeOperation<R, Name>
            >
          >,
          FilterOf<R, Meta, Root, RuntimeOperation<R, "findFirst">>,
          FindFirstResult<R, Meta, Root>,
          SelectFields<RuntimeOperation<R, "findFirst">, FindFirstResult<R, Meta, Root>>,
          FullResult<RuntimeOperation<R, "findFirst">, FindFirstResult<R, Meta, Root>>
        >
      : Name extends "getBy"
        ? GetByCall<R, Meta, Root>
        : never;

type BatchResult<Data, O> = [O] extends [undefined]
  ? Data
  : O extends { select: readonly (infer K)[] }
    ? O extends { full: true }
      ? BatchResponse<ProjectRecords<Data, K>>
      : ProjectRecords<Data, K>
    : O extends { full: true }
      ? BatchResponse<Data>
      : Data;
type BatchOptions<R, Meta, Root extends RootTypes, Query, Result> = OperationOptions<
  Query,
  Result,
  SelectFields<RuntimeOperation<R, "getMany">, Result>
> & {
  sortBy?: GetManySort<
    unknown extends EntityOf<R, Meta, Root>
      ? string
      : Extract<keyof EntityOf<R, Meta, Root>, string>
  >;
};
type BatchCall<R, Meta, Root extends RootTypes, Params extends string, Query, Result> = [
  Params,
] extends [never]
  ? <O extends BatchOptions<R, Meta, Root, Query, Result> | undefined = undefined>(
      ids: IdOf<R, Meta, Root>[],
      options?: (O | BatchOptions<R, Meta, Root, Query, Result>) & ForbiddenCallOptions,
    ) => Promise<BatchResult<Result, O>>
  : <
      O extends BatchOptions<R, Meta, Root, Query, Result> & {
        params: { [P in Params]: string | number };
      },
    >(
      ids: IdOf<R, Meta, Root>[],
      options: O & ForbiddenCallOptions,
    ) => Promise<BatchResult<Result, O>>;

/** Definition-only controls cannot be smuggled through inferred generic options. */
type ForbiddenCallOptions = { responseType?: never; redirectOrigins?: never };

/** With `notModified: "result"` a `{ full: true }` response may be a 304 without data (F-032). */
type FullResult<Rt, Result> = [Rt] extends [never]
  ? Result
  : Rt extends { notModified: "result" }
    ? Result | undefined
    : Result;

/** `select` (F-015): the fields a builtin entity read should return, `never` for other results. */
type SelectOption<Fields extends string> = [Fields] extends [never]
  ? { select?: never }
  : { select?: readonly Fields[] };
/** No projection when the result is not made of the entity: an explicit `schema.response`. */
type SelectFields<Rt, Result> = [SchemaPart<Rt, "response">] extends [never]
  ? unknown extends Result
    ? never
    : FieldsOf<Result>
  : never;

type SpecialName = "exists" | "getMany" | "findFirst" | "getBy";

type ClientFnFor<Name extends AllBuiltinOpName, R, Meta, Root extends RootTypes> = [
  FnOf<RuntimeOperation<R, Name>>,
] extends [never]
  ? IsDeclared<RuntimeOperation<R, Name>, Name, Root["next"]> extends true
    ? DeclaredCall<
        R,
        Meta,
        Root,
        SignatureName<Name, RuntimeOperation<R, Name>>,
        RuntimeOperation<R, Name>
      >
    : BuiltinFn<Name, R, Meta, Root>
  : StripCtx<FnOf<RuntimeOperation<R, Name>>>;
type BuiltinFn<
  Name extends AllBuiltinOpName,
  R0,
  Meta,
  Root extends RootTypes,
  R = WithOpTransforms<R0, RuntimeOperation<R0, Name>>,
> = Name extends "getAll"
  ? ListCall<R, Meta, Root>
  : Name extends "getById" | "delete"
    ? IdentityCall<Name, R, Meta, Root>
    : Name extends "update" | "patch"
      ? IdentityMutationCall<Name, R, Meta, Root>
      : Name extends SpecialName
        ? SpecialClientFn<Name, R, Meta, Root>
        : CustomCall<
            R,
            Name,
            EffectiveOpDef<Name, R, Meta, Root>,
            EffectiveOpDef<Name, R, Meta, Root>,
            Root["next"]
          >;

type FirstPathParam<Path extends string> = FirstPathParamOf<LiteralColons<Path>>;
type FirstPathParamOf<Path extends string> = Path extends
  `http://${infer Rest}` | `https://${infer Rest}`
  ? Rest extends `${string}/${infer Tail}`
    ? FirstPathParamOf<`/${Tail}`>
    : never
  : Path extends `${string}:${infer Param}/${string}`
    ? Param
    : Path extends `${string}:${infer Param}`
      ? Param
      : never;

type OperationOptions<Query, Result, Fields extends string = never> = RequestOptions<Query> &
  SelectOption<Fields> &
  ([Result] extends [PaginatedResult]
    ? { pagination?: LogicalPaginationInput }
    : { pagination?: never });

type CallWithOptions<
  Args extends unknown[],
  Params extends string,
  Query,
  Result,
  Fields extends string = never,
  Full = Result,
> = [Params] extends [never]
  ? <O extends OperationOptions<Query, Result, Fields> | undefined = undefined>(
      ...args: [
        ...Args,
        options?: (O | OperationOptions<Query, Result, Fields>) & ForbiddenCallOptions,
      ]
    ) => Promise<CallResult<Result, O, Full>>
  : <
      O extends OperationOptions<Query, Result, Fields> & {
        params: { [K in Params]: string | number };
      },
    >(
      ...args: [...Args, options: O & ForbiddenCallOptions]
    ) => Promise<CallResult<Result, O, Full>>;

type IdentityCall<
  Name extends "getById" | "delete",
  R,
  Meta,
  Root extends RootTypes,
  Op = EffectiveOpDef<Name, R, Meta, Root>,
> = CallWithOptions<
  [id: IdOf<R, Meta, Root>],
  Exclude<PathParamName<FullPath<R, Name, Op>>, FirstPathParam<EffectivePath<Name, Op>>>,
  InferQuery<Op>,
  InferResponse<Op>,
  Name extends "getById" ? SelectFields<RuntimeOperation<R, Name>, InferResponse<Op>> : never,
  FullResult<RuntimeOperation<R, Name>, InferResponse<Op>>
>;

type IdentityMutationCall<
  Name extends "update" | "patch",
  R,
  Meta,
  Root extends RootTypes,
  Op = EffectiveOpDef<Name, R, Meta, Root>,
> = CallWithOptions<
  HasBody<Name, Op, Root["next"]> extends true
    ? [id: IdOf<R, Meta, Root>, body: InferBody<Op>]
    : [id: IdOf<R, Meta, Root>],
  Exclude<PathParamName<FullPath<R, Name, Op>>, FirstPathParam<EffectivePath<Name, Op>>>,
  InferQuery<Op>,
  InferResponse<Op>
>;

type ListOptions<R, Op> = OperationOptions<
  InferQuery<Op>,
  InferResponse<Op>,
  SelectFields<RuntimeOperation<R, "getAll">, InferResponse<Op>>
>;
type ListCall<R, Meta, Root extends RootTypes, Op = EffectiveOpDef<"getAll", R, Meta, Root>> =
  HasBody<"getAll", Op, Root["next"]> extends true
    ? PathParamName<FullPath<R, "getAll", Op>> extends never
      ? <O extends ListOptions<R, Op> | undefined = undefined>(
          body: InferBody<Op>,
          options?: (O | ListOptions<R, Op>) & ForbiddenCallOptions,
        ) => Promise<
          CallResult<
            InferResponse<Op>,
            O,
            FullResult<RuntimeOperation<R, "getAll">, InferResponse<Op>>
          >
        >
      : <
          O extends ListOptions<R, Op> & {
            params: PathParamsOf<FullPath<R, "getAll", Op>>;
          },
        >(
          body: InferBody<Op>,
          options: O & ForbiddenCallOptions,
        ) => Promise<
          CallResult<
            InferResponse<Op>,
            O,
            FullResult<RuntimeOperation<R, "getAll">, InferResponse<Op>>
          >
        >
    : PathParamName<FullPath<R, "getAll", Op>> extends never
      ? <O extends ListOptions<R, Op> | undefined = undefined>(
          options?: (O | ListOptions<R, Op>) & ForbiddenCallOptions,
        ) => Promise<
          CallResult<
            InferResponse<Op>,
            O,
            FullResult<RuntimeOperation<R, "getAll">, InferResponse<Op>>
          >
        >
      : <
          O extends ListOptions<R, Op> & {
            params: PathParamsOf<FullPath<R, "getAll", Op>>;
          },
        >(
          options: O & ForbiddenCallOptions,
        ) => Promise<
          CallResult<
            InferResponse<Op>,
            O,
            FullResult<RuntimeOperation<R, "getAll">, InferResponse<Op>>
          >
        >;

/** An operation-level `transforms.response` overrides resource and root for that operation's types. */
type WithOpTransforms<R, Op> = [Op] extends [never]
  ? R
  : Op extends { transforms: { response: infer Rule extends KeyTransformConfig | false } }
    ? Omit<R, "transforms"> & { transforms: { response: Rule } }
    : R;
type CustomOpName<R> = Exclude<keyof ResourceOpsOf<R>, AllBuiltinOpName>;
type CustomClientFn<R, Meta, Root extends RootTypes, Name extends CustomOpName<R>> = [
  FnOf<ResourceOpsOf<R>[Name]>,
] extends [never]
  ? DeclaredCall<R, Meta, Root, Extract<Name, string>, ResourceOpsOf<R>[Name]>
  : StripCtx<FnOf<ResourceOpsOf<R>[Name]>>;

/**
 * `signature: "declared"`: an operation named like a builtin that is not one (F-007, F-022). In
 * edition "next" also a builtin that takes an id, with a path that has no parameter for it (F-004).
 */
type IsDeclared<Op, Name = never, Next = false> = [Op] extends [never]
  ? false
  : Op extends { signature: "declared" }
    ? true
    : Next extends true
      ? Name extends "getById" | "update" | "patch" | "delete"
        ? Op extends { path: infer P extends string }
          ? string extends P
            ? false
            : [PathParamName<P>] extends [never]
              ? true
              : false
          : false
        : false
      : false;
/**
 * A name no convention knows for such an operation, so every builtin default falls away. `own` marks
 * the ones without `signature`: they still send the builtin's method.
 */
type SignatureName<Name, Op, Next = false> =
  IsDeclared<Op, Name, Next> extends true
    ? Op extends { signature: "declared" }
      ? `declared ${Name & string}`
      : `own ${Name & string}`
    : Name;

/** An operation typed only by its own definition. */
type DeclaredCall<R, Meta, Root extends RootTypes, Name extends string, Op> = CustomCall<
  WithOpTransforms<R, Op>,
  Name,
  ApplySchemaResponse<
    ApplyOpPagination<
      ApplySchemaRequest<
        ApplyResponseParser<ApplyResponseType<SanitizeRuntimeOp<Op>>, InheritedParser<R, Op, Root>>,
        Op,
        EntityOf<R, Meta, Root>
      >,
      OptInPagination<R, Op>,
      Op,
      OpExtras<R, Op>
    >,
    Op
  >,
  Op,
  Root["next"]
>;

type CustomCall<
  R,
  Name extends string,
  Op,
  Rt = Op,
  Next = false,
  Params extends string = PathParamName<FullPath<R, Name, Op>>,
> = CallWithOptions<
  HasBody<Name, Op, Next> extends true
    ? [Params] extends [never]
      ? [undefined] extends [InferBody<Op>]
        ? [body?: InferBody<Op>]
        : [body: InferBody<Op>]
      : [body: InferBody<Op>]
    : [],
  Params,
  InferQuery<Op>,
  InferResponse<Op>,
  never,
  FullResult<Rt, InferResponse<Op>>
>;

/** Classify builtins by convention, HTTP operations by method and function operations by kind. */
export type OperationKindOf<R, Name> = Name extends keyof ResourceOpsOf<R>
  ? ResourceOpsOf<R>[Name] extends { readOnly: true }
    ? "read"
    : ResourceOpsOf<R>[Name] extends { method: infer Method extends string }
      ? RequiredKind<Method>
      : SignatureName<Name, ResourceOpsOf<R>[Name]> extends AllBuiltinOpName
        ? Conventions[Name & AllBuiltinOpName]["access"]
        : ResourceOpsOf<R>[Name] extends { kind: infer Kind extends "read" | "write" }
          ? Kind
          : ResourceOpsOf<R>[Name] extends (...args: never[]) => unknown
            ? never
            : ResourceOpsOf<R>[Name] extends { run: unknown }
              ? never
              : "read"
  : Name extends AllBuiltinOpName
    ? Conventions[Name]["access"]
    : never;

/** Typed view of the non-enumerable metadata every resource client carries. */
export type OperationMetadataBrand<R> = {
  readonly [OPERATION_METADATA]: {
    readonly [Name in KnownOpName<R> | CustomOpName<R>]: OperationMetadata<
      OperationKindOf<R, Name>
    >;
  } & {
    readonly [Name in MaybeOpName<R>]?: OperationMetadata<OperationKindOf<R, Name>>;
  };
};

/** Operation-name → `"read" | "write"` map of a resource client type (`never` for non-Apixa objects). */
export type OperationKindsOf<Client> = Client extends {
  readonly [OPERATION_METADATA]: infer M;
}
  ? { [K in keyof M]-?: NonNullable<M[K]> extends OperationMetadata<infer Kind> ? Kind : never }
  : never;

declare const mockedResource: unique symbol;
declare const apixaClient: unique symbol;

/** Type-only marker carried by mocked resources (enables `resetMock(api.users)`). */
export type MockedResource = { readonly [mockedResource]: true };

/** Type-only marker carried by every client from `defineApi()` (enables `resetMock(api)`). */
export type ApixaClient = { readonly [apixaClient]: true };

/** Runtime config controls method names and paths; metadata and mock data control payload types. */
export type ResourceClient<
  R extends { path: string } = { path: string },
  Meta = unknown,
  Root extends RootTypes = RootTypes,
> = {
  [Name in KnownOpName<R>]: ClientFnFor<Name, R, Meta, Root>;
} & { [Name in MaybeOpName<R>]?: ClientFnFor<Name, R, Meta, Root> } & {
  [Name in CustomOpName<R>]: CustomClientFn<R, Meta, Root, Name>;
} & OperationMetadataBrand<R> &
  (HasMock<R> extends true ? MockedResource : {});

type ResourcesOf<Config> = Config extends { resources: infer Res } ? Res : {};

/**
 * Entity for one resource. An explicit `defineApi<ApiState>()` entry wins. Otherwise use the
 * entity carried by `createResource<T>`. A plain resource stays `unknown` (mock data can still fill it).
 */
type ResourceEntity<Meta, K, R> = [K] extends [keyof Meta]
  ? [unknown] extends [Meta[K]]
    ? EntityBrandOf<R>
    : Meta[K]
  : EntityBrandOf<R>;

/** Client type: one property per `resources` key in the runtime config. */
export type ApiClient<Meta, Config, InheritedParse = never> = {
  readonly [K in keyof ResourcesOf<Config>]: ResourcesOf<Config>[K] extends { path: string }
    ? ResourceClient<
        ResourcesOf<Config>[K],
        ResourceEntity<Meta, K, ResourcesOf<Config>[K]>,
        RootTypesOf<Config, false, InheritedParse>
      >
    : never;
} & ApixaClient;

export type ApisClient<Defs, Configs, InheritedParse = never> = {
  readonly [K in keyof Configs]: ApiClient<
    K extends keyof Defs ? Defs[K] : unknown,
    Configs[K],
    InheritedParse
  >;
};

// ---------------------------------------------------------------------------------------------
// Input constraints and compile-time validation (exact keys, metadata/runtime agreement).
// ---------------------------------------------------------------------------------------------

/** `defineApi()` input with no metadata. `S` is the `schema` option type (see `OperationDefinition`). */
export type InferredApiInput<S = OperationSchema> = ApiRootConfig<S>;

/** `defineApi<T>()` input: every resource declared in `T` must exist under `resources`. */
export type ApiInput<T, S = OperationSchema> = Omit<ApiRootConfig<S>, "resources"> & {
  resources: { [K in keyof T]: ResourceDefinition<S> } & Record<string, ResourceDefinition<S>>;
};

export type InferredApisInput = Record<string, InferredApiInput>;
export type ApisInput<Defs> = { [K in keyof Defs]: ApiInput<Defs[K]> } & Record<
  string,
  InferredApiInput
>;

/**
 * Minimal structural constraint for `const Config` / `const Configs` inference in `defineApi` and
 * `defineApis`. Leaf option types are checked by `NoInfer<ApiInput<...>>` and `ValidateConfig` so
 * a single invalid option never collapses sibling resources or operations.
 */
export type StructuralApiInput = {
  baseURL: string;
  resources: Record<string, { path: string }>;
};

export type StructuralApisInput = Record<string, StructuralApiInput>;

/** Error marker. An object type (not a literal) so intersections never collapse to `never`. */
export type ConfigTypeError<Message extends string> = {
  readonly [K in `apixa config error: ${Message}`]: Message;
} & { readonly "apixa config error": Message };

type Exact<T, Shape> = {
  [
    K in Exclude<keyof T, keyof Shape> as K extends string ? K : never
  ]: ConfigTypeError<`Unknown option "${K & string}"`>;
};

type RequiredKind<M> = M extends "GET" | "HEAD" | "OPTIONS" ? "read" : "write";
type ValidateMethodKind<Name, Op> = Op extends { readOnly: true }
  ? Op extends { kind: "write" }
    ? { kind: ConfigTypeError<"readOnly: true makes a read, so kind cannot be write"> }
    : unknown
  : Op extends { method: infer Method extends string }
    ? Op extends { kind: infer Kind }
      ? Kind extends RequiredKind<Method>
        ? unknown
        : {
            method: ConfigTypeError<`HTTP method "${Method}" requires kind "${RequiredKind<Method>}"`>;
          }
      : unknown
    : Name extends AllBuiltinOpName | `own ${string}`
      ? unknown
      : Op extends { kind: infer Kind }
        ? Kind extends "write"
          ? {
              kind: ConfigTypeError<`custom operation "${Name & string}" defaults to GET, which requires kind "read"`>;
            }
          : unknown
        : unknown;

type EffectiveKind<Name, Op> = Op extends { readOnly: true } ? "read" : MethodKind<Name, Op>;
type MethodKind<Name, Op> = Op extends { method: infer Method extends string }
  ? RequiredKind<Method>
  : Name extends AllBuiltinOpName
    ? Conventions[Name]["access"]
    : Name extends `own ${string}`
      ? RequiredKind<DefaultMethod<Name>>
      : Op extends { kind: infer Kind }
        ? Kind
        : never;
type ValidateIdempotency<Name, Op> = Op extends { idempotency: infer I }
  ? [I] extends [false | undefined]
    ? unknown
    : [EffectiveKind<Name, Op>] extends ["write"]
      ? unknown
      : { idempotency: ConfigTypeError<`idempotency is only for write operations`> }
  : unknown;

type ValidateDataFormat<Name, Op> = Op extends { dataFormat: unknown }
  ? [MethodKind<Name, Op>] extends ["write"]
    ? unknown
    : { dataFormat: ConfigTypeError<`dataFormat is only for write operations`> }
  : unknown;

type IsUnion<T, U = T> = [T] extends [never]
  ? false
  : T extends unknown
    ? [U] extends [T]
      ? false
      : true
    : never;
type StrategyName<Mode> = Mode extends `${infer S extends PaginationStrategy}?` ? S : Mode;
/**
 * `true` when the type no longer says which strategy the configuration uses (a variable annotated as
 * `ResourcePagination`, F-014). The result type would be wrong, so such a configuration is refused.
 */
type StrategyLost<P> = [Extract<P, object>] extends [never]
  ? IsUnion<StrategyName<Exclude<PaginationModeOf<P>, undefined>>>
  : undefined extends PaginationModeOf<Extract<P, object>>
    ? true
    : IsUnion<StrategyName<Exclude<PaginationModeOf<P>, undefined>>>;
type StrategyLostError =
  ConfigTypeError<`the pagination strategy is not a literal type, so the result type cannot be inferred; write the configuration inline or declare it with "as const satisfies ResourcePagination"`>;
type PaginationSetting<P, Key extends string> = [P] extends [ResourcePagination | undefined]
  ? true extends StrategyLost<P>
    ? { [K in Key]: StrategyLostError }
    : unknown
  : { [K in Key]: ConfigTypeError<`invalid pagination setting`> };

type ValidateOpPagination<Name, Op> = Op extends { pagination: infer P }
  ? [P] extends [undefined]
    ? unknown
    : Name extends AllBuiltinOpName
      ? Name extends "getAll" | "getMany"
        ? PaginationSetting<P, "pagination">
        : {
            pagination: ConfigTypeError<`pagination is only supported on list operations (getAll, getMany, or custom declarative operations)`>;
          }
      : PaginationSetting<P, "pagination">
  : unknown;

type SchemaFields = "body" | "query" | "item" | "response";

type ErrorStatusMapKey = `${number}` | number | "3XX" | "4XX" | "5XX" | "default";

/** `true` for a validator or a status map whose keys are statuses and whose values are validators or `false`. */
type ErrorSchemaConfig<E> = [E] extends [StandardSchemaV1]
  ? true
  : [E] extends [object]
    ? [keyof E] extends [never]
      ? false
      : Exclude<keyof E, ErrorStatusMapKey> extends never
        ? E[keyof E] extends StandardSchemaV1 | false | undefined
          ? true
          : false
        : false
    : false;

/** Compile-time mirror of the runtime `schema` checks that TypeScript can decide from literals. */
type ValidateOpSchema<Name, Op, Next> = Op extends { schema: infer S }
  ? [S] extends [undefined]
    ? unknown
    : S extends object
      ? {
          schema: {
            [
              K in Exclude<keyof S, SchemaFields | "error" | "entity">
            ]: ConfigTypeError<`Unknown schema key "${K & string}". Use { body?, query?, item?, response?, error?, entity? }`>;
          } & {
            [K in Extract<keyof S, SchemaFields>]: S[K] extends
              StandardSchemaV1 | (K extends "query" ? "infer" : never)
              ? unknown
              : ConfigTypeError<"Expected a Standard Schema V1-compatible validator">;
          };
        } & (S extends { entity: infer E }
          ? [E] extends [false]
            ? unknown
            : { schema: { entity: ConfigTypeError<"entity must be false"> } }
          : unknown) &
          (S extends { error: infer E }
            ? [E] extends [false]
              ? unknown
              : ErrorSchemaConfig<E> extends true
                ? unknown
                : {
                    schema: {
                      error: ConfigTypeError<"Expected a Standard Schema V1-compatible validator or a status map of validators">;
                    };
                  }
            : unknown) &
          (S extends { body: unknown }
            ? HasBody<Name & string, Op, Next> extends true
              ? unknown
              : { schema: { body: ConfigTypeError<"this operation has no request body"> } }
            : unknown)
      : {
          schema: ConfigTypeError<"schema must be an object { body?, query?, item?, response?, error?, entity? }">;
        }
  : unknown;

type ValidateResourcePagination<R> = R extends { pagination: unknown }
  ? {
      pagination: ConfigTypeError<`renamed to paginationConfig; operation pagination stays the on/off switch`>;
    }
  : R extends { paginationConfig: infer P }
    ? PaginationSetting<P, "paginationConfig">
    : unknown;

type ValidateOperation<Name, Op, Next> = Op extends (...args: never[]) => unknown
  ? Name extends AllBuiltinOpName
    ? unknown
    : ConfigTypeError<`custom function operation "${Name & string}" requires { kind, run }`>
  : Name extends AllBuiltinOpName
    ? Op extends { kind: unknown }
      ? {
          kind: ConfigTypeError<`builtin "${Name & string}" has a fixed kind; kind is for custom operations`>;
        }
      : ValidateOperationShape<Name, Op, Next>
    : ValidateOperationShape<Name, Op, Next>;

type ValidateRequestTransform<R> = R extends { keys: unknown }
  ? ValidateTransformRule<R>
  : R extends { query: unknown } | { body: unknown }
    ? Exact<R, { query: unknown; body: unknown }> & {
        [K in keyof R & ("query" | "body")]: ValidateTransformRule<R[K]>;
      }
    : ValidateTransformRule<R>;
type ValidateTransformRule<R> = [R] extends [false | undefined]
  ? unknown
  : R extends object
    ? Exact<R, KeyTransformConfig>
    : ConfigTypeError<"Expected { keys, exclude?, preserve?, maxDepth? } or false">;
type ValidateTransformsConfig<T> = Exact<T, { request: unknown; response: unknown }> &
  (T extends { request: infer Req } ? { request: ValidateRequestTransform<Req> } : unknown) &
  (T extends { response: infer Res } ? { response: ValidateTransformRule<Res> } : unknown);
type ValidateResponseOptions<Resp> = Resp extends object
  ? Exact<Resp, { unwrap: unknown; parse: unknown; validate: unknown }>
  : unknown;

type ValidateMiddlewareHooks<M> = [M] extends [undefined]
  ? unknown
  : M extends readonly unknown[]
    ? ConfigTypeError<"middleware must be an object { onRequest?, onAttempt?, onAttemptResponse?, onResponse?, onError? }">
    : M extends object
      ? Exact<
          M,
          {
            onRequest: unknown;
            onAttempt: unknown;
            onAttemptResponse: unknown;
            onResponse: unknown;
            onError: unknown;
          }
        >
      : ConfigTypeError<"middleware must be an object { onRequest?, onAttempt?, onAttemptResponse?, onResponse?, onError? }">;

type ValidateOperationShape<Name, Op, Next> = Op extends { run: unknown }
  ? Exact<Op, { kind: unknown; run: unknown; presigned?: unknown; readOnly?: unknown }> &
      (Name extends AllBuiltinOpName
        ? unknown
        : Op extends { kind: "read" | "write" }
          ? unknown
          : {
              kind: ConfigTypeError<`custom operation "${Name & string}" requires kind "read" or "write"`>;
            })
  : Op extends true
    ? Name extends AllBuiltinOpName
      ? unknown
      : ConfigTypeError<`true cannot create custom operation "${Name & string}"; give it { method, path } or a function`>
    : Op extends object
      ? Exact<Op, OperationDefinition> &
          (Name extends AllBuiltinOpName
            ? Op extends { mock: unknown }
              ? {
                  mock: ConfigTypeError<`builtin "${Name & string}" is simulated by Core; mock is for custom operations`>;
                }
              : unknown
            : unknown) &
          ValidateMethodKind<Name, Op> &
          ValidateIdempotency<Name, Op> &
          ValidateDataFormat<Name, Op> &
          ValidateOpPagination<Name, Op> &
          ValidateOpSchema<Name, Op, Next> &
          (Op extends { transforms: infer T }
            ? { transforms: ValidateTransformsConfig<T> }
            : unknown) &
          (Op extends { response: infer Resp }
            ? { response: ValidateResponseOptions<Resp> }
            : unknown) &
          (Op extends { middleware: infer M }
            ? { middleware: ValidateMiddlewareHooks<M> }
            : unknown) &
          unknown
      : Op extends false | undefined
        ? unknown
        : ConfigTypeError<`operation "${Name & string}" must be a declaration or a boolean`>;

type ValidateMock<M, Meta> = M extends string
  ? M extends MockDatasetId
    ? MockMatchesMeta<M, Meta>
    : ConfigTypeError<`"${M}" is not a known dataset id. Use a catalog id from apixa/mocking, inline records, or a provider.`>
  : ValidateMockSource<M, Meta>;

type ValidateMockSource<M, Meta> = M extends { data: infer D }
  ? Exact<
      M,
      { data: unknown; idKey: unknown; seed: unknown; storage: unknown; fixtures: unknown }
    > &
      (M extends { seed: infer S }
        ? { seed: Exact<S, { limit: unknown; offset: unknown }> }
        : unknown) &
      (M extends { idKey: infer K }
        ? Known<MockEntityOf<D>> extends true
          ? K extends keyof MockEntityOf<D>
            ? unknown
            : { idKey: ConfigTypeError<`idKey must be a field of the mock records`> }
          : unknown
        : unknown) &
      MockMatchesMeta<M, Meta>
  : MockMatchesMeta<M, Meta>;

type MockValidationEntity<M> =
  MockDataOf<M> extends infer D
    ? D extends MockDatasetId
      ? MockDatasetCatalog[D]["entity"]
      : D extends readonly (infer E)[]
        ? ResolveMockFixtures<E>
        : D extends (...args: never[]) => infer Ret
          ? Awaited<Ret> extends readonly (infer E)[]
            ? ResolveMockFixtures<E>
            : unknown
          : unknown
    : unknown;

/**
 * Inline records are inferred deeply `readonly`, and a readonly array is never assignable to a
 * mutable `T[]`. Drop `readonly` only (no widening: literals stay literals, so a value outside a
 * union is still refused) before comparing with the declared entity.
 *
 * - Arrays and tuples go through a homomorphic mapped type over `T` itself, so a tuple stays a
 *   tuple: positions, length, optional and rest elements are kept (`readonly ["a", 1]` → `["a", 1]`).
 * - An object whose plain copy is not assignable back to it (a class with `private` or `#private`
 *   members) is left untouched, so its nominal identity survives. Opaque values are never walked.
 */
type MockWritable<T> = T extends Opaque
  ? T
  : T extends readonly unknown[]
    ? { -readonly [K in keyof T]: MockWritable<T[K]> }
    : T extends object
      ? { [K in keyof T]: T[K] } extends T
        ? { -readonly [K in keyof T]: MockWritable<T[K]> }
        : T
      : T;

type MockMatchesMeta<M, Meta> = unknown extends Meta
  ? unknown
  : Known<MockValidationEntity<M>> extends true
    ? MockWritable<MockValidationEntity<M>> extends Meta
      ? unknown
      : ConfigTypeError<"mock data does not match the declared entity type">
    : unknown;

/**
 * `fileFields` against the public entity. Array form: each name must be a file-capable entity key
 * (also gives autocomplete). Object form: same keys, options checked exactly. An entity that is not
 * known (no metadata / untyped mock) cannot be checked.
 */
type ValidateFileFields<F, E, InputNames extends string> =
  Known<E> extends true
    ? F extends readonly unknown[]
      ? readonly (FileFieldCandidates<E> | InputNames)[]
      : {
          [K in keyof F]: K extends FileFieldCandidates<E> | InputNames
            ? Exact<F[K], FileFieldOptions> & FileFieldOptions
            : ConfigTypeError<`"${K & string}" is not a string or string[] field of the entity`>;
        }
    : unknown;

type DeclaredTransferFields<R> = R extends { fileFields: infer F }
  ? F extends readonly string[]
    ? F[number]
    : keyof F
  : never;
type ValidateTransfer<Name, Op, R> = Op extends { transfer: { source: infer S } }
  ? (EffectiveKind<Name, Op> extends "write"
      ? unknown
      : { transfer: ConfigTypeError<"transfer is only for write operations"> }) &
      (Op extends { dataFormat: unknown }
        ? { transfer: ConfigTypeError<"transfer cannot combine with outer dataFormat"> }
        : unknown) &
      (S extends string
        ? string extends S
          ? unknown
          : S extends DeclaredTransferFields<R>
            ? unknown
            : {
                transfer: {
                  source: ConfigTypeError<"transfer source must name a declared file field">;
                };
              }
        : unknown)
  : unknown;

type ValidateOperationMap<Ops, R, Next> = {
  [O in keyof Ops]: ValidateOperation<SignatureName<O, Ops[O], Next>, Ops[O], Next> &
    ValidateTransfer<SignatureName<O, Ops[O], Next>, Ops[O], R>;
};

type ValidateOperations<Ops, R, Next> = Ops extends string | readonly unknown[]
  ? unknown
  : ValidateOperationMap<OperationOverrides<Ops>, R, Next>;

/**
 * The identity field is declared once, on the resource. `mock: { idKey }` repeats it and must agree
 * (construction throws otherwise); two different literals are flagged here as well.
 */
type MockIdKeyConflict<R> = R extends { idKey: infer K; mock: { idKey: infer MK } }
  ? string extends K
    ? unknown
    : string extends MK
      ? unknown
      : [K] extends [MK]
        ? unknown
        : {
            mock: {
              idKey: ConfigTypeError<"mock.idKey must match the resource idKey. Declare the identity field once, on the resource.">;
            };
          }
  : unknown;

type ValidateResource<R, Meta, Root extends RootTypes> = Exact<R, ResourceDefinition> &
  (R extends { idKey: infer K }
    ? unknown extends SourceEntity<R, Meta>
      ? unknown
      : K extends keyof SourceEntity<R, Meta>
        ? NonNullable<SourceEntity<R, Meta>[K]> extends string | number
          ? unknown
          : { idKey: ConfigTypeError<"idKey must name a string or number identity field"> }
        : { idKey: ConfigTypeError<"idKey must be a field of the entity"> }
    : unknown) &
  (R extends { operations: infer Ops }
    ? {
        operations: ValidateOperations<Ops, R, Root["next"]>;
      }
    : unknown) &
  (R extends { mock: infer M } ? { mock: ValidateMock<M, Meta> } : unknown) &
  MockIdKeyConflict<R> &
  (R extends { fileFields: infer F }
    ? {
        fileFields: ValidateFileFields<
          F,
          EntityOf<R, Meta, Root>,
          [InputOf<R>] extends [never] ? never : FileFieldCandidates<InputOf<R>>
        >;
      }
    : unknown) &
  (R extends { transforms: infer T } ? { transforms: ValidateTransformsConfig<T> } : unknown) &
  (R extends { response: infer Resp } ? { response: ValidateResponseOptions<Resp> } : unknown) &
  (R extends { middleware: infer M } ? { middleware: ValidateMiddlewareHooks<M> } : unknown) &
  (R extends { settings: infer S } ? { settings: ValidateSettings<S, "resource"> } : unknown) &
  SameScopeConflict<R> &
  ValidateResourceSchemaBlock<R> &
  ValidateEntitySchema<R, Meta, Root> &
  StrictOperations<R, Root> &
  ValidateResourcePagination<R>;

type SettingsKeys = {
  request?: unknown;
  retry?: unknown;
  response?: unknown;
  validation?: unknown;
  serialization?: unknown;
  middleware?: unknown;
};

type ValidateSettings<S, Scope extends "api" | "resource"> = [S] extends [undefined]
  ? unknown
  : S extends object
    ? Exact<S, SettingsKeys> &
        (S extends { request: infer R } ? { request: Exact<R, { timeout?: unknown }> } : unknown) &
        (S extends { response: infer R }
          ? {
              response: Exact<
                R,
                { order?: unknown; unwrap?: unknown; parse?: unknown; validate?: unknown }
              >;
            }
          : unknown) &
        (S extends { validation: infer R }
          ? { validation: Exact<R, { strict?: unknown }> }
          : unknown) &
        (S extends { serialization: infer R }
          ? Scope extends "resource"
            ? {
                serialization: ConfigTypeError<"query serialization is client-wide. Set it on defineApi() or defineApis(), not on a resource.">;
              }
            : {
                serialization: Exact<
                  R,
                  { queryArrayFormat?: unknown; query?: unknown; querySerializer?: unknown }
                >;
              }
          : unknown) &
        (S extends { middleware: infer M } ? { middleware: ValidateMiddlewareHooks<M> } : unknown)
    : ConfigTypeError<"settings must be an object">;

type HookConflict<Layer, Key extends "unwrap" | "parse" | "validate"> = Layer extends {
  response: infer Legacy;
  settings: { response: infer Modern };
}
  ? Legacy extends Record<Key, infer L>
    ? Modern extends Record<Key, infer M>
      ? [L] extends [undefined]
        ? unknown
        : [M] extends [undefined]
          ? unknown
          : {
              response: ConfigTypeError<`response.${Key} and settings.response.${Key} both set the same option at this scope`>;
            }
      : unknown
    : unknown
  : unknown;

type SameScopeConflict<Layer> = (Layer extends { retry: infer L; settings: { retry: infer M } }
  ? [L] extends [undefined]
    ? unknown
    : [M] extends [undefined]
      ? unknown
      : {
          retry: ConfigTypeError<"retry and settings.retry both set the same option at this scope">;
        }
  : unknown) &
  (Layer extends { timeout: infer L; settings: { request: { timeout: infer M } } }
    ? [L] extends [undefined]
      ? unknown
      : [M] extends [undefined]
        ? unknown
        : {
            timeout: ConfigTypeError<"timeout and settings.request.timeout both set the same option at this scope">;
          }
    : unknown) &
  (Layer extends { middleware: infer L; settings: { middleware: infer M } }
    ? [L] extends [undefined]
      ? unknown
      : [M] extends [undefined]
        ? unknown
        : {
            middleware: ConfigTypeError<"middleware and settings.middleware both set the same option at this scope">;
          }
    : unknown) &
  HookConflict<Layer, "unwrap"> &
  HookConflict<Layer, "parse"> &
  HookConflict<Layer, "validate">;

type Compatible<A, B> = [A] extends [B] ? true : [B] extends [A] ? true : false;

type PublicExplicit<R, Meta, Root extends RootTypes> = TransformKeys<
  SourceEntity<R, Meta>,
  ResponseTransform<R, Root>
>;

type ValidateEntitySchema<R, Meta, Root extends RootTypes> = [SchemaOut<R>] extends [never]
  ? unknown
  : (unknown extends Meta
      ? unknown
      : Compatible<SchemaOut<R>, PublicExplicit<R, Meta, Root>> extends true
        ? unknown
        : {
            schema: {
              response: ConfigTypeError<"schema.response output is incompatible with the declared entity">;
            };
          }) &
      (R extends { mock: infer M }
        ? unknown extends MockEntityOf<M>
          ? unknown
          : Compatible<
                SchemaOut<R>,
                TransformKeys<MockEntityOf<M>, ResponseTransform<R, Root>>
              > extends true
            ? unknown
            : {
                schema: {
                  response: ConfigTypeError<"schema.response output is incompatible with the mock entity">;
                };
              }
        : unknown);

type ValidateResourceSchemaBlock<R> = R extends { schema: infer S }
  ? S extends object
    ? Exact<S, { input?: unknown; entity?: unknown; response?: unknown; error?: unknown }> &
        (S extends { entity: infer E }
          ? [E] extends [StandardSchemaV1 | undefined]
            ? unknown
            : { entity: ConfigTypeError<"Expected a Standard Schema V1-compatible validator"> }
          : unknown) &
        (S extends { body: unknown }
          ? {
              body: ConfigTypeError<"resource schemas do not accept body. Declare schema.body on the operation.">;
            }
          : unknown) &
        (S extends { query: unknown }
          ? {
              query: ConfigTypeError<"resource schemas do not accept query. Declare schema.query on the operation.">;
            }
          : unknown) &
        (S extends { response: infer Resp }
          ? [Resp] extends [undefined]
            ? unknown
            : Resp extends StandardSchemaV1
              ? unknown
              : { response: ConfigTypeError<"Expected a Standard Schema V1-compatible validator"> }
          : unknown) &
        (S extends { input: infer Input }
          ? [Input] extends [StandardSchemaV1 | undefined]
            ? unknown
            : { input: ConfigTypeError<"Expected a Standard Schema V1-compatible validator"> }
          : unknown) &
        (S extends { error: infer Err }
          ? [Err] extends [undefined | false]
            ? unknown
            : ErrorSchemaConfig<Err> extends true
              ? unknown
              : {
                  error: ConfigTypeError<"Expected a Standard Schema V1-compatible validator or a status map of validators">;
                }
          : unknown)
    : { schema: ConfigTypeError<"schema must be { entity?, input?, error? }"> }
  : unknown;

type ResponseKnown<Op> = Op extends (...args: never[]) => infer R
  ? unknown extends Awaited<R>
    ? false
    : true
  : Op extends { run: (...args: never[]) => infer R }
    ? unknown extends Awaited<R>
      ? false
      : true
    : Op extends { schema: { response: StandardSchemaV1 } | { item: StandardSchemaV1 } }
      ? true
      : Op extends { responseType: "text" | "blob" | "arrayBuffer" | "stream" | "auto" }
        ? true
        : Op extends { response: { parse: (...args: never[]) => infer R } }
          ? unknown extends Awaited<R>
            ? false
            : true
          : false;

type StrictOp<K, Op, Next> =
  SignatureName<K, Op, Next> extends AllBuiltinOpName
    ? unknown
    : Op extends false
      ? unknown
      : ResponseKnown<Op> extends true
        ? unknown
        : {
            "apixa config error": `strict mode requires a known response type for "${K & string}". Add schema.response, a responseType, a typed response.parse, or a typed function.`;
          };

type StrictMode<R, Root extends RootTypes> = R extends {
  settings: { validation: { strict: infer S extends boolean } };
}
  ? S
  : Root["strict"] extends boolean
    ? Root["strict"]
    : false;

type StrictOperations<R, Root extends RootTypes> =
  StrictMode<R, Root> extends true
    ? R extends { operations: infer Ops }
      ? Ops extends string | readonly unknown[]
        ? unknown
        : Ops extends { preset: unknown }
          ? { operations: { [K in keyof Omit<Ops, "preset">]: StrictOp<K, Ops[K], Root["next"]> } }
          : { operations: { [K in keyof Ops]: StrictOp<K, Ops[K], Root["next"]> } }
      : unknown
    : unknown;

/** Compile-time checks applied on top of the inferred config (`Config & ValidateConfig<…>`). */
export type ValidateConfig<Meta, Config, InheritedStrict extends boolean = false> = Exact<
  Config,
  ApiRootConfig
> &
  (Config extends { resources: infer Res }
    ? {
        resources: {
          // The declared entity is the explicit `defineApi<T>()` entry, else the one `createResource<T>`
          // carries, so mock rows and `schema.response` are checked against either.
          [K in keyof Res]: ValidateResource<
            Res[K],
            ResourceEntity<Meta, K, Res[K]>,
            RootTypesOf<Config, InheritedStrict>
          >;
        };
      }
    : unknown) &
  (Config extends { transforms: infer T } ? { transforms: ValidateTransformsConfig<T> } : unknown) &
  (Config extends { response: infer Resp }
    ? { response: ValidateResponseOptions<Resp> }
    : unknown) &
  (Config extends { query: infer Q } ? { query: Exact<Q, QueryOptions> } : unknown) &
  (Config extends { middleware: infer M } ? { middleware: ValidateMiddlewareHooks<M> } : unknown) &
  (Config extends { settings: infer S } ? { settings: ValidateSettings<S, "api"> } : unknown) &
  SameScopeConflict<Config> &
  (Config extends {
    queryArrayFormat: unknown;
    settings: { serialization: { queryArrayFormat: unknown } };
  }
    ? {
        queryArrayFormat: ConfigTypeError<"queryArrayFormat and settings.serialization.queryArrayFormat both set the same option at this scope">;
      }
    : unknown) &
  (Config extends { query: infer L; settings: { serialization: { query: infer M } } }
    ? [L] extends [undefined]
      ? unknown
      : [M] extends [undefined]
        ? unknown
        : {
            query: ConfigTypeError<"query and settings.serialization.query both set the same option at this scope">;
          }
    : unknown) &
  (Config extends {
    querySerializer: infer L;
    settings: { serialization: { querySerializer: infer M } };
  }
    ? [L] extends [undefined]
      ? unknown
      : [M] extends [undefined]
        ? unknown
        : {
            querySerializer: ConfigTypeError<"querySerializer and settings.serialization.querySerializer both set the same option at this scope">;
          }
    : unknown);

export type ValidateApisConfig<Defs, Configs, InheritedStrict extends boolean = false> = {
  [K in keyof Configs]: ValidateConfig<
    K extends keyof Defs ? Defs[K] : {},
    Configs[K],
    InheritedStrict
  >;
};

// ---------------------------------------------------------------------------------------------
// Custom declarative `mock` handlers: typed from the resource's mock records and the operation's
// path. The handler sits inside the context-sensitive config object, so TypeScript cannot infer
// anything *from* that object until the handler is checked. `defineApi` therefore captures the
// leaves it needs (mock source, resource path, operation paths) through separate type
// parameters that only read non-function members, and types the handler from those.
// ---------------------------------------------------------------------------------------------

// Real keys (not an index signature) so object literals keep their literal `kind` / `method` types.
/** `true`, `false` and function operations carry no path or mock handler. */
// `Function` has no call signature, so it never competes with `OperationFn` for contextual typing.
// eslint-disable-next-line @typescript-eslint/no-unsafe-function-type
type NonObjectOp = boolean | Function | OperationPreset | readonly AllBuiltinOpName[];
// `run` repeats the real `OperationFn` so a function operation keeps its contextual parameter types.
type OpShape<S = OperationSchema> = Omit<OperationDefinition<S>, "path" | "mock"> & {
  run?: OperationRunDefinition["run"];
};
type ResShape<Except extends keyof ResourceDefinition, S = OperationSchema> = Omit<
  ResourceDefinition<S>,
  Except
>;
type SelectionShape = OperationPreset | readonly AllBuiltinOpName[];

/** Inference sites only: they read `mock`, `path` and operation `path` leaves of the config. */
export type HandlerCapture<
  M extends Record<string, unknown>,
  RP extends Record<string, unknown>,
  OP extends Record<string, Record<string, unknown>>,
  S = OperationSchema,
> = {
  resources?: { [K in keyof M]: { mock?: M[K] } & ResShape<"mock", S> };
} & {
  resources?: { [K in keyof RP]: { path?: RP[K] } & ResShape<"path", S> };
} & {
  resources?: {
    [K in keyof OP]: {
      operations?:
        | SelectionShape
        | {
            [O in keyof OP[K]]: O extends "preset"
              ? SelectionShape
              : ({ path?: OP[K][O] } & OpShape<S>) | NonObjectOp;
          };
    } & ResShape<"operations", S>;
  };
};

/** Raw mock records of a resource (`Record<string, unknown>` when they cannot be inferred). */
type HandlerEntity<Mock> = [unknown] extends [Mock]
  ? Record<string, unknown>
  : MockEntityOf<Mock> extends infer E
    ? [unknown] extends [E]
      ? Record<string, unknown>
      : E extends object
        ? E
        : Record<string, unknown>
    : never;

type HandlerParams<Base, Rel> = Base extends string
  ? Rel extends string
    ? PathParamsOf<ConcatPaths<Base, Rel>>
    : PathParams
  : PathParams;

/** Types the `mock` handler of every custom declarative operation. Never infers (`NoInfer`). */
export type HandlerOverlay<
  M extends Record<string, unknown>,
  RP extends Record<string, unknown>,
  OP extends Record<string, Record<string, unknown>>,
  S = OperationSchema,
> = NoInfer<{
  resources?: {
    [K in keyof OP]: ResShape<"operations", S> & {
      operations?:
        | SelectionShape
        | {
            [O in keyof OP[K]]: O extends AllBuiltinOpName | "preset"
              ? unknown
              : | NonObjectOp
                | (OpShape<S> & {
                    mock?: OperationMockHandler<
                      K extends keyof M ? HandlerEntity<M[K]> : Record<string, unknown>,
                      HandlerParams<K extends keyof RP ? RP[K] : "", OP[K][O]>,
                      Record<string, unknown>,
                      unknown,
                      unknown
                    >;
                  });
          };
    };
  };
}>;

/** `defineApis` version of {@link HandlerCapture}: one more level (client name) on every map. */

/** Client-level options of one `defineApis` entry (everything except `resources`). */
type ClientShape = Omit<ApiRootConfig, "resources">;

export type ApisHandlerCapture<
  M extends Record<string, Record<string, unknown>>,
  RP extends Record<string, Record<string, unknown>>,
  OP extends Record<string, Record<string, Record<string, unknown>>>,
  S = OperationSchema,
> = {
  [C in keyof M]: ClientShape & {
    resources?: { [K in keyof M[C]]: { mock?: M[C][K] } & ResShape<"mock", S> };
  };
} & {
  [C in keyof RP]: ClientShape & {
    resources?: { [K in keyof RP[C]]: { path?: RP[C][K] } & ResShape<"path", S> };
  };
} & {
  [C in keyof OP]: ClientShape & {
    resources?: {
      [K in keyof OP[C]]: {
        operations?:
          | SelectionShape
          | {
              [O in keyof OP[C][K]]: O extends "preset"
                ? SelectionShape
                : ({ path?: OP[C][K][O] } & OpShape<S>) | NonObjectOp;
            };
      } & ResShape<"operations", S>;
    };
  };
};

/** `defineApis` version of {@link HandlerOverlay}. Never infers (`NoInfer`). */
export type ApisHandlerOverlay<
  M extends Record<string, Record<string, unknown>>,
  RP extends Record<string, Record<string, unknown>>,
  OP extends Record<string, Record<string, Record<string, unknown>>>,
  S = OperationSchema,
> = NoInfer<{
  [C in keyof OP]: ClientShape & {
    resources?: {
      [K in keyof OP[C]]: ResShape<"operations", S> & {
        operations?:
          | SelectionShape
          | {
              [O in keyof OP[C][K]]: O extends AllBuiltinOpName | "preset"
                ? unknown
                : | NonObjectOp
                  | (OpShape<S> & {
                      mock?: OperationMockHandler<
                        C extends keyof M
                          ? K extends keyof M[C]
                            ? HandlerEntity<M[C][K]>
                            : Record<string, unknown>
                          : Record<string, unknown>,
                        HandlerParams<
                          C extends keyof RP ? (K extends keyof RP[C] ? RP[C][K] : "") : "",
                          OP[C][K][O]
                        >,
                        Record<string, unknown>,
                        unknown,
                        unknown
                      >;
                    });
            };
      };
    };
  };
}>;
