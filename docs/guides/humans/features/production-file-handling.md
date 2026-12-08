# Production file handling

A task-oriented guide for **using** Apixa's file features in a production application. It states
what Apixa guarantees, what your backend must do, and what to do when things go wrong. Reference
detail lives in [`packages/core/README.md`](../../../../packages/core/README.md) and
[`packages/react/README.md`](../../../../packages/react/README.md); this page links to them instead of
repeating them. Status: **implemented** (v1.1.0–v1.8.0 behavior; v1.8.0 hardening evidence is in
[`versions/v1.8.0/acceptance-criteria.md`](../../../../versions/v1.8.0/acceptance-criteria.md)).

> Common workflows work without configuration; unusual backend requirements stay configurable.

| You want to know how to…                                                           | Read                                                                                                                         |
| ---------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| upload a file, several files, nested values; name parts; use aliases, JSON         | [§1](#1-normal-upload-and-download)                                                                                          |
| validate files, set limits, understand errors and paths                            | [§2](#2-validation-and-safety-limits)                                                                                        |
| download files, watch progress, cancel, retry, time out                            | [§1](#1-normal-upload-and-download), [§3](#3-streaming-transfer-progress-cancellation-and-retries)                           |
| use mocking, chunked or resumable uploads, presigned URLs                          | [§4](#4-mock-file-storage), [§5](#5-advanced-chunked-resumable-transfers), [§6](#6-presigned-urls-and-s3-compatible-uploads) |
| know what needs backend support, which runtimes are covered, what memory to expect | [Who owns what](#who-owns-what), [§8](#8-runtime-support), [§9](#9-memory-and-performance-what-is-established)               |

## Who owns what

| Apixa owns (and guarantees)                                                              | Your backend / storage provider owns                                                      | You own (application policy)                                             |
| ---------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| Building requests, rule checks **before** sending, bounded reads, typed errors           | Authentication, authorization, real content validation, virus scanning, quotas            | Whether a file is deleted or replaced when a record changes              |
| Client-side **mock** file storage (in memory, per client) and its atomic managed commits | Remote file storage, durable sessions, expiry, assembly of parts, deletion                | Where and when a checkpoint is persisted; retry and UX policy            |
| Apixa's **own transfer sessions**: part scheduling, retries, reconciliation, abort       | Idempotency and part semantics the protocol claims, final integrity of the assembled file | Reacquiring the same `File` after a restart; presigned origin allow-list |
| Cancelling streams it created (timeout, abort) — streams handed to you are yours         | —                                                                                         | Cancelling or draining every stream you receive                          |

Apixa **never deletes a remote file** because a frontend record changed, and never promises
atomicity across a backend, a storage provider and your database. A record update and a file
upload are separate systems: if you need "replace the file, then update the record, then delete the
old file", sequence those steps yourself and make each step idempotent.

**What needs backend support.** Apixa sends requests; these only work if the backend does its part:

| Feature                        | The backend must                                                                                         |
| ------------------------------ | -------------------------------------------------------------------------------------------------------- |
| Multipart upload               | Parse `multipart/form-data` **with the part names Apixa sends** (see §1; conventions differ)             |
| Client-side file rules         | Nothing. They are feedback only; re-validate everything                                                  |
| Download progress `total`      | Send an uncompressed `Content-Length`; otherwise there is no total                                       |
| Resumable / chunked upload     | Implement the session protocol you configure, report received parts (`inspect`), honor `Idempotency-Key` |
| Presigned and S3-style uploads | Issue the URLs; the storage provider must allow the origin (CORS, exposing `ETag`)                       |
| CDN redirects in browsers      | Return the URL in a JSON body (a browser redirect cannot be inspected)                                   |
| Mocking                        | Nothing: the virtual store is client-side                                                                |

## 1. Normal upload and download

```ts
const api = defineApi<{ users: User }>()({
  baseURL: "https://api.example.com",
  resources: {
    users: {
      path: "/users",
      fileFields: ["avatar"],
      operations: {
        downloadAvatar: { method: "GET", path: "/:id/avatar", responseType: "blob" },
      },
    },
  },
});
await api.users.create({ name: "Ada", avatar: file }); // multipart/form-data, automatically
const blob = await api.users.downloadAvatar({ params: { id: "1" } });
```

No configuration is needed beyond `fileFields` for uploads and operation `responseType` for binary downloads. See
[File uploads](../../../../packages/core/README.md#file-uploads) and
[File downloads](../../../../packages/core/README.md#file-downloads-and-binary-responses).

### Several files, nested values and field names

Core sends `multipart/form-data` when a write holds a `File` or `Blob` anywhere in its body, and JSON
otherwise. `create`, `update`, `patch` and `createMany` use the same naming rules (the full table is in
[`docs/architecture.md`](../../../architecture.md#file-handling-v110-implemented)):

| You send                                     | Parts on the wire                                        |
| -------------------------------------------- | -------------------------------------------------------- |
| `avatar: file`                               | `avatar` (the file's own name, type and bytes)           |
| `documents: [a, b]` (only files)             | `documents` twice                                        |
| `documents: [a]`                             | `documents` once: identical to `documents: a`            |
| `documents: [a, null]` or `[a, "stored:1"]`  | `documents[]` for every item                             |
| `documents: [{ file: a, label: "L" }]`       | `documents[0][file]`, `documents[0][label]`              |
| `profile: { photo: a }`, `tags: ["x", "y"]`  | `profile[photo]`, `tags[]` twice                         |
| `note: null` / `note: undefined`             | an empty text part / nothing                             |
| `createMany([{ avatar: a }, { avatar: b }])` | `items[0][avatar]`, `items[1][avatar]`                   |
| a bare `Blob`                                | a file part named `blob`; wrap it in a `File` to name it |

**Backends disagree on part naming.** Some parsers collect repeated names, some need `documents[]`,
some expect indexes. Apixa documents exactly what it sends, does not claim that any one convention
is universally compatible, and does not change its output to suit one backend. Check what yours
parses, then adjust with the tools that exist:

- `multipart: { arrays: "indices" | "repeat" }` renames **non-file** arrays (and an array that mixes
  files with `null` or scalars). It never changes an all-file array or an array of objects.
- `fileFields: { documents: { name: "files[]" } }` renames the part verbatim (no key transform). That
  is right for an all-file list. The array suffix is still appended, so with a `null` or string in the
  array the alias `documents[]` becomes `documents[][]`; do not rely on an alias for mixed arrays.
- `multipart: { jsonFields: ["meta"] }` sends that field as one JSON text part; `nulls: "omit"`
  drops `null` values (an array that held one keeps its `[]`).
- A convention Apixa cannot produce: build the `FormData` yourself and pass it as the body. It is sent
  as is (the boundary is generated for you, never set `Content-Type`), and file rules still count its
  parts.

**Clearing a list has no multipart form.** An empty array sends no part. `update(id, { documents: [] })`
with no file in the body is the JSON `documents: []`; `patch(id, { avatar, documents: [] })` sends
only `avatar`. If the backend must learn that the list is now empty, give it a signal it understands
(a JSON field, an explicit flag, or a `FormData` you build).

## 2. Validation and safety limits

Rules are **opt-in** (`maxSize`, `accept`, `reject`, `max`, `fileLimits`, `maxResponseSize`) and run
before any request is sent. One checkpoint judges live and mocked requests, so the same request gets
the same file-rule result in both. A violation is a `ValidationError` whose `violations` are typed and
never contain file contents or names.

- **A string in a file field is a reference, not an upload.** The types take `File | Blob` (arrays for
  list fields); that is the only input Apixa uploads. A string is never converted into a file, and a
  URL is never downloaded and uploaded for you. Live, a string is an ordinary JSON value or one
  multipart text part (cast it, or omit the key to leave the file alone). A mocked resource also keeps
  the file behind a `mock-file://` reference its record already holds, alone or beside new files in an
  array; any other string is stored as given and creates no virtual file.
- **Header providers and `onRequest` middleware run first.** The rules judge the request middleware
  produced, so an invalid request can still run your header providers and `onRequest` hooks, and
  `onError` sees the rejection, even though no HTTP request is sent (`onAttempt` and the transport
  never run). Keep side effects out of those hooks, or make them safe to run for a rejected call. A
  mocked resource behaves the same way.
- **Violation paths are the keys as sent.** After a request key transform (`snake_case`), a declared
  `extraDocs` is reported as `$.extra_docs`, and in a `createMany` as `$[1].extra_docs`, the same
  convention as `SerializationError.path`. An alias (`fileFields[x].name`) renames the part, not the
  path. Do not compare paths with declared names; a future additive property may carry the declared
  name, but it is not part of today's contract.
- **Response limits read as responses.** A `maxResponseSize` / `responseAccept` failure says
  `Response validation failed: …`; file rules say `File validation failed (…)`. Same class, `code`
  and `violations`.
- **Files are `File` or `Blob`.** Bytes in a `Uint8Array`, `ArrayBuffer`, typed array or Node
  `Buffer` are rejected (live and mocked, `SerializationError` with the path and type): wrap them,
  `new Blob([bytes], { type })`. Core does not guess a type or name for you.
- **Per record, or per request.** Per-field `min` / `max` count the files of one record, so each
  record of a `createMany` is checked on its own and a violation names it (`$[1].docs`).
  `fileLimits` (`maxFiles`, `maxTotalSize`) count the whole request, `createMany` included, so a bulk
  upload is still bounded as one request.
- **This is not security.** `File.type` and `File.name` are chosen by the caller; extensions do not
  prove content. Your backend must validate again.
- **Responses are unbounded by default.** `maxResponseSize` is opt-in (a per-call `maxResponseSize` may only tighten an operation's limit, never widen it). Set it on every operation that
  reads a body into memory (`blob`, `arrayBuffer`, `text`, `json`), or use `responseType: "stream"`
  for large downloads.
- **Custom transports:** the built-in fetch transport counts bytes while reading. A custom
  `Transport` receives the limit in `request.limits`; Apixa re-checks the finished body, but a
  transport that buffers a huge body first has already used the memory. Bounding the read is the
  transport's job.
- **Non-2xx bodies** keep their `HttpError`; an oversized error body is dropped (`data` is `null`).
- **Redirects are inspected before they are followed (v1.8.0, secure by default).** A plain `fetch`
  forwards custom headers (`X-Api-Key`, …) to a cross-origin redirect target and strips only
  `Authorization`, so Apixa follows redirects itself, one hop at a time:
  - **Same origin:** followed with the request unchanged (method and body rewritten like `fetch`
    does; a streamed body cannot be replayed for a 307/308 and fails closed).
  - **Another origin:** refused with `SecurityError` **before** the destination is contacted. The
    message names origins only, never the `Location` path or query.
  - **CDN workflows:** list the destination in `redirectOrigins: ["https://cdn.example.com"]`
    (operation setting or `ctx.request` option; exact `http(s)` origins, no wildcards). A listed origin
    is followed **with no headers, cookies, credentials or body**, only for `GET`/`HEAD` (a `303`
    turns a `POST` into a bare `GET`; a `307`/`308` `POST` is refused). A listed origin cannot
    redirect on to an unlisted one. A signed CDN URL needs no credentials, so nothing is lost.
  - **Browsers cannot be inspected:** `fetch(..., { redirect: "manual" })` returns an _opaque_
    redirect with no destination, so Apixa fails closed for **any** redirect in a browser (including
    same-origin ones such as trailing-slash redirects and including listed origins). Call the final
    URL, or have your API return the URL in a JSON body and fetch it with a `presigned`
    descriptor (the supported browser CDN pattern).
  - Node, Vercel Edge Runtime and workerd expose the redirect's `Location`, so the full policy
    applies there. Custom transports own their redirect policy.
  - **Compatibility:** an API that redirected to another origin used to work and now fails with
    `SecurityError`; add `redirectOrigins` (server-side runtimes) or return the URL in the body.
    Presigned steps are unchanged: `redirect: "error"`, no credentials.

## 3. Streaming, transfer progress, cancellation and retries

`onTransfer` reports bytes the runtime moved, per attempt. It is optional; without it nothing is
wrapped. Reference: [Transfer progress, streaming and cancellation](../../../../packages/core/README.md#transfer-progress-streaming-and-cancellation).

### Upload progress: what it measures

`loaded` on an upload counts the bytes the runtime **pulled from your request body** for the network
stack. It does not count bytes a server received, stored or accepted.

|                     | Upload                                                                                                                                                  | Download                                                                                            |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `loaded`            | Bytes pulled from the request body                                                                                                                      | Bytes read from the response body                                                                   |
| `total`             | Body size for `Blob`, `File`, `FormData` (a multipart total includes the boundary framing, not just the file); absent for a stream                      | A finite `Content-Length` on an uncompressed, non-empty response; otherwise absent. Never estimated |
| `complete`          | The body was handed to the network stack, **before** the server answers                                                                                 | The body was fully read                                                                             |
| Granularity         | The runtime's. On Node 24 an in-memory `Blob` / `File` / `FormData` is one chunk, so one `progress` event at 100%. A `ReadableStream` reports per chunk | Per chunk the network delivers                                                                      |
| Server confirmation | None. Only an advanced transfer reports server-confirmed bytes (`transfer.onSession`, `confirmedBytes`)                                                 | Not applicable                                                                                      |
| Unsupported         | Chromium and workerd report `unsupported` for `Blob` / `File` / `FormData` (Apixa will not change the wire to count); streams need HTTP/2+ in browsers  | Supported on every runtime listed in §8                                                             |

- **100% is not receipt.** `complete` fires when the last byte has been read, which can precede the
  server's answer. On Node 24 over loopback, a server that never read the body, and one that answered
  `413`, both saw the upload reach 100%. Treat the HTTP response (or an advanced transfer's acknowledgments)
  as the outcome, never the progress bar.
- **In-memory files give coarse progress.** An in-memory `File` / `Blob` on Node 24 is a single chunk, so
  expect `start`, one `progress` at `loaded === total`, then `complete`. Do not build a smooth progress
  bar on that. Apixa does not window a `Blob` and offers no per-byte upload progress where the runtime
  gives none. Granular, server-confirmed progress for a large file means an advanced chunked transfer (§5).
- **Observation never changes the wire.** `Content-Length` and the multipart boundary are kept; a
  runtime that cannot guarantee that gets the body untouched and `unsupported`.

### Cancellation

- Every call takes a `signal` (and a `timeout`). Cancelled before any byte moves: `AbortError`, no
  events, nothing sent. During an upload or download: the event sequence ends with one `abort` (a
  timeout is an `error` event with `TimeoutError`), no `progress` follows, and the Promise rejects with
  `AbortError`. After the upload's `complete`, while waiting for the response: the call still rejects
  with `AbortError` and adds no upload event.
- Cancelling stops **your** side. It cannot undo bytes already sent or tell you whether the server
  stored the file; an upload cancelled after `complete` may still have succeeded remotely.
- A `responseType: "stream"` result is yours until you read it to the end or `cancel()` it; the call
  `timeout` and `signal` still end it after the Promise resolved.
- Advanced transfers: `control.cancel()` / the caller `signal` stop local work without deleting remote
  storage; `abort()` is a separate, awaited remote operation (§5).
- Presigned calls never retain a reason you pass to `abort()` (§6).

### Retries and timeouts

- Nothing is retried unless `retry` is configured. Once it is, the default methods are
  `GET`/`HEAD`/`OPTIONS`/`PUT`/`DELETE` (on `408`/`429`/`5xx`, network failures and per-attempt
  timeouts), so a file `POST` or `PATCH` also needs `retry.methods`. A retried multipart call reuses
  the form it built once (the file is read again), starts a new event sequence at `loaded: 0` with the
  next `attempt`, and its `error` event says `willRetry`. A `ReadableStream` request body is never
  retried.
- `timeout: ms` (or `total`) covers the whole call including retries and backoff; `perAttempt` bounds
  each transport attempt. Both end as `TimeoutError`, never `AbortError`.
- A retry after `complete` can deliver the file twice if the first attempt reached the server. Retry
  a file `POST` only if the endpoint is idempotent (use an `Idempotency-Key`, see
  [Idempotency keys](../../../../packages/core/README.md#idempotency-keys)).

### Streams and the query cache

- **Never put streams in the TanStack cache.** A cached stream is replaced on refetch **without being
  cancelled** (cancelling a stream someone may still hold would make it read as an empty, successful
  download). For downloads that must stream, call the client directly
  (`await api.files.download({ params: { id } })`) as the tracked example does, and let `useResource` cache only
  metadata. `dehydrate` omits `Blob`, `ArrayBuffer` and stream query data, so they never cross the
  Next.js server/client boundary.
- **Flat reads are cached.** A second `useResource` read inside `staleTime` returns the cached
  `Blob` and sends no request. Set `staleTime: 0` or use the client directly for one-shot downloads.
- **Memory with progress:** see §9. In short, do not assume an in-memory `Blob` or `FormData` upload is
  memory-bounded in Node; for files over a few tens of MiB use an advanced chunked transfer.

## 4. Mock file storage

Mocked resources keep uploaded bytes in a virtual, per-client store (`mockFiles(api)`), with disks,
paths and reference-aware cleanup. Guarantees and differences from a live backend:

| Behavior                      | Mock                                                                                          | Live backend                              |
| ----------------------------- | --------------------------------------------------------------------------------------------- | ----------------------------------------- |
| Managed write (record + file) | Atomic per client: a failure leaves records and files unchanged                               | Not provided; depends on the backend      |
| Replacing a file              | Old file is removed when no record owns it any more                                           | Backend decides (Apixa never deletes)     |
| Shared files                  | Kept while any record owns or pins them                                                       | Backend decides                           |
| `mockFiles(api).delete/clear` | Deliberate and unconditional: **records may keep a stale ref**                                | n/a                                       |
| Concurrent storage change     | A managed write fails (`MOCK_INVALID_INPUT`) rather than committing partial state             | n/a                                       |
| Advanced (chunked) transfers  | `MOCK_UNSUPPORTED` — never fabricated; supply handlers to simulate                            | Real protocol                             |
| Request body encoding         | Same rules as live: an unencodable body is a `SerializationError` before any write            | `SerializationError` before sending       |
| Nested files                  | `MOCK_INVALID_INPUT` — only `File` / `Blob` / arrays of them in declared fields               | Encoded as `a[0][file]`                   |
| Files in undeclared fields    | `MOCK_INVALID_INPUT` (also with no `fileFields`); nothing is written                          | Sent as parts; file rules do not see them |
| Stored references             | A `mock-file://` ref the record holds keeps its file; other strings stay as given             | A string is a plain value, never fetched  |
| Failures only the wire causes | Not reproduced (a `Date` with a throwing own `toJSON`); a `Proxy` fails the mock's clone step | Fails while serializing                   |
| Raw body as a record          | `MOCK_INVALID_INPUT` — a record cannot be built from bytes or a form                          | Sent as is                                |
| Retry after a committed write | Not undone: a TanStack `retry` writes again (new record, new file)                            | Backend decides; send `idempotency`       |
| `Idempotency-Key`             | Received, never used to deduplicate                                                           | Backend deduplicates if it supports it    |
| `resetMock()`                 | Records and files only; reset TanStack queries yourself, after it                             | n/a                                       |
| Paths and names               | Virtual; separators, `..` and control characters never become path segments                   | Backend-defined                           |
| Memory                        | Bytes are copied in and out (about 2–3× a file's size transiently)                            | n/a                                       |

Scaling: `put` costs time proportional to the number of stored files (a regression test keeps 3,000
puts inside a loose budget; no per-call figure is promised). Mock storage is for tests and demos, not
large fixture sets. Plain objects with a `toJSON` method are refused by both live and mocked
requests; the mock does not call `toJSON` on anything.

## 5. Advanced (chunked, resumable) transfers

Add `transfer` to a write operation to use a backend's session protocol. Resumability **requires
backend support**: the protocol must be able to report which parts it has (`inspect`). Apixa does
not invent endpoints.

Guarantees (tested with deterministic fault injection at every protocol step):

- A part is delivered **at least once**; completion is applied **exactly once**. After any
  interruption the **server's** state, not the client's memory, decides what is skipped.
- A lost completion reply is reconciled through `inspect`; it never completes twice.
- `abort()` never races a completion: while a completion is in flight, `abort()` waits for it and
  rejects with a `ConfigError` ("the upload already finished") instead of aborting a finished
  session (fixed in v1.8.0).
- With parallel parts, an acknowledgment that arrives during a `renew`/`inspect` is not lost (fixed
  in v1.8.0).
- A failed remote `abort` keeps the checkpoint on the error so you can retry it.
- The binary Apixa holds is `concurrency × chunkSize` plus one hash chunk, **not** a function of file
  size: parts are sliced lazily, a slice never exceeds `chunkSize`, at most one slice is hashed at a
  time and in-flight requests never exceed `concurrency` (all asserted by tests). Resident memory of
  the whole process is not asserted (§9).
- Progress: `onTransfer` stays per request. `transfer.onSession` gives phase and part snapshots with
  unique **server-confirmed** bytes (`confirmedBytes`), the only upload progress that means the
  backend has the data.
- Cost per acknowledgment is constant in part count (v1.8.0; it was quadratic).

You are responsible for:

- **Persisting checkpoints** (`saveCheckpoint`) and giving them back (`checkpoint`) with the **same
  file**; a changed file is rejected by its chunk manifest.
- **Treating a checkpoint as untrusted input.** Its `session.id` is passed to your protocol steps
  verbatim and is **not** pattern-checked (providers' ids differ, so there is no one safe pattern).
  Always `encodeURIComponent(session.id)` when building a URL, and let your backend validate and
  authorize every session id it receives. Apixa limits the id to 2,048 characters and validates the
  rest of the structure, but cannot know your URL shape.
- **Cleaning up abandoned sessions** (cancelled, crashed, never resumed). Apixa cannot reach a
  session it no longer holds a checkpoint for, so set an expiry on the backend side. If the very
  first checkpoint save fails, the error still carries the in-memory checkpoint.
- **Choosing concurrency.** Apixa never caps it (author-defined; invalid values — zero, negative,
  fractional, `NaN`, `Infinity` — are rejected before any request, and in-flight requests never
  exceed the value you set). A value like 10,000 would open that many requests: keep it small
  (typically 2–8) and respect your provider's limits.
- **Server-side idempotency.** Apixa sends a stable `Idempotency-Key` per part for replay-safe
  protocols; honoring it is the backend's job.

Recipe and protocol shape: [Advanced transfers](../../../../packages/core/README.md#advanced-transfers-v170).

## 6. Presigned URLs and S3-compatible uploads

Backend-issued, temporary destinations only; signing and secrets stay on your server.

- The destination origin must be allow-listed explicitly; requests to it carry **no** ambient
  credentials, ignore inherited headers/metadata, never follow redirects, and appear as
  `[presigned destination]` in errors and logs (the signed query string is never exposed: not in the
  message, `cause`, `request`, abort events or a failed stream, even if your own abort reason or the
  transport's error contains the URL). Keep signed URLs out of the reasons you pass to `abort()`.
- An S3-compatible multipart upload is a **multi-request session protocol** (initiate, presigned
  part URLs, ETags, complete), not HTTP `multipart/form-data`. The tracked
  [S3 recipe](../../../../tests/helpers/s3-transfer.ts) needs no AWS SDK. CORS must
  expose `ETag`; expired URLs are renewed through the protocol's `renew` step.

## 7. Resource ownership and cleanup (checklist)

- Cancel or drain every `ReadableStream` you receive.
- Create a `TransferControl` per transfer; call `cancel()` on unmount/route change.
- Keep the abort signal you pass; Apixa removes its listeners when the call settles.
- Delete remote files in **your** backend, in your own transaction, never as a side effect of a
  frontend update.
- Expire server-side sessions; do not rely on the client to clean up after a crash.

## 8. Runtime support

Exercised by `pnpm verify` (and by CI on Node 22 and 24) on packed consumers:

| Runtime                                   | How it is exercised                                                                                                                                                                                                                                                                                                       |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Node 22 and 24                            | The full test suite, real loopback sockets for uploads, redirects and progress, packed-consumer checks                                                                                                                                                                                                                    |
| Chromium                                  | Chromium driven through Playwright on the packed Next.js fixture (server rendering, hydration; a file scenario where rules reject locally, a streamed upload and a download are counted and a cancel ends the transfer; `Blob` / `FormData` upload progress reported `unsupported`; mock storage; HTTPS presigned checks) |
| Vercel Edge Runtime                       | Packed-consumer run                                                                                                                                                                                                                                                                                                       |
| Cloudflare `workerd`                      | Packed-consumer run                                                                                                                                                                                                                                                                                                       |
| React 18 / 19, TanStack Query v5, Next.js | Packed-consumer runs                                                                                                                                                                                                                                                                                                      |

**Not exercised: Firefox, WebKit / Safari, Deno, Bun, React Native, Electron, Cloudflare Workers in production, or Node
versions other than 22 and 24.** Apixa makes no claim for them. Platform differences that are known:
jsdom's `Blob` has no `arrayBuffer()` or `stream()`; Chromium and workerd report upload progress as
`unsupported` for `Blob` / `File` / `FormData`; browsers cannot inspect redirects (§2); hashing needs
Web Crypto; progress granularity for in-memory bodies is the runtime's.

## 9. Memory and performance: what is established

Apixa does not publish memory or speed figures for file paths, and no bound is claimed beyond what a
test asserts. What is **established** (by tests that run in `pnpm verify`):

| Claim                                                                                                                                          | Evidence                                                                              |
| ---------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| Apixa never reads or copies a `Blob` request body itself, and keeps its `Content-Length`                                                       | `file-memory-bounds.test.ts` (spies on `arrayBuffer()`, `text()`; checks the headers) |
| An advanced upload slices lazily: a slice is at most `chunkSize`, one slice is hashed at a time, in-flight requests never exceed `concurrency` | `advanced-transfer-chunks.test.ts`, `file-memory-bounds.test.ts`                      |
| Checkpoint cost per part does not grow with part count (ratio test, 4,000 vs 1,000 parts)                                                      | `file-memory-bounds.test.ts`                                                          |
| Mock storage stays usable at thousands of files (loose time budget)                                                                            | `file-memory-bounds.test.ts`                                                          |
| Streaming a request body is not read ahead of the socket                                                                                       | `upload-progress.test.ts` (loopback)                                                  |

What is **not** established: end-to-end resident memory of a process. The runtime decides how much of
an in-memory `Blob` or `FormData` it keeps (on Node 24 `Blob.stream()` delivers the whole blob as one
chunk), and Apixa's own `FormData` handling when `onTransfer` is set serializes the form to a `Blob` to
keep `Content-Length`. So:

- Do not assume a raw `Blob` or `FormData` upload is memory-bounded in Node, with or without progress.
  For large files use an advanced chunked transfer, which bounds what Apixa holds.
- Re-hashing on resume reads the whole file once, one chunk at a time, before any request (memory
  stays bounded; the cost is read speed).

**Historical figures.** Version 1.8.0 recorded memory and timing numbers from a script,
`scripts/measure-file-memory.mjs`. The script was removed in #124 (templates cleanup) and is not part of
the repository. A fresh-process re-run of its upload cases did not reproduce the recorded raw-`Blob` and
`FormData` rows (the recorded "≈ 2 MiB" for a raw `Blob` with progress, and "the same with or without
progress" for `FormData`), and its in-process high-water readings depend on the order of the cases.
Those numbers are kept only in the frozen
[v1.8.0 record](../../../../versions/v1.8.0/acceptance-criteria.md) as history. Do not quote them, and
measure your own runtime, file sizes and backend if memory matters to you.

## 10. Common mistakes and recovery

| Mistake                                                         | What happens                                                  | Do instead                                               |
| --------------------------------------------------------------- | ------------------------------------------------------------- | -------------------------------------------------------- |
| Relying on client rules as security                             | A crafted request skips them                                  | Validate on the backend                                  |
| No `maxResponseSize` on a buffered download                     | The whole body is held in memory                              | Set it, or stream                                        |
| Streaming through `useResource` and refetching                  | Old stream stays open until its owner ends it or it times out | Call the client directly for streams                     |
| A redirect to a CDN while relying on custom-header credentials  | `SecurityError`: nothing is forwarded cross-origin            | `redirectOrigins`, or return the URL and use `presigned` |
| Interpolating `session.id` into a URL unencoded                 | A tampered checkpoint can change the path                     | `encodeURIComponent`; validate ids on the backend        |
| Keeping uploaded `File`s in the mutation cache                  | TanStack holds mutation variables for `gcTime` (5 min)        | `mutations.gcTime: 0` on the `QueryClient`, or `reset()` |
| Resuming with a different file                                  | Rejected (manifest mismatch)                                  | Reacquire the same file                                  |
| Very large `FormData` or in-memory `Blob` in Node               | The runtime buffers it; no bound is promised (§9)             | An advanced chunked transfer                             |
| Reading 100% progress as "uploaded"                             | The body was handed to the network, not accepted (§3)         | Trust the response or `onSession.confirmedBytes`         |
| Clearing a list with `docs: []` in a multipart request          | Nothing is sent for it (JSON if no file is present)           | A backend-defined signal or a `FormData` you build       |
| `name: "docs[]"` alias on an array that holds `null` or strings | `docs[][]` on the wire                                        | Keep file arrays all-file, or build the `FormData`       |
| Expecting mocked chunked transfers to "work"                    | `MOCK_UNSUPPORTED`                                            | Provide mock handlers                                    |

**Failure recovery:** a failed advanced transfer carries `error.advancedTransfer = { reason, phase,
checkpoint? }`. `reason` is one of `checkpoint`, `durability`, `session-expired`, `integrity`,
`protocol`, `interrupted`. Resume from the checkpoint for `interrupted`/`durability`; start a new
session for `session-expired`; treat `integrity`/`protocol` as a backend or source problem.

## Not covered (deferred)

Range or resumable **downloads**, a global stream manager, provider SDK adapters, automatic remote
cleanup or TTL, browser persistence for checkpoints, cross-tab locking, and distributed
transactions. See [`versions/v1.8.0/scope.md`](../../../../versions/v1.8.0/scope.md).
