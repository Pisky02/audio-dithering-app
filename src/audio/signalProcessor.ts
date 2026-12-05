import type { DecodedAudio } from "./audioLoader.ts";
import {  generateWaveform } from "./blocks/waveformGenerator.ts";
import { dither, type DitherType } from "./blocks/ditherGenerator.ts";
import { quantize } from "./blocks/quantizer.ts";
import { noiseShaping, type NoiseShapingType } from "./blocks/noiseShaper.ts";

export type SignalType = "sine" | "square" | "triangle" | "example" | "upload";
export type CalculationType = "basic" | "shaped-dither";

export interface DspParameters {
  signalType: SignalType;
  frequency: number;     
  amplitude: number;     
  sampleRate: number;
  bitDepth: number;
  ditherType: DitherType;
  noiseShapingType: NoiseShapingType;
  calculationType: CalculationType;
}

export interface DspResult {
  input: Float32Array;
  output: Float32Array;
  error: Float32Array;
  inputSpectrum: Float32Array;
  outputSpectrum: Float32Array;
  errorSpectrum: Float32Array;
  sampleRate: number;
}

const YIELD_INTERVAL = 30000;

export async function runSignalProcessor(
  params: DspParameters,
  exampleAudio: DecodedAudio | null,
  uploadedAudio: DecodedAudio | null,
  shouldCancel: () => boolean = () => false,
  cachedInputSpectrum?: Float32Array,
): Promise<DspResult | null> {

  const LSB = Math.pow(2, 1 - params.bitDepth); // krok kvantizace Q = 2^(1 - w)

  // 1. vstupní signál x(n) 
  let input: Float32Array;
  let inputSampleRate = params.sampleRate;

  switch (params.signalType) {
    case "example":
      input = exampleAudio? exampleAudio.samples : new Float32Array(2048); 
      inputSampleRate = exampleAudio? exampleAudio.sampleRate : params.sampleRate;
      break;

    case "upload":
      input = uploadedAudio ? uploadedAudio.samples : new Float32Array(2048);
      inputSampleRate = uploadedAudio? uploadedAudio.sampleRate : params.sampleRate;
      break;

    default:
      input = generateWaveform(
        params.signalType,
        params.frequency,
        params.amplitude,
        params.sampleRate,
      );
      break;
  }

  // 2. Zpracování vzorek po vzorku
  const length = input.length;
  const output = new Float32Array(length);
  const error = new Float32Array(length);
  const errorHistory = [0, 0, 0]; // Historie chyb [e(n-1), e(n-2), e(n-3)] pro zpětnou vazbu noise shapingu


  for (let n = 0; n < length; n++) {
    const x = input[n];
    const feedback = noiseShaping(params.noiseShapingType, errorHistory);
    const u = x - feedback;
    const d = dither(params.ditherType, LSB);
    const y = quantize(u + d, LSB);
    
    const eLoop = params.calculationType === "shaped-dither" 
      ? y - u
      : y - (u + d);
    errorHistory[2] = errorHistory[1];
    errorHistory[1] = errorHistory[0];
    errorHistory[0] = eLoop;

    output[n] = y;
    error[n] = y - x;    // Celková chyba systému vůči původnímu signálu x(n)

    if ((n + 1) % YIELD_INTERVAL === 0) {
      await yieldToEventLoop();
      if (shouldCancel()) return null;
    }
  }

  if (shouldCancel()) return null;
  const inputSpectrum = cachedInputSpectrum ??
    await computeMagnitudeSpectrumDb(input, shouldCancel);
  if (!inputSpectrum || shouldCancel()) return null;
  const outputSpectrum = await computeMagnitudeSpectrumDb(output, shouldCancel);
  if (!outputSpectrum || shouldCancel()) return null;
  const errorSpectrum = await computeMagnitudeSpectrumDb(error, shouldCancel);
  if (!errorSpectrum || shouldCancel()) return null;

  // 3. Výpočet frekvenčního spektra (v dBFS)
  return {
    input,
    output,
    error,
    sampleRate: inputSampleRate,
    inputSpectrum,
    outputSpectrum,
    errorSpectrum,
  };
}
async function yieldToEventLoop(): Promise<void> {
  await new Promise<void>((resolve) => setTimeout(resolve, 0));
}

async function computeMagnitudeSpectrumDb(
  signal: Float32Array,
  shouldCancel: () => boolean,
): Promise<Float32Array | null> {
  let fftSize = 2;
  while (fftSize < signal.length) fftSize *= 2;

  const bins = fftSize / 2 + 1;
  const spectrumDb = new Float32Array(bins);
  if (signal.length === 0) {
    spectrumDb.fill(-140);
    return spectrumDb;
  }

  const real = new Float32Array(fftSize);
  const imag = new Float32Array(fftSize);
  let windowSum = 0;

  for (let n = 0; n < signal.length; n++) {
    const window = signal.length > 2
      ? 0.5 * (1 - Math.cos((2 * Math.PI * n) / (signal.length - 1)))
      : 1;
    real[n] = signal[n] * window;
    windowSum += window;
    if ((n + 1) % YIELD_INTERVAL === 0) {
      await yieldToEventLoop();
      if (shouldCancel()) return null;
    }
  }

  let processed = 0;
  for (let i = 1, j = 0; i < fftSize; i++) {
    let bit = fftSize >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [real[i], real[j]] = [real[j], real[i]];
      [imag[i], imag[j]] = [imag[j], imag[i]];
    }
    processed++;
    if (processed % YIELD_INTERVAL === 0) {
      await yieldToEventLoop();
      if (shouldCancel()) return null;
    }
  }

  for (let len = 2; len <= fftSize; len <<= 1) {
    const halfLen = len >> 1;
    const angle = (-2 * Math.PI) / len;
    const wStepRe = Math.cos(angle);
    const wStepIm = Math.sin(angle);

    for (let i = 0; i < fftSize; i += len) {
      let wRe = 1;
      let wIm = 0;
      for (let k = 0; k < halfLen; k++) {
        const evenIdx = i + k;
        const oddIdx = evenIdx + halfLen;
        const tRe = wRe * real[oddIdx] - wIm * imag[oddIdx];
        const tIm = wRe * imag[oddIdx] + wIm * real[oddIdx];

        real[oddIdx] = real[evenIdx] - tRe;
        imag[oddIdx] = imag[evenIdx] - tIm;
        real[evenIdx] += tRe;
        imag[evenIdx] += tIm;

        const nextWRe = wRe * wStepRe - wIm * wStepIm;
        wIm = wRe * wStepIm + wIm * wStepRe;
        wRe = nextWRe;

        processed++;
        if (processed % YIELD_INTERVAL === 0) {
          await yieldToEventLoop();
          if (shouldCancel()) return null;
        }
      }
    }
  }

  for (let k = 0; k < bins; k++) {
    const isEdgeBin = k === 0 || k === fftSize / 2;
    const scale = (isEdgeBin ? 1 : 2) / windowSum;
    const mag = Math.hypot(real[k], imag[k]) * scale;
    spectrumDb[k] = mag > 1e-7 ? 20 * Math.log10(mag) : -140;
    if ((k + 1) % YIELD_INTERVAL === 0) {
      await yieldToEventLoop();
      if (shouldCancel()) return null;
    }
  }

  return spectrumDb;
}
