export function isCardImageFormat(format: string): boolean {
  return /^(?:gif|jpe?g|png|webp)$/i.test(format);
}
