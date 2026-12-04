export interface DecodedAudio {
  samples: Float32Array;
  sampleRate: number;
  name: string;
}

const MAX_AUDIO_DURATION_SECONDS = 10;

async function decodeBuffer(
  arrayBuffer: ArrayBuffer,
  name: string,
): Promise<DecodedAudio> {
  const audioCtx = new AudioContext();
  try {
    const audioBuffer = await audioCtx.decodeAudioData(arrayBuffer);
    const channelData = audioBuffer.getChannelData(0); // první kanál (mono)
    const maxSamples = Math.round(
      audioBuffer.sampleRate * MAX_AUDIO_DURATION_SECONDS,
    );

    return {
      samples: channelData.slice(0, maxSamples),
      sampleRate: audioBuffer.sampleRate,
      name,
    };
  } finally {
    await audioCtx.close();
  }
}

/** Načte vestavěný vzorový soubor (např. ze složky public/example.wav) */
export async function loadAudioFromUrl(
  url: string,
  name = "example.wav",
): Promise<DecodedAudio> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Nepodařilo se načíst audio soubor: ${url}`);
  }
  const arrayBuffer = await response.arrayBuffer();
  return decodeBuffer(arrayBuffer, name);
}

/** Načte vlastní WAV soubor nahraný uživatelem */
export async function loadAudioFile(file: File): Promise<DecodedAudio> {
  const arrayBuffer = await file.arrayBuffer();
  return decodeBuffer(arrayBuffer, file.name);
}
