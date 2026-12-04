export type WaveformType = "sine" | "square" | "triangle";
//export type DurationType = "short" | "continuous";

const DURATION_SEC = 2; // délka signálu v sekundách

export function generateWaveform(
  waveformType: WaveformType,
  frequency: number,
  amplitude: number,
  sampleRate: number,
): Float32Array {
  const samples = new Float32Array(sampleRate * DURATION_SEC);
  const w = (2 * Math.PI * frequency) / sampleRate; //uklovy kmitocet

  for (let n = 0; n < samples.length; n++) {
  const sine = Math.sin(w * n);

  samples[n] =
    waveformType === "sine"
      ? amplitude * sine
      : waveformType === "square"
        ? amplitude * (sine >= 0 ? 1 : -1)
        : amplitude * (2 / Math.PI) * Math.asin(sine);
}
  return samples;
}
