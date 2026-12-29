/** Returns the token of an "Authorization: Bearer ..." header, or undefined. */
export function bearerToken(header?: string): string | undefined {
  const [scheme, token] = header?.split(' ') ?? [];
  return scheme === 'Bearer' && token ? token : undefined;
}
