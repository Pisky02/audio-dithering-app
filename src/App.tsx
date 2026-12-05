import { useEffect, useMemo, useRef, useState } from "react";
import type { DecodedAudio } from "./audio/audioLoader.ts";
import { loadAudioFile, loadAudioFromUrl } from "./audio/audioLoader.ts";
import { playAudio, stopAudio } from "./audio/audioPlayer.ts";
import { generateWaveform } from "./audio/blocks/waveformGenerator.ts";
import type { DitherType } from "./audio/blocks/ditherGenerator.ts";
import type { NoiseShapingType } from "./audio/blocks/noiseShaper.ts";
import type {
  ProcessedAudio,
  ProcessorRequest,
  ProcessorResponse,
} from "./audio/processorMessages.ts";
import type { DspParameters } from "./audio/signalProcessor.ts";
import { BlockDiagram } from "./components/BlockDiagram.tsx";
import { Graphs } from "./components/Graphs.tsx";

const EMPTY_INPUT = new Float32Array(2048);

const DEFAULT_PARAMS: DspParameters = {
  signalType: "sine",
  frequency: 440,
  amplitude: 0.75, //headroom aby nedochazelo ke clippingu pri ditheru a noise shapingu
  sampleRate: 44100,
  bitDepth: 4,
  ditherType: "none",
  noiseShapingType: "none",
  //calculationType: "basic",
  calculationType: "shaped-dither", //druha varianta schematu a vypoctu
};

interface CompletedProcessing {
  input: Float32Array;
  params: DspParameters;
  result: ProcessedAudio;
}

function App() {
  const [params, setParams] = useState<DspParameters>(DEFAULT_PARAMS);
  const [exampleAudio, setExampleAudio] = useState<DecodedAudio | null>(null);
  const [uploadedAudio, setUploadedAudio] = useState<DecodedAudio | null>(null);
  const [workerReady, setWorkerReady] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [processingError, setProcessingError] = useState<string | null>(null);
  const [completed, setCompleted] = useState<CompletedProcessing | null>(null);

  const workerRef = useRef<Worker | null>(null);
  const requestId = useRef(0);
  const pendingInputs = useRef(
    new Map<number, { input: Float32Array; params: DspParameters }>(),
  );
  const lastDither = useRef<Exclude<DitherType, "none">>("rpdf");
  const lastNs = useRef<Exclude<NoiseShapingType, "none">>("first-order");

  const input = useMemo(() => {
    if (params.signalType === "example")
      return exampleAudio?.samples ?? EMPTY_INPUT;
    if (params.signalType === "upload")
      return uploadedAudio?.samples ?? EMPTY_INPUT;
    return generateWaveform(
      params.signalType,
      params.frequency,
      params.amplitude,
      params.sampleRate,
    );
  }, [
    params.signalType,
    params.frequency,
    params.amplitude,
    params.sampleRate,
    exampleAudio,
    uploadedAudio,
  ]);

  const updateParams = (updated: Partial<DspParameters>) => {
    if (updated.ditherType && updated.ditherType !== "none")
      lastDither.current = updated.ditherType;
    if (updated.noiseShapingType && updated.noiseShapingType !== "none")
      lastNs.current = updated.noiseShapingType;
    setParams((previous) => ({ ...previous, ...updated }));
  };

  useEffect(() => {
    const worker = new Worker(
      new URL("./audio/audioProcessor.worker.ts", import.meta.url),
      {
        type: "module",
      },
    );
    workerRef.current = worker;

    worker.onmessage = (event: MessageEvent<ProcessorResponse>) => {
      const response = event.data;
      if (response.type === "ready") {
        setWorkerReady(true);
        return;
      }
      if (response.id !== requestId.current) return;

      setProcessing(false);
      if (response.type === "error") {
        setProcessingError(response.message);
        pendingInputs.current.clear();
        return;
      }

      const pending = pendingInputs.current.get(response.id);
      if (pending) {
        setCompleted({
          input: pending.input,
          params: pending.params,
          result: response.result,
        });
      }
      pendingInputs.current.clear();
    };

    worker.onerror = (event) => {
      setProcessing(false);
      setProcessingError(event.message || "Výpočet signálu selhal.");
    };

    return () => {
      worker.terminate();
      if (workerRef.current === worker) workerRef.current = null;
    };
  }, []);

  useEffect(() => {
    loadAudioFromUrl(`${import.meta.env.BASE_URL}example.wav`, "example.wav")
      .then(setExampleAudio)
      .catch((error: unknown) =>
        console.error("Chyba při načítání example.wav:", error),
      );
  }, []);

  useEffect(() => {
    if (!workerReady) return;
    const request: ProcessorRequest = {
      type: "set-audio",
      source: "example",
      audio: exampleAudio,
    };
    workerRef.current?.postMessage(request);
  }, [exampleAudio, workerReady]);

  useEffect(() => {
    if (!workerReady) return;
    const request: ProcessorRequest = {
      type: "set-audio",
      source: "upload",
      audio: uploadedAudio,
    };
    workerRef.current?.postMessage(request);
  }, [uploadedAudio, workerReady]);

  useEffect(() => {
    const worker = workerRef.current;
    if (!workerReady || !worker) return;

    const id = ++requestId.current;
    pendingInputs.current.clear();
    pendingInputs.current.set(id, { input, params });
    setProcessing(true);
    setProcessingError(null);
    const request: ProcessorRequest = { type: "process", id, params };
    worker.postMessage(request);
  }, [input, params, workerReady]);

  const handleFileUpload = async (file: File) => {
    const decoded = await loadAudioFile(file);
    setUploadedAudio(decoded);
    updateParams({ signalType: "upload" });
  };

  const toggleDither = () =>
    updateParams({
      ditherType: params.ditherType === "none" ? lastDither.current : "none",
    });

  const toggleNoiseShaping = () =>
    updateParams({
      noiseShapingType:
        params.noiseShapingType === "none" ? lastNs.current : "none",
    });

  const playSignal = (signal: "input" | "output" | "error") => {
    if (!completed) return;
    const samples =
      signal === "input" ? completed.input : completed.result[signal];
    playAudio(samples, completed.result.sampleRate);
  };

  return (
    <main>
      <BlockDiagram
        params={params}
        uploadedFileName={uploadedAudio?.name ?? null}
        onChange={updateParams}
        onFileUpload={handleFileUpload}
        onToggleDither={toggleDither}
        onToggleNoiseShaping={toggleNoiseShaping}
        onPlay={playSignal}
        onStop={stopAudio}
      />
      {processingError && (
        <p role="alert">Chyba zpracování signálu: {processingError}</p>
      )}
      {processing && <p role="status">Zpracovávám signál…</p>}
      {completed && (
        <Graphs
          input={completed.input}
          output={completed.result.output}
          error={completed.result.error}
          sampleRate={completed.result.sampleRate}
          signalType={completed.params.signalType}
          frequency={completed.params.frequency}
          inputSpectrum={completed.result.inputSpectrum}
          outputSpectrum={completed.result.outputSpectrum}
          errorSpectrum={completed.result.errorSpectrum}
        />
      )}
    </main>
  );
}

export default App;
