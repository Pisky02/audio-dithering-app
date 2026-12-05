import { useEffect, useMemo, useRef, useState } from "react";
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

const SPECTRUM_MIN_FREQUENCY = 20;
const SPECTRUM_MAX_FREQUENCY = 20_000;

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
  const defaultTimeTraces = useMemo(
    () => getDefaultTimeTraces(signalType),
    [signalType],
  );
  const [timeTraceOverride, setTimeTraceOverride] =
    useState<TraceVisibility | null>(null);
  const visibleTimeTraces = timeTraceOverride ?? defaultTimeTraces;
  const [visibleSpectrumTraces, setVisibleSpectrumTraces] =
    useState<TraceVisibility>(getDefaultSpectrumTraces);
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
          const end = Math.max(
            start + 1,
            Math.floor(((pixel + 1) * count) / buckets),
          );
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
    const bins = inputSpectrum.length;
    if (bins < 2) return;

    const fftSize = (bins - 1) * 2;
    const logFrequencyRange =
      Math.log(SPECTRUM_MAX_FREQUENCY) - Math.log(SPECTRUM_MIN_FREQUENCY);
    const plotLeft = 42;
    const plotRight = width - 32;
    const plotWidth = plotRight - plotLeft;
    const xForFrequency = (frequency: number) =>
      plotLeft +
      ((Math.log(frequency) - Math.log(SPECTRUM_MIN_FREQUENCY)) /
        logFrequencyRange) *
        plotWidth;

    ctx.clearRect(0, 0, width, height);

    // Vodorovná mřížka po 20 dB
    ctx.strokeStyle = TRACE_COLORS.grid;
    ctx.fillStyle = TRACE_COLORS.gridText;
    ctx.font = "11px sans-serif";
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    ctx.lineWidth = 1;
    for (let db = 0; db >= minDb; db -= 20) {
      const y = ((maxDb - db) / (maxDb - minDb)) * height;
      ctx.beginPath();
      ctx.moveTo(plotLeft, y);
      ctx.lineTo(plotRight, y);
      ctx.stroke();
      ctx.fillText(`${db} dB`, 6, Math.min(height - 4, Math.max(12, y - 2)));
    }

    const frequencyTicks: {
      frequency: number;
      major: boolean;
      labeled: boolean;
    }[] = [];
    for (let decade = 1; decade <= SPECTRUM_MAX_FREQUENCY; decade *= 10) {
      for (let multiplier = 1; multiplier <= 9; multiplier++) {
        const tick = decade * multiplier;
        if (tick >= SPECTRUM_MIN_FREQUENCY && tick <= SPECTRUM_MAX_FREQUENCY) {
          frequencyTicks.push({
            frequency: tick,
            major: multiplier === 1,
            labeled: multiplier === 1 || multiplier === 2 || multiplier === 5,
          });
        }
      }
    }

    ctx.textAlign = "center";
    ctx.textBaseline = "bottom";
    ctx.fillStyle = TRACE_COLORS.gridText;
    for (const { frequency, major, labeled } of frequencyTicks) {
      const x = xForFrequency(frequency);
      ctx.strokeStyle = major ? "#cbd5e1" : TRACE_COLORS.grid;
      ctx.lineWidth = major ? 1 : 0.6;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
      if (labeled) {
        ctx.fillText(
          frequency >= 1000 ? `${frequency / 1000} kHz` : `${frequency} Hz`,
          x,
          height - 2,
        );
      }
    }

    const drawSpectrum = (spectrum: Float32Array, color: string) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      for (let pixel = 0; pixel <= plotWidth; pixel++) {
        const startFrequency =
          SPECTRUM_MIN_FREQUENCY *
          Math.exp((pixel / plotWidth) * logFrequencyRange);
        const endFrequency =
          SPECTRUM_MIN_FREQUENCY *
          Math.exp(
            (Math.min(pixel + 1, plotWidth) / plotWidth) * logFrequencyRange,
          );
        const start = Math.max(
          1,
          Math.floor((startFrequency / sampleRate) * fftSize),
        );
        const end = Math.min(
          bins - 1,
          Math.max(start, Math.ceil((endFrequency / sampleRate) * fftSize)),
        );
        let peakDb = minDb;
        for (let k = start; k <= end; k++) {
          peakDb = Math.max(peakDb, Math.min(maxDb, spectrum[k]));
        }
        const clampedDb = peakDb;
        const y = ((maxDb - clampedDb) / (maxDb - minDb)) * height;
        const x = plotLeft + pixel;
        if (pixel === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    };

    if (visibleSpectrumTraces.input)
      drawSpectrum(inputSpectrum, TRACE_COLORS.input);
    if (visibleSpectrumTraces.output)
      drawSpectrum(outputSpectrum, TRACE_COLORS.output);
    if (visibleSpectrumTraces.error)
      drawSpectrum(errorSpectrum, TRACE_COLORS.error);
  }, [
    inputSpectrum,
    outputSpectrum,
    errorSpectrum,
    visibleSpectrumTraces,
    sampleRate,
  ]);

  const toggleTimeTrace = (trace: TraceKey) => {
    setTimeTraceOverride((current) => {
      const currentVisibility = current ?? defaultTimeTraces;
      return {
        ...currentVisibility,
        [trace]: !currentVisibility[trace],
      };
    });
  };
  const toggleSpectrumTrace = (trace: TraceKey) => {
    setVisibleSpectrumTraces((current) => ({
      ...current,
      [trace]: !current[trace],
    }));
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
          labels={{
            input: "Vstup x(n)",
            output: "Výstup y(n)",
            error: "Chyba x(n)-y(n)",
          }}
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
          Spektrální analýza (logaritmická osa, {SPECTRUM_MIN_FREQUENCY} –{" "}
          {SPECTRUM_MAX_FREQUENCY} Hz, dBFS)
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
