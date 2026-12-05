function clamp(value: number, LSB: number): number {
  return Math.min(Math.max(value, -1), 1-LSB);} //ořezání výstupu kvantizátoru na interval <-1, 1-LSB>

export function quantize(sample: number, LSB: number): number {
  return clamp(LSB * Math.floor(sample / LSB + 0.5), LSB);
}
