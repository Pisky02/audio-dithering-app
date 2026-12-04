import type { DecodedAudio } from "./audioLoader.ts";
import type { ProcessorRequest, ProcessorResponse } from "./processorMessages.ts";
import { runSignalProcessor, type DspParameters } from "./signalProcessor.ts";

interface WorkerScope {
  onmessage: ((event: MessageEvent<ProcessorRequest>) => void) | null;
  postMessage(message: ProcessorResponse, transfer?: Transferable[]): void;
}

const workerScope = self as unknown as WorkerScope;

let exampleAudio: DecodedAudio | null = null;
let uploadedAudio: DecodedAudio | null = null;
let exampleVersion = 0;
let uploadVersion = 0;
let generation = 0;
let cachedInputSpectrum: { key: string; spectrum: Float32Array } | null = null;

workerScope.onmessage = (event) => {
  const message = event.data;

  if (message.type === "set-audio") {
    generation++;
    cachedInputSpectrum = null;
    if (message.source === "example") {
      exampleAudio = message.audio;
      exampleVersion++;
    } else {
      uploadedAudio = message.audio;
      uploadVersion++;
    }
    return;
  }

  const jobGeneration = ++generation;
  void processRequest(message.id, message.params, jobGeneration);
};

async function processRequest(
  id: number,
  params: DspParameters,
  jobGeneration: number,
): Promise<void> {
  const inputKey = getInputKey(params);
  const cachedSpectrum = cachedInputSpectrum?.key === inputKey
    ? cachedInputSpectrum.spectrum
    : undefined;

  try {
    const result = await runSignalProcessor(
      params,
      exampleAudio,
      uploadedAudio,
      () => generation !== jobGeneration,
      cachedSpectrum,
    );
    if (!result || generation !== jobGeneration) return;

    if (!cachedSpectrum) {
      cachedInputSpectrum = { key: inputKey, spectrum: result.inputSpectrum };
    }

    const processed = {
      output: result.output,
      error: result.error,
      inputSpectrum: result.inputSpectrum.slice(),
      outputSpectrum: result.outputSpectrum,
      errorSpectrum: result.errorSpectrum,
      sampleRate: result.sampleRate,
    };

    workerScope.postMessage(
      { type: "result", id, result: processed },
      [
        processed.output.buffer,
        processed.error.buffer,
        processed.inputSpectrum.buffer,
        processed.outputSpectrum.buffer,
        processed.errorSpectrum.buffer,
      ],
    );
  } catch (error) {
    if (generation !== jobGeneration) return;
    workerScope.postMessage({
      type: "error",
      id,
      message: error instanceof Error ? error.message : String(error),
    });
  }
}

function getInputKey(params: DspParameters): string {
  switch (params.signalType) {
    case "example":
      return `example:${exampleVersion}`;
    case "upload":
      return `upload:${uploadVersion}`;
    default:
      return `${params.signalType}:${params.frequency}:${params.amplitude}:${params.sampleRate}`;
  }
}

workerScope.postMessage({ type: "ready" });
