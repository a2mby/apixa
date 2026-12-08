import { HttpError, type TransferEvent } from "@apixa/core";
import { describe, expect, it } from "vitest";
import { bytes, collector, transferClient, type StubFetch } from "../helpers/transfer.js";

/**
 * What upload progress means (docs: "Upload progress: what it measures"). `loaded` counts bytes the
 * runtime pulled from the request body, so `complete` says the body was handed to the network
 * stack. It is not a server acknowledgment. These tests pin the contract that holds on every
 * runtime; how many `progress` events an in-memory body produces depends on the runtime (Node 24
 * delivers a Blob as one chunk) and is deliberately not asserted.
 */

const drain = async (init: RequestInit) => new Response(init.body as ReadableStream).arrayBuffer();
const size = 4096;

describe("an upload 'complete' is not a server acknowledgment", () => {
  it("is reported when the body was consumed, even if the server then rejects the request", async () => {
    const c = collector();
    const fetchImpl: StubFetch = async (_url, init) => {
      await drain(init);
      return new Response("too big", { status: 413 });
    };
    const error = await transferClient(fetchImpl)
      .docs.upload(new Blob([bytes(size)]), { onTransfer: c.observer })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HttpError);
    expect((error as HttpError).status).toBe(413);
    expect(c.of("upload").at(-1)).toMatchObject({ phase: "complete", loaded: size, total: size });
    expect(c.of("upload").some((e) => e.phase === "error")).toBe(false);
  });

  it("is reported before the response arrives (the server has not answered yet)", async () => {
    const order: string[] = [];
    const c = collector();
    const fetchImpl: StubFetch = async (_url, init) => {
      await drain(init);
      order.push("body consumed");
      await new Promise((resolve) => setTimeout(resolve, 20));
      order.push("response");
      return new Response("ok", { status: 200 });
    };
    await transferClient(fetchImpl).docs.upload(new Blob([bytes(size)]), {
      onTransfer: (event: TransferEvent) => {
        if (event.direction === "upload" && event.phase === "complete") order.push("complete");
        c.observer(event);
      },
    });
    // `complete` is emitted as the body's last read happens, so it can precede the stub noticing
    // that its drain finished; what matters is that it precedes the server's answer.
    expect(order.at(-1)).toBe("response");
    expect(order.indexOf("complete")).toBeGreaterThanOrEqual(0);
    expect(order.indexOf("complete")).toBeLessThan(order.indexOf("response"));
  });

  it("is reported even when the server never reads the body (a stub that ignores it)", async () => {
    // fetch pulls the body for the socket; reading it is not the server reading it.
    const c = collector();
    const fetchImpl: StubFetch = async (_url, init) => {
      await drain(init); // the runtime consumes the stream; nothing here models the server
      return new Response("ok");
    };
    await transferClient(fetchImpl).docs.upload(new Blob([bytes(size)]), {
      onTransfer: c.observer,
    });
    expect(c.phases()).toContain("upload:complete");
  });
});

describe("upload counters stay honest whatever the chunking", () => {
  it.each([
    ["a Blob", () => new Blob([bytes(size)]), size],
    ["a string", () => "x".repeat(size), size],
  ])(
    "%s: loaded never decreases or passes the total, and ends at it",
    async (_label, make, total) => {
      const c = collector();
      const fetchImpl: StubFetch = async (_url, init) => {
        await drain(init);
        return new Response("ok");
      };
      await transferClient(fetchImpl).docs.upload(make(), { onTransfer: c.observer });
      const loaded = c
        .of("upload")
        .filter((e) => e.phase === "progress")
        .map((e) => (e as { loaded: number }).loaded);
      expect(loaded.length).toBeGreaterThan(0);
      expect(loaded).toEqual([...loaded].sort((a, b) => a - b));
      expect(Math.max(...loaded)).toBeLessThanOrEqual(total);
      expect(c.of("upload").at(-1)).toMatchObject({ phase: "complete", loaded: total, total });
    },
  );

  it("a multipart body's total includes the boundary framing, not just the file bytes", async () => {
    const c = collector();
    const form = new FormData();
    form.append("file", new File([bytes(size)], "a.bin"));
    const fetchImpl: StubFetch = async (_url, init) => {
      await drain(init);
      return new Response("ok");
    };
    await transferClient(fetchImpl).docs.upload(form, { onTransfer: c.observer });
    const start = c.of("upload").find((e) => e.phase === "start") as { total?: number };
    expect(start.total).toBeGreaterThan(size);
    expect(c.of("upload").at(-1)).toMatchObject({ phase: "complete", loaded: start.total });
  });
});

describe("cancellation and progress", () => {
  it("an abort after the upload completed rejects with AbortError and adds no upload event", async () => {
    const controller = new AbortController();
    const c = collector();
    const fetchImpl: StubFetch = async (_url, init) => {
      await drain(init);
      await new Promise((_resolve, reject) =>
        init.signal!.addEventListener("abort", () => reject(init.signal!.reason), { once: true }),
      );
      return new Response("never");
    };
    const pending = transferClient(fetchImpl)
      .docs.upload(new Blob([bytes(size)]), { signal: controller.signal, onTransfer: c.observer })
      .catch((e: unknown) => e);
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(c.of("upload").at(-1)?.phase).toBe("complete");
    controller.abort();
    const error = (await pending) as Error;
    expect(error.name).toBe("AbortError");
    expect(c.of("upload").map((e) => e.phase)).toEqual(["start", "progress", "complete"]);
  });

  it("a signal aborted before the call sends nothing and reports nothing", async () => {
    const c = collector();
    let calls = 0;
    const fetchImpl: StubFetch = async () => {
      calls++;
      return new Response("ok");
    };
    const error = await transferClient(fetchImpl)
      .docs.upload(new Blob([bytes(size)]), { signal: AbortSignal.abort(), onTransfer: c.observer })
      .catch((e: unknown) => e);
    expect((error as Error).name).toBe("AbortError");
    expect(calls).toBe(0);
    expect(c.events).toEqual([]);
  });

  it("a stream aborted mid-upload ends with one abort event and no later progress", async () => {
    const controller = new AbortController();
    const c = collector();
    const fetchImpl: StubFetch = async (_url, init) => {
      const reader = (init.body as ReadableStream<Uint8Array>).getReader();
      await reader.read();
      await reader.read();
      controller.abort();
      await new Promise((_resolve, reject) => {
        if (init.signal!.aborted) reject(init.signal!.reason);
        init.signal!.addEventListener("abort", () => reject(init.signal!.reason), { once: true });
      });
      return new Response("never");
    };
    const body = new ReadableStream<Uint8Array>({ pull: (ctl) => ctl.enqueue(bytes(8)) });
    const error = await transferClient(fetchImpl)
      .docs.upload(body, { signal: controller.signal, onTransfer: c.observer })
      .catch((e: unknown) => e);
    expect((error as Error).name).toBe("AbortError");
    const upload = c.of("upload");
    const abortAt = upload.findIndex((e) => e.phase === "abort");
    expect(abortAt).toBe(upload.length - 1);
    expect(upload.filter((e) => e.phase === "abort")).toHaveLength(1);
    expect(upload.some((e) => e.phase === "complete")).toBe(false);
  });
});
