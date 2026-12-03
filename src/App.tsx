import { useEffect, useMemo, useRef, useState } from "react";
import { runSignalProcessor, type DspParameters } from "./audio/signalProcessor.ts";
import { loadAudioFile, loadAudioFromUrl, type DecodedAudio } from "./audio/audioLoader.ts";
import { playAudio, stopAudio } from "./audio/audioPlayer.ts";
import type { DitherType } from "./audio/core/ditherGenerator.ts";
import type { NoiseShapingType } from "./audio/core/noiseShaper.ts";
import { BlockDiagram } from "./components/BlockDiagram.tsx";
import { Graphs } from "./components/Graphs.tsx";

const DEFAULT_PARAMS: DspParameters = {
   signalType: "sine",
    frequency: 440,
    amplitude: 0.5,
    sampleRate: 44100,
    bitDepth: 4,
    ditherType: "none",
    noiseShapingType: "none",
};

function App() {
  // výchozí nastavení parametrů signálu/nahrání wav souboru
  const [params, setParams] = useState<DspParameters>(DEFAULT_PARAMS);
  const [exampleAudio, setExampleAudio] = useState<DecodedAudio | null>(null);
  const [uploadedAudio, setUploadedAudio] = useState<DecodedAudio | null>(null);

  // pamatuje si poslední nenulovou volbu, aby toggle uměl vrátit původní typ ditheru/ns
  const lastDither = useRef<Exclude<DitherType, "none">>("rpdf");
  const lastNs = useRef<Exclude<NoiseShapingType, "none">>("first-order");

  // globalni aktualizace parametru signálu, řešení toggle ditheru a noise shaping
  const updateParams = (updated: Partial<DspParameters>) => {
    if (updated.ditherType && updated.ditherType !== "none") lastDither.current = updated.ditherType;
    if (updated.noiseShapingType && updated.noiseShapingType !== "none") lastNs.current = updated.noiseShapingType;
    setParams((prev) => ({ ...prev, ...updated }));
  };

  // jednorázové načtení public/example.wav při otevření aplikace
  useEffect(() => {
    loadAudioFromUrl(`${import.meta.env.BASE_URL}example.wav`, "example.wav")
      .then(setExampleAudio)
      .catch((err) => console.error("Chyba při načítání example.wav:", err));
  }, []);

  // handler nahrání vlastního WAV souboru 
  const handleFileUpload = async (file: File) => {
    const decoded = await loadAudioFile(file);
    setUploadedAudio(decoded);
    updateParams({ signalType: "upload" }); 
  };
 
  // přepínání aktivní / neaktivní v blokovém schématu
  const toggleDither = () => 
   updateParams({ ditherType: params.ditherType === "none" ? lastDither.current : "none" });
  
  const toggleNoiseShaping = () =>
   updateParams({ noiseShapingType: params.noiseShapingType === "none" ? lastNs.current : "none" });
  
  // přepočet při každé změně parametrů nebo audio souboru
  const audioData = useMemo(() => {
    return runSignalProcessor(params, exampleAudio, uploadedAudio);
  }, [params, exampleAudio, uploadedAudio]);

  return (
    <main>
      <BlockDiagram
        params={params}
        uploadedFileName={uploadedAudio?.name ?? null}
        onChange={updateParams}
        onFileUpload={handleFileUpload}
        onToggleDither={toggleDither}
        onToggleNoiseShaping={toggleNoiseShaping}
        onPlay={(signal) => playAudio(audioData[signal], audioData.sampleRate)}
        onStop={stopAudio}
      />
      <Graphs
        input={audioData.input}
        output={audioData.output}
        error={audioData.error}
        sampleRate={audioData.sampleRate}
        inputSpectrum={audioData.inputSpectrum}
        outputSpectrum={audioData.outputSpectrum}
        errorSpectrum={audioData.errorSpectrum}
      />
    </main>
  );
}

export default App;
