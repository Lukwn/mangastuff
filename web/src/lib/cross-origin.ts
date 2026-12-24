/**
 * `crossOrigin` for an image whose pixels are also read (its print in one ink). All who load it must
 * ask the same way, or a cover from elsewhere (AniList) is downloaded twice. In an `<img>` it goes
 * before `src`: set after it, the image is requested again.
 */
export function crossOriginOf(url: string | null | undefined): 'anonymous' | undefined {
  return url && new URL(url, location.href).origin !== location.origin ? 'anonymous' : undefined;
}
