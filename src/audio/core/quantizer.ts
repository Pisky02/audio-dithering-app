export function quantize(sample: number, LSB: number): number {
  const quantizedSample = LSB * Math.floor(sample / LSB + 0.5); // kvantizace vzorku

  //vracime oriznuty vzorek, aby se vyhnuli presahum a zachovali normalizaci
  // po pricteni ditheru a noise shapingu muze mit byt honota vzorku mensi nez -1 nebo vetsi nez 1-LSB, proto je nutne omezit hodnoty vzorku na interval <-1, 1-LSB>
  return Math.min(Math.max(quantizedSample, -1), 1 - LSB);
}
