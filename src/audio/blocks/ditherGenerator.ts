export type DitherType = "none" | "rpdf" | "tpdf";

//pomocna funkce pro generovani nahodne hodnoty v intervalu <-0.5, 0.5>
function rpdf(): number {
  return Math.random() - 0.5; //Math.random vraci nahodnou hodnotu v intervalu <0, 1>
}

export function dither(type: DitherType, LSB: number): number {
  switch (type) {
    case "rpdf":
      return rpdf() * LSB;
    case "tpdf":
      return (rpdf() + rpdf()) * LSB; // souctem dvou nezavislych nahodnych hodnot z intervalu <-0.5, 0.5> dostaneme nahodnou hodnotu z intervalu <-1, 1> s trojuhelnikovym rozdelenim pravdepodobnosti
    default:
      return 0; // bez ditheringu
  }
}
