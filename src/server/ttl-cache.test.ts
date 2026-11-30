import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TtlCache } from "./ttl-cache";

describe("TtlCache", () => {
  beforeEach(() => vi.useFakeTimers({ toFake: ["Date"] }));
  afterEach(() => vi.useRealTimers());

  it("starts the TTL when the load completes and expires at the exact deadline", async () => {
    const cache = new TtlCache<string, number>(2);
    const result = Promise.withResolvers<number>();
    const load = vi.fn(() => result.promise);
    vi.setSystemTime(0);
    const pending = cache.getOrLoad("key", load, 10);
    vi.setSystemTime(20);
    result.resolve(1);
    await expect(pending).resolves.toBe(1);

    const reload = vi.fn(async () => 2);
    vi.setSystemTime(29);
    await expect(cache.getOrLoad("key", reload, 10)).resolves.toBe(1);
    expect(reload).not.toHaveBeenCalled();

    vi.setSystemTime(30);
    await expect(cache.getOrLoad("key", reload, 10)).resolves.toBe(2);
    expect(reload).toHaveBeenCalledOnce();
  });

  it("stores null and chooses a TTL for each value", async () => {
    const cache = new TtlCache<string, string | null>(2);
    const ttl = (value: string | null) => value === null ? 10 : 20;
    const unresolved = vi.fn(async () => null);
    const resolved = vi.fn(async () => "area");
    vi.setSystemTime(0);
    await cache.getOrLoad("missing", unresolved, ttl);
    await cache.getOrLoad("found", resolved, ttl);

    vi.setSystemTime(9);
    await expect(cache.getOrLoad("missing", unresolved, ttl)).resolves.toBeNull();
    expect(unresolved).toHaveBeenCalledOnce();

    vi.setSystemTime(10);
    await expect(cache.getOrLoad("missing", unresolved, ttl)).resolves.toBeNull();
    await expect(cache.getOrLoad("found", resolved, ttl)).resolves.toBe("area");
    expect(unresolved).toHaveBeenCalledTimes(2);
    expect(resolved).toHaveBeenCalledOnce();

    vi.setSystemTime(20);
    await cache.getOrLoad("found", resolved, ttl);
    expect(resolved).toHaveBeenCalledTimes(2);
  });

  it("clears expired entries before evicting and evicts by insertion order", async () => {
    const cache = new TtlCache<string, number>(2);
    const load = vi.fn(async () => 99);
    vi.setSystemTime(0);
    cache.set("oldest", 1, 100);
    cache.set("expires", 2, 10);

    vi.setSystemTime(10);
    cache.set("third", 3, 100);
    await expect(cache.getOrLoad("oldest", load, 100)).resolves.toBe(1);
    cache.set("fourth", 4, 100);
    await expect(cache.getOrLoad("third", load, 100)).resolves.toBe(3);
    await expect(cache.getOrLoad("oldest", load, 100)).resolves.toBe(99);
    expect(load).toHaveBeenCalledOnce();
  });

  it("shares a pending load by key while other keys can complete independently", async () => {
    const cache = new TtlCache<string, number>(2);
    const result = Promise.withResolvers<number>();
    const load = vi.fn(() => result.promise);
    const pending = cache.getOrLoad("key", load, 100);
    const shared = cache.getOrLoad("key", load, 100);
    await expect(cache.getOrLoad("other", async () => 2, 100)).resolves.toBe(2);
    expect(load).toHaveBeenCalledOnce();
    result.resolve(1);
    await expect(Promise.all([pending, shared])).resolves.toEqual([1, 1]);
  });

  it("shares a rejection and allows a subsequent request to retry", async () => {
    const cache = new TtlCache<string, number>(2);
    const failure = new Error("failed load");
    const load = vi.fn().mockRejectedValueOnce(failure).mockResolvedValueOnce(2);
    const pending = cache.getOrLoad("key", load, 100);
    const shared = cache.getOrLoad("key", load, 100);

    await expect(Promise.allSettled([pending, shared])).resolves.toEqual([
      { status: "rejected", reason: failure },
      { status: "rejected", reason: failure },
    ]);
    expect(load).toHaveBeenCalledOnce();
    await expect(cache.getOrLoad("key", load, 100)).resolves.toBe(2);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("clears stored and pending entries without letting an old load affect its replacement", async () => {
    const cache = new TtlCache<string, number>(2);
    cache.set("stored", 1, 100);
    const result = Promise.withResolvers<number>();
    const onStore = vi.fn();
    const stale = cache.getOrLoad("pending", () => result.promise, 100, onStore);
    cache.clear();

    const fresh = Promise.withResolvers<number>();
    const pending = cache.getOrLoad("pending", () => fresh.promise, 100);
    result.resolve(2);
    await expect(stale).resolves.toBe(2);
    expect(onStore).not.toHaveBeenCalled();

    const load = vi.fn(async () => 3);
    const shared = cache.getOrLoad("pending", load, 100);
    expect(load).not.toHaveBeenCalled();
    fresh.resolve(4);
    await expect(Promise.all([pending, shared])).resolves.toEqual([4, 4]);
    await expect(cache.getOrLoad("stored", load, 100)).resolves.toBe(3);
    expect(load).toHaveBeenCalledOnce();
  });
});
