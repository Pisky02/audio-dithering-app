import type { DecodedAudio } from "./audioLoader.ts";
import {  generateWaveform } from "./core/waveformGenerator.ts";
import { dither, type DitherType } from "./core/ditherGenerator.ts";
import { quantize } from "./core/quantizer.ts";
import { noiseShaping, type NoiseShapingType } from "./core/noiseShaper.ts";

export type SignalType = "sine" | "square" | "triangle" | "example" | "upload";

export interface DspParameters {
  signalType: SignalType;
  frequency: number;     
  amplitude: number;     
  sampleRate: number;
  bitDepth: number;
  ditherType: DitherType;
  noiseShapingType: NoiseShapingType;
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

export function runSignalProcessor(
  params: DspParameters,
  exampleAudio: DecodedAudio | null,
  uploadedAudio: DecodedAudio | null,
): DspResult {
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

    // Chyba kvantizéru uvnitř zpětnovazební smyčky
    const eLoop = y - u;
    errorHistory[2] = errorHistory[1];
    errorHistory[1] = errorHistory[0];
    errorHistory[0] = eLoop;

    output[n] = y;
    error[n] = y - x;    // Celková chyba systému vůči původnímu signálu x(n)
  }

  // 3. Výpočet frekvenčního spektra (v dBFS)
  return {
    input,
    output,
    error,
    sampleRate: inputSampleRate,
    inputSpectrum: computeMagnitudeSpectrumDb(input),
    outputSpectrum: computeMagnitudeSpectrumDb(output),
    errorSpectrum: computeMagnitudeSpectrumDb(error),
  };
}

const FFT_SIZE = 2048; // Velikost FFT pro výpočet spektra

function computeMagnitudeSpectrumDb(
  signal: Float32Array,
): Float32Array {
  const real = new Float32Array(FFT_SIZE);
  const imag = new Float32Array(FFT_SIZE);
  const copyLen = Math.min(signal.length, FFT_SIZE);

  for (let n = 0; n < copyLen; n++) {
    const hann = 0.5 * (1 - Math.cos((2 * Math.PI * n) / (copyLen - 1)));
    real[n] = signal[n] * hann;
  }

  for (let i = 1, j = 0; i < FFT_SIZE; i++) {
    let bit = FFT_SIZE >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [real[i], real[j]] = [real[j], real[i]];
      [imag[i], imag[j]] = [imag[j], imag[i]];
    }
  }

  for (let len = 2; len <= FFT_SIZE; len <<= 1) {
    const halfLen = len >> 1;
    const angle = (-2 * Math.PI) / len;
    const wStepRe = Math.cos(angle);
    const wStepIm = Math.sin(angle);

    for (let i = 0; i < FFT_SIZE; i += len) {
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
      }
    }
  }

  const bins = FFT_SIZE >> 1;
  const spectrumDb = new Float32Array(bins);
  const normFactor = FFT_SIZE * 0.25;

  for (let k = 0; k < bins; k++) {
    const mag = Math.hypot(real[k], imag[k]) / normFactor;
    spectrumDb[k] = mag > 1e-7 ? 20 * Math.log10(mag) : -140;
  }

  return spectrumDb;
}
