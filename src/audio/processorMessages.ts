import type { DecodedAudio } from "./audioLoader.ts";
import type { DspParameters, DspResult } from "./signalProcessor.ts";

export type ProcessedAudio = Omit<DspResult, "input">;

export type ProcessorRequest =
  | { type: "set-audio"; source: "example" | "upload"; audio: DecodedAudio | null }
  | { type: "process"; id: number; params: DspParameters };

export type ProcessorResponse =
  | { type: "ready" }
  | { type: "result"; id: number; result: ProcessedAudio }
  | { type: "error"; id: number; message: string };
