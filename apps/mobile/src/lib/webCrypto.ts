import * as ExpoCrypto from "expo-crypto";

// React Native has no full WebCrypto. Supabase's PKCE code needs two pieces of it:
// crypto.getRandomValues for the code verifier (without it, it falls back to Math.random) and
// crypto.subtle.digest for the SHA-256 code challenge (without it, it sends the verifier itself
// as a "plain" challenge). Fill in only what is missing, from expo-crypto (included in Expo Go).
type CryptoShim = {
  getRandomValues?: Crypto["getRandomValues"];
  subtle?: Partial<SubtleCrypto>;
};

export function installWebCrypto(): void {
  const g = globalThis as { crypto?: CryptoShim };
  const crypto: CryptoShim = g.crypto ?? {};
  if (typeof crypto.getRandomValues !== "function") {
    crypto.getRandomValues = ExpoCrypto.getRandomValues as Crypto["getRandomValues"];
  }
  if (typeof crypto.subtle?.digest !== "function") {
    crypto.subtle = {
      ...crypto.subtle,
      digest: (algorithm: AlgorithmIdentifier, data: BufferSource) => {
        const name = typeof algorithm === "string" ? algorithm : algorithm.name;
        if (name.toUpperCase() !== "SHA-256") {
          return Promise.reject(new Error(`Unsupported digest algorithm: ${name}`));
        }
        return ExpoCrypto.digest(ExpoCrypto.CryptoDigestAlgorithm.SHA256, data);
      },
    };
  }
  if (!g.crypto) g.crypto = crypto;
}
