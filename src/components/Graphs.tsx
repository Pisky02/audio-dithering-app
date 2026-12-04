import { useEffect, useRef, useState } from "react";
import "./Graphs.css";
import type { SignalType } from "../audio/signalProcessor.ts";

interface GraphsProps {
  input: Float32Array;
  output: Float32Array;
  error: Float32Array;
  sampleRate: number;
  signalType: SignalType;
  frequency: number;
  inputSpectrum: Float32Array;
  outputSpectrum: Float32Array;
  errorSpectrum: Float32Array;
}

type TraceKey = "input" | "output" | "error";
type TraceVisibility = Record<TraceKey, boolean>;

interface TraceVisibilityState {
  signalType: SignalType;
  audioSource: Float32Array | null;
  time: TraceVisibility;
  spectrum: TraceVisibility;
}

interface TraceLegendProps {
  labels: Record<TraceKey, string>;
  visible: TraceVisibility;
  onToggle: (trace: TraceKey) => void;
}

const TRACE_COLORS = {
  input: "#2563eb",
  output: "#dc2626",
  error: "#16a34a",
  axisZero: "#d1d5db",
  grid: "#e5e7eb",
  gridText: "#6b7280",
};

const TRACE_ITEMS: { key: TraceKey; className: string }[] = [
  { key: "input", className: "graphs-section__legend-item--input" },
  { key: "output", className: "graphs-section__legend-item--output" },
  { key: "error", className: "graphs-section__legend-item--error" },
];

function getDefaultTimeTraces(signalType: SignalType): TraceVisibility {
  const isAudio = signalType === "example" || signalType === "upload";
  return { input: true, output: !isAudio, error: !isAudio };
}

function getDefaultSpectrumTraces(): TraceVisibility {
  return { input: true, output: true, error: true };
}

function TraceLegend({ labels, visible, onToggle }: TraceLegendProps) {
  return (
    <p className="graphs-section__legend">
      {TRACE_ITEMS.map(({ key, className }, index) => (
        <span key={key}>
          {index > 0 && " | "}
          <button
            type="button"
            className={`graphs-section__legend-toggle ${className}`}
            aria-pressed={visible[key]}
            onClick={() => onToggle(key)}
          >
            ■ {labels[key]}
          </button>
        </span>
      ))}
    </p>
  );
}

export function Graphs({
  input,
  output,
  error,
  sampleRate,
  signalType,
  frequency,
  inputSpectrum,
  outputSpectrum,
  errorSpectrum,
}: GraphsProps) {
  const timeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const freqCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const isAudio = signalType === "example" || signalType === "upload";
  const audioSource = isAudio ? input : null;
  const [traceVisibility, setTraceVisibility] = useState<TraceVisibilityState>(() => ({
    signalType,
    audioSource,
    time: getDefaultTimeTraces(signalType),
    spectrum: getDefaultSpectrumTraces(),
  }));
  const hasCurrentSource =
    traceVisibility.signalType === signalType &&
    traceVisibility.audioSource === audioSource;
  const visibleTimeTraces = hasCurrentSource
    ? traceVisibility.time
    : getDefaultTimeTraces(signalType);
  const visibleSpectrumTraces = hasCurrentSource
    ? traceVisibility.spectrum
    : getDefaultSpectrumTraces();
  const isGenerated = signalType !== "example" && signalType !== "upload";
  const samplesToDisplay = isGenerated
    ? Math.min(input.length, Math.ceil((3 * sampleRate) / frequency) + 1)
    : input.length;

  // Vykreslení časového průběhu
  useEffect(() => {
    const canvas = timeCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const width = canvas.width;
    const height = canvas.height;
    const midY = height / 2;

    ctx.clearRect(0, 0, width, height);

    // Osa Y = 0
    ctx.strokeStyle = TRACE_COLORS.axisZero;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, midY);
    ctx.lineTo(width, midY);
    ctx.stroke();

    const count = samplesToDisplay;
    if (count < 2) return;

    const drawTrace = (data: Float32Array, color: string, lineWidth = 1.5) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = lineWidth;
      ctx.beginPath();

      if (isGenerated || count <= width * 2) {
        for (let i = 0; i < count; i++) {
          const x = (i / (count - 1)) * width;
          const y = midY - data[i] * (midY - 12);
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
      } else {
        const buckets = Math.min(count, width);
        for (let pixel = 0; pixel < buckets; pixel++) {
          const start = Math.floor((pixel * count) / buckets);
          const end = Math.max(start + 1, Math.floor(((pixel + 1) * count) / buckets));
          let min = Infinity;
          let max = -Infinity;
          for (let i = start; i < end; i++) {
            min = Math.min(min, data[i]);
            max = Math.max(max, data[i]);
          }
          const x = (pixel / (buckets - 1)) * width;
          ctx.moveTo(x, midY - max * (midY - 12));
          ctx.lineTo(x, midY - min * (midY - 12));
        }
      }
      ctx.stroke();
    };

    if (visibleTimeTraces.input) drawTrace(input, TRACE_COLORS.input, 1.5);
    if (visibleTimeTraces.output) drawTrace(output, TRACE_COLORS.output, 1.5);
    if (visibleTimeTraces.error) drawTrace(error, TRACE_COLORS.error, 1.2);
  }, [input, output, error, samplesToDisplay, isGenerated, visibleTimeTraces]);

  // Vykreslení frekvenčního spektra (dBFS)
  useEffect(() => {
    const canvas = freqCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const width = canvas.width;
    const height = canvas.height;
    const minDb = -120;
    const maxDb = 0;

    ctx.clearRect(0, 0, width, height);

    // Vodorovná mřížka po 20 dB
    ctx.strokeStyle = TRACE_COLORS.grid;
    ctx.fillStyle = TRACE_COLORS.gridText;
    ctx.font = "11px sans-serif";
    for (let db = 0; db >= minDb; db -= 20) {
      const y = ((maxDb - db) / (maxDb - minDb)) * height;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
      ctx.fillText(`${db} dB`, 6, Math.max(12, y - 2));
    }

    const bins = inputSpectrum.length;
    if (bins < 2) return;

    const drawSpectrum = (spectrum: Float32Array, color: string) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      const points = Math.min(bins, width);
      for (let point = 0; point < points; point++) {
        const start = Math.floor((point * bins) / points);
        const end = Math.max(start + 1, Math.floor(((point + 1) * bins) / points));
        let peakDb = minDb;
        for (let k = start; k < end; k++) {
          peakDb = Math.max(peakDb, Math.min(maxDb, spectrum[k]));
        }
        const x = (point / (points - 1)) * width;
        const clampedDb = peakDb;
        const y = ((maxDb - clampedDb) / (maxDb - minDb)) * height;
        if (point === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    };

    if (visibleSpectrumTraces.input) drawSpectrum(inputSpectrum, TRACE_COLORS.input);
    if (visibleSpectrumTraces.output) drawSpectrum(outputSpectrum, TRACE_COLORS.output);
    if (visibleSpectrumTraces.error) drawSpectrum(errorSpectrum, TRACE_COLORS.error);
  }, [inputSpectrum, outputSpectrum, errorSpectrum, visibleSpectrumTraces]);

  const toggleTimeTrace = (trace: TraceKey) => {
    setTraceVisibility((current) => {
      const currentSource =
        current.signalType === signalType && current.audioSource === audioSource;
      const time = currentSource ? current.time : getDefaultTimeTraces(signalType);
      return {
        signalType,
        audioSource,
        time: { ...time, [trace]: !time[trace] },
        spectrum: currentSource ? current.spectrum : getDefaultSpectrumTraces(),
      };
    });
  };
  const toggleSpectrumTrace = (trace: TraceKey) => {
    setTraceVisibility((current) => {
      const currentSource =
        current.signalType === signalType && current.audioSource === audioSource;
      const spectrum = currentSource ? current.spectrum : getDefaultSpectrumTraces();
      return {
        signalType,
        audioSource,
        time: currentSource ? current.time : getDefaultTimeTraces(signalType),
        spectrum: { ...spectrum, [trace]: !spectrum[trace] },
      };
    });
  };

  return (
    <section className="graphs-section">
      <div>
        <div className="graphs-section__header">
          <h3 className="graphs-section__title">
            Časový průběh ({isGenerated ? "3 periody" : "celý signál"})
          </h3>
        </div>
        <TraceLegend
          labels={{ input: "Vstup x(n)", output: "Výstup y(n)", error: "Chyba e(n)" }}
          visible={visibleTimeTraces}
          onToggle={toggleTimeTrace}
        />
        <canvas
          ref={timeCanvasRef}
          width={800}
          height={240}
          className="graphs-section__canvas"
        />
      </div>

      <div>
        <h3 className="graphs-section__title">
          Frekvenční oblast (0 – {Math.round(sampleRate / 2)} Hz, FFT v dBFS)
        </h3>
        <TraceLegend
          labels={{
            input: "Spektrum vstupu",
            output: "Spektrum výstupu",
            error: "Spektrum chyby",
          }}
          visible={visibleSpectrumTraces}
          onToggle={toggleSpectrumTrace}
        />
        <canvas
          ref={freqCanvasRef}
          width={800}
          height={260}
          className="graphs-section__canvas"
        />
      </div>
    </section>
  );
}
