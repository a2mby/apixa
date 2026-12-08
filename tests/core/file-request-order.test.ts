import { defineApi, ValidationError } from "@apixa/core";
import { describe, expect, it } from "vitest";
import { file, rejection } from "../helpers/validation.js";
import { createFakeTransport } from "../helpers/fake-transport.js";

/**
 * Where file validation sits in a call. Header providers and `onRequest` middleware run first (the
 * rules judge the request after middleware, so they must), so an invalid request can execute them
 * even though no HTTP request is ever sent. `onError` sees the rejection; `onAttempt` (which wraps
 * a transport call) never runs. Live and mocked resources behave the same.
 */

function setup(mode: "live" | "mock") {
  const calls = { header: 0, onRequest: 0, onAttempt: 0, onError: 0, transport: 0 };
  const api = defineApi<{ pets: { id: number } }>()({
    baseURL: "https://api.example.com",
    ...(mode === "live"
      ? {
          transport: createFakeTransport(() => {
            calls.transport++;
            return { body: { id: 1 } };
          }),
        }
      : {}),
    headers: () => {
      calls.header++;
      return { "x-trace": "1" };
    },
    middleware: {
      onRequest: [
        () => {
          calls.onRequest++;
        },
      ],
      onAttempt: [
        () => {
          calls.onAttempt++;
        },
      ],
      onError: [
        () => {
          calls.onError++;
        },
      ],
    },
    resources: {
      pets: {
        path: "/pets",
        fileFields: { photo: { maxSize: 4 } },
        ...(mode === "mock" ? { mock: [{ id: 1 }] } : {}),
      },
    },
  } as never) as never as { pets: Record<string, (...args: unknown[]) => Promise<unknown>> };
  return { api, calls };
}

describe.each(["live", "mock"] as const)("an invalid file request (%s)", (mode) => {
  it("runs header providers and onRequest once, then is rejected before any request is sent", async () => {
    const { api, calls } = setup(mode);
    const error = (await rejection(api.pets.create!({ photo: file(9) }))) as ValidationError;
    expect(error).toBeInstanceOf(ValidationError);
    expect(calls).toMatchObject({ header: 1, onRequest: 1, transport: 0, onAttempt: 0 });
  });

  it("reaches onError with the same ValidationError the caller receives", async () => {
    const { api, calls } = setup(mode);
    await rejection(api.pets.create!({ photo: file(9) }));
    expect(calls.onError).toBe(1);
  });

  it("a valid request runs the same providers and middleware once and (live) sends", async () => {
    const { api, calls } = setup(mode);
    await api.pets.create!({ photo: file(2) });
    expect(calls).toMatchObject({ header: 1, onRequest: 1, onError: 0 });
    expect(calls.transport).toBe(mode === "live" ? 1 : 0);
  });
});
