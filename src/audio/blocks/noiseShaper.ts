export type NoiseShapingType =
  | "none"
  | "first-order"
  | "second-order"
  | "psychoacoustic";

export function noiseShaping(
  type: NoiseShapingType,
  errorHistory: readonly number[],
): number {
  const e1 = errorHistory[0] ?? 0;
  const e2 = errorHistory[1] ?? 0;
  const e3 = errorHistory[2] ?? 0;

  switch (type) {
    case "first-order":
      // H(z) = z^-1  =>  NTF(z) = 1 - z^-1
      return e1; 

    case "second-order":
      // H(z) = 2z^-1 - z^-2  =>  NTF(z) = (1 - z^-1)^2
      return 2 * e1 - e2;

    case "psychoacoustic":
      // 3. řád dle Wannamakera (tvarování šumu podle citlivosti sluchu) FIR Filter
      return 1.623 * e1 - 0.982 * e2 + 0.109 * e3;

    default:
      return 0;
  }
}
