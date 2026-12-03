import { useEffect, useRef, useState } from "react";
import "./Graphs.css";

interface GraphsProps {
  input: Float32Array;
  output: Float32Array;
  error: Float32Array;
  sampleRate: number;
  inputSpectrum: Float32Array;
  outputSpectrum: Float32Array;
  errorSpectrum: Float32Array;
}

const TRACE_COLORS = {
input: "#2563eb",
  output: "#dc2626",
  error: "#16a34a",
  axisZero: "#d1d5db",
  grid: "#e5e7eb",
  gridText: "#6b7280",
};

export function Graphs({
  input,
  output,
  error,
  sampleRate,
  inputSpectrum,
  outputSpectrum,
  errorSpectrum,
}: GraphsProps) {
  const timeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const freqCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [visibleSamples, setVisibleSamples] = useState<number>(300);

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

    const count = Math.min(input.length, visibleSamples);
    if (count < 2) return;

    const drawTrace = (data: Float32Array, color: string, lineWidth = 1.5) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = lineWidth;
      ctx.beginPath();
      for (let i = 0; i < count; i++) {
        const x = (i / (count - 1)) * width;
        const y = midY - data[i] * (midY - 12);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    };

    drawTrace(input, TRACE_COLORS.input, 1.5);
    drawTrace(output, TRACE_COLORS.output, 1.5);
    drawTrace(error, TRACE_COLORS.error, 1.2);
  }, [input, output, error, visibleSamples]);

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
      for (let k = 0; k < bins; k++) {
        const x = (k / (bins - 1)) * width;
        const clampedDb = Math.max(minDb, Math.min(maxDb, spectrum[k]));
        const y = ((maxDb - clampedDb) / (maxDb - minDb)) * height;
        if (k === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    };

    drawSpectrum(inputSpectrum, TRACE_COLORS.input);
    drawSpectrum(outputSpectrum, TRACE_COLORS.output);
    drawSpectrum(errorSpectrum, TRACE_COLORS.error);
  }, [inputSpectrum, outputSpectrum, errorSpectrum]);

  return (
    <section className="graphs-section">
      <div>
        <div className="graphs-section__header">
          <h3 className="graphs-section__title">Časová oblast (vzorky)</h3>
          <label className="graphs-section__zoom">
            <span>Zobrazeno vzorků: {visibleSamples}</span>
            <input
              type="range"
              min={50}
              max={2000}
              step={50}
              value={visibleSamples}
              onChange={(e) => setVisibleSamples(Number(e.target.value))}
            />
          </label>
        </div>
        <p className="graphs-section__legend">
          <span className="graphs-section__legend-item--input">
            ■ Vstup x(n)
          </span>
          {" | "}
          <span className="graphs-section__legend-item--output">
            ■ Výstup y(n)
          </span>
          {" | "}
          <span className="graphs-section__legend-item--error">
            ■ Chyba e(n)
          </span>
        </p>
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
        <p className="graphs-section__legend">
          <span className="graphs-section__legend-item--input">
            ■ Spektrum vstupu
          </span>
          {" | "}
          <span className="graphs-section__legend-item--output">
            ■ Spektrum výstupu
          </span>
          {" | "}
          <span className="graphs-section__legend-item--error">
            ■ Spektrum chyby
          </span>
        </p>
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
