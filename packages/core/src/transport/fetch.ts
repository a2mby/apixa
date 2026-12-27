import { AbortError, ApiError, NetworkError, TimeoutError } from "../errors/index.js";
import { fetchSafely, sendHop, type Hop } from "./redirects.js";
import type { Transport, TransportRequest, TransportResponse } from "../types/transport.js";
import { countedStream, trustworthyTotal } from "../transfer/counting.js";
import { detectTransferSupport } from "../transfer/support.js";
import { checkResponseHead, responseTooLarge } from "../validation/response.js";
import { readBody } from "./read-body.js";

const isStream = (body: unknown): body is ReadableStream<Uint8Array> =>
  typeof ReadableStream !== "undefined" && body instanceof ReadableStream;

const timedOut = (error: unknown) =>
  error instanceof DOMException &&
  (error.name === "TimeoutError" || error.message.includes("timed out"));

/** The error of a request that never got a response, as an Apixa error. */
function requestError(error: unknown): ApiError {
  if (error instanceof ApiError) return error;
  const native = error instanceof DOMException;
  const aborted = (native || error instanceof Error) && error.name === "AbortError";
  // Some runtimes wrap the timeout reason in an `AbortError` of their own.
  if (aborted ? !native && timedOut((error as Error).cause) : timedOut(error))
    return new TimeoutError("Request timed out", { cause: error });
  if (aborted) return new AbortError("Request was aborted", { cause: error });
  return new NetworkError(error instanceof Error ? error.message : "Network request failed", {
    cause: error,
  });
}

/** The same status and headers over another body stream. */
const withStream = ({ status, statusText, headers }: Response, stream: BodyInit) =>
  new Response(stream, { status, statusText, headers });

/**
 * Observe request-body bytes without changing what goes on the wire. A caller stream is counted
 * as is. A body of known size becomes a counted stream **only** when the runtime allows the
 * original `Content-Length` (and the `Content-Type` fetch would have derived) to be kept;
 * otherwise upload is reported unsupported and the body is sent untouched.
 */
async function prepareBody(input: TransportRequest): Promise<Hop> {
  const { body, onTransfer } = input;
  const untouched: Hop = { body, headers: input.headers, duplex: isStream(body) };
  if (body === null || body === undefined) return untouched;
  const report = onTransfer;
  if (!report) return untouched;
  const support = detectTransferSupport();
  const unsupported = (reason: string) => {
    report({ phase: "unsupported", direction: "upload", reason });
    return untouched;
  };
  const counted = (stream: ReadableStream<Uint8Array>, headers: Headers, size?: number) => {
    const sized = size === undefined ? {} : { total: size };
    report({ phase: "start", direction: "upload", loaded: 0, ...sized });
    return {
      body: countedStream(stream, {
        onChunk: (loaded) => report({ phase: "progress", direction: "upload", loaded, ...sized }),
        onDone: (loaded) => report({ phase: "complete", direction: "upload", loaded, ...sized }),
      }),
      headers,
      duplex: true,
    };
  };
  if (isStream(body))
    return support.streamingUpload
      ? counted(body, input.headers)
      : unsupported("this runtime does not support streaming request bodies");
  if (!support.uploadProgress)
    return unsupported(
      "this runtime cannot report upload progress without changing how the body is sent (it does not allow setting Content-Length on a streamed body)",
    );
  let blob: Blob;
  let contentType: string | null;
  if (body instanceof Blob) {
    blob = body;
    contentType = body.type || null;
  } else if (body instanceof ArrayBuffer || ArrayBuffer.isView(body)) {
    blob = new Blob([body as BlobPart]);
    contentType = null;
  } else {
    // string, URLSearchParams, FormData: let the runtime serialize it exactly as fetch would.
    const serialized = new Response(body);
    contentType = serialized.headers.get("content-type");
    blob = await serialized.blob();
  }
  const headers = new Headers(input.headers);
  if (contentType && !headers.has("content-type")) headers.set("content-type", contentType);
  headers.set("content-length", String(blob.size));
  return counted(blob.stream(), headers, blob.size);
}

/** The same request body again for a 307/308; a stream cannot be sent twice, so it fails closed. */
async function replayBody(input: TransportRequest): Promise<Hop> {
  if (isStream(input.body))
    throw new NetworkError("A streamed request body cannot be replayed for a redirect.");
  return prepareBody(input);
}

export function createFetchTransport(fetchImpl: typeof fetch = fetch): Transport {
  return {
    capabilities: { presigned: true, redirectOrigins: true, credentials: true },
    async request(input: TransportRequest): Promise<TransportResponse> {
      let response: Response;

      try {
        const prepared = await prepareBody(input);
        // Presigned destinations: never follow, never send ambient credentials.
        response = await (input.security
          ? sendHop(fetchImpl, input, prepared, input.security.redirect, input.security.credentials)
          : fetchSafely(fetchImpl, input, prepared, () => replayBody(input)));
      } catch (error) {
        throw requestError(error);
      }

      const responseType = input.responseType ?? "json";
      const report = input.onTransfer;
      const limits = input.limits;
      if (limits && response.ok) {
        // Early reject from the response head (trustworthy Content-Length, declared Content-Type).
        const head = checkResponseHead(response.headers, response.status, input.method, limits);
        if (head) {
          response.body?.cancel(head).catch(() => {});
          throw head;
        }
      }
      // A stream result is bounded by the pipeline; every other type is buffered here, so count it.
      const cap = response.ok && responseType !== "stream" ? limits?.maxResponseBytes : undefined;
      let source = response;
      const total = report
        ? trustworthyTotal(response.headers, response.status, input.method)
        : undefined;
      const sized = total !== undefined ? { total } : {};
      if (report) report({ phase: "start", direction: "download", loaded: 0, ...sized });
      if (
        response.ok &&
        response.body &&
        response.status !== 204 &&
        response.status !== 205 &&
        (report || cap !== undefined)
      ) {
        const counted = countedStream(response.body, {
          onChunk: report
            ? (loaded) => report({ phase: "progress", direction: "download", loaded, ...sized })
            : undefined,
          onDone: report
            ? (loaded) => report({ phase: "complete", direction: "download", loaded, ...sized })
            : undefined,
          limit:
            cap !== undefined
              ? { bytes: cap, error: (seen) => responseTooLarge(cap, seen) }
              : undefined,
        });
        // Same bytes, same headers: the existing body reader decodes them exactly as before.
        source = withStream(response, counted);
      } else if (report && response.ok) {
        report({ phase: "complete", direction: "download", loaded: 0 });
      }
      let body: unknown;
      const errorCap = !response.ok ? limits?.maxResponseBytes : undefined;
      if (errorCap !== undefined && response.body) {
        // A failed response keeps its status and `HttpError`; only its body is bounded. Over the
        // limit (declared or counted) the body is dropped (`data` is `null`), never buffered whole.
        const declared = trustworthyTotal(response.headers, response.status, input.method);
        if (declared !== undefined && declared > errorCap) {
          response.body.cancel().catch(() => {});
          body = null;
        } else {
          const overflow = new Error("error body over limit");
          const bounded = withStream(
            response,
            countedStream(response.body, { limit: { bytes: errorCap, error: () => overflow } }),
          );
          body = await readBody(bounded, responseType).catch((error: unknown) => {
            if (error === overflow) return null;
            throw error;
          });
        }
      } else {
        body = await readBody(source, responseType);
      }

      return {
        status: response.status,
        headers: response.headers,
        raw: response,
        body,
      };
    },
  };
}
