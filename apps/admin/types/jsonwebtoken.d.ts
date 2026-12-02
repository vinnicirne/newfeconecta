declare module "jsonwebtoken" {
  export function sign(
    payload: Record<string, unknown>,
    secretOrPrivateKey: string,
    options: { algorithm: "RS256"; issuer: string; audience: string; expiresIn: string; keyid?: string },
  ): string;
}
