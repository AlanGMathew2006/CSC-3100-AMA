import * as ExpoCrypto from "expo-crypto";
import { installWebCrypto } from "./webCrypto";

jest.mock("expo-crypto", () => ({
  CryptoDigestAlgorithm: { SHA256: "SHA-256" },
  getRandomValues: jest.fn((array: Uint32Array) => array.fill(7)),
  digest: jest.fn(async () => new Uint8Array([1, 2, 3]).buffer),
}));

const g = globalThis as { crypto?: unknown };
let original: unknown;
beforeEach(() => {
  original = g.crypto;
  jest.clearAllMocks();
});
afterEach(() => {
  Object.defineProperty(globalThis, "crypto", { value: original, configurable: true, writable: true });
});

function setCrypto(value: unknown) {
  Object.defineProperty(globalThis, "crypto", { value, configurable: true, writable: true });
}

describe("installWebCrypto", () => {
  it("adds secure random values and SHA-256 when crypto is missing", async () => {
    setCrypto(undefined);
    installWebCrypto();
    const crypto = g.crypto as Crypto;
    expect(crypto.getRandomValues(new Uint32Array(2))).toEqual(new Uint32Array([7, 7]));
    const hash = await crypto.subtle.digest("SHA-256", new Uint8Array([9]));
    expect(new Uint8Array(hash)).toEqual(new Uint8Array([1, 2, 3]));
    expect(ExpoCrypto.digest).toHaveBeenCalledWith("SHA-256", new Uint8Array([9]));
  });

  it("adds only subtle.digest when getRandomValues already exists", () => {
    const getRandomValues = jest.fn();
    setCrypto({ getRandomValues });
    installWebCrypto();
    const crypto = g.crypto as { getRandomValues: unknown; subtle: { digest: unknown } };
    expect(crypto.getRandomValues).toBe(getRandomValues);
    expect(typeof crypto.subtle.digest).toBe("function");
  });

  it("keeps an existing native digest", () => {
    const digest = jest.fn();
    setCrypto({ getRandomValues: jest.fn(), subtle: { digest } });
    installWebCrypto();
    expect((g.crypto as { subtle: { digest: unknown } }).subtle.digest).toBe(digest);
  });

  it("rejects other algorithms", async () => {
    setCrypto(undefined);
    installWebCrypto();
    await expect((g.crypto as Crypto).subtle.digest("SHA-1", new Uint8Array())).rejects.toThrow(
      "Unsupported digest algorithm: SHA-1",
    );
  });
});
