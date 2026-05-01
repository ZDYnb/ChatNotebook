'use client';

import { FormEvent, useMemo, useState } from 'react';

type EventType =
  | 'OPEN_LONG'
  | 'OPEN_SHORT'
  | 'MOVE_SL'
  | 'MOVE_TP'
  | 'PARTIAL_CLOSE'
  | 'FULL_CLOSE'
  | 'COMMENT_ONLY';

type ParsedSignal = {
  id: string;
  rawText: string;
  time: string | null;
  author: string | null;
  symbol: string | null;
  eventType: EventType;
  side: 'LONG' | 'SHORT' | null;
  entry: number | null;
  stopLoss: number | null;
  takeProfits: number[];
  leverage: number | null;
  marginPct: number | null;
  notes: string;
  confidence: number;
};

const numberPattern = '(\\d+(?:\\.\\d+)?)';

function readNumber(text: string, regex: RegExp): number | null {
  const match = text.match(regex);
  return match ? Number.parseFloat(match[1]) : null;
}

function readTakeProfits(text: string): number[] {
  const matches = Array.from(text.matchAll(new RegExp(`(?:TP|take\\s*profit)\\s*@?\\s*\\$?${numberPattern}`, 'gi')));
  return matches.map((match) => Number.parseFloat(match[1]));
}

function parseSignal(rawInput: string): ParsedSignal {
  const rawText = rawInput.trim();
  const lower = rawText.toLowerCase();

  const timeMatch = rawText.match(/\[(.*?)\]/);
  const time = timeMatch ? timeMatch[1] : null;

  const lines = rawText.split('\n').map((line) => line.trim()).filter(Boolean);
  const authorLine = lines.find((line) => /^[a-zA-Z][\w\s.-]{1,40}$/.test(line));

  const symbolMatch = rawText.match(/\$([A-Za-z]{2,15})/);
  const symbol = symbolMatch ? `${symbolMatch[1].toUpperCase()}USDT` : null;

  const side = lower.includes('short') ? 'SHORT' : lower.includes('long') ? 'LONG' : null;

  const entry = readNumber(rawText, new RegExp(`(?:long|short)(?:\\s+now)?\\s*@\\s*\\$?${numberPattern}`, 'i'));
  const stopLoss = readNumber(rawText, new RegExp(`(?:stop|sl)\\s*(?:to)?\\s*@?\\s*\\$?${numberPattern}`, 'i'));
  const leverage = readNumber(rawText, new RegExp(`leverage\\s*used\\s*${numberPattern}`, 'i'));
  const marginPct = readNumber(rawText, new RegExp(`margin\\s*used\\s*${numberPattern}%?`, 'i'));
  const takeProfits = readTakeProfits(rawText);

  let eventType: EventType = 'COMMENT_ONLY';
  if (/(close|take\s*profit\s*hit|tp\s*hit)/i.test(rawText)) {
    eventType = /(partial|take\s*\d+%)/i.test(rawText) ? 'PARTIAL_CLOSE' : 'FULL_CLOSE';
  } else if (/(sl\s*to|move\s*sl)/i.test(rawText)) {
    eventType = 'MOVE_SL';
  } else if (/(tp\s*to|move\s*tp)/i.test(rawText)) {
    eventType = 'MOVE_TP';
  } else if (side === 'LONG') {
    eventType = 'OPEN_LONG';
  } else if (side === 'SHORT') {
    eventType = 'OPEN_SHORT';
  }

  const confidenceBase = [symbol, eventType !== 'COMMENT_ONLY', side, stopLoss].filter(Boolean).length / 4;
  const confidence = Number(Math.min(0.99, 0.55 + confidenceBase * 0.4).toFixed(2));

  return {
    id: crypto.randomUUID(),
    rawText,
    time,
    author: authorLine ?? null,
    symbol,
    eventType,
    side,
    entry,
    stopLoss,
    takeProfits,
    leverage,
    marginPct,
    notes: eventType === 'COMMENT_ONLY' ? 'No executable signal found.' : 'Parsed by rule-based extractor.',
    confidence
  };
}

export default function HomePage() {
  const [input, setInput] = useState('');
  const [signals, setSignals] = useState<ParsedSignal[]>([]);

  const stats = useMemo(() => {
    const actionable = signals.filter((signal) => signal.eventType !== 'COMMENT_ONLY');
    const openSignals = actionable.filter((signal) => signal.eventType === 'OPEN_LONG' || signal.eventType === 'OPEN_SHORT');
    return {
      total: signals.length,
      actionable: actionable.length,
      openSignals: openSignals.length
    };
  }, [signals]);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!input.trim()) return;
    const parsed = parseSignal(input);
    setSignals((current) => [parsed, ...current]);
    setInput('');
  }

  return (
    <section className="stack">
      <div className="card">
        <h2>Discord Signal Validator (MVP)</h2>
        <p>Paste copied messages from Discord to extract LONG/SHORT entries, SL/TP updates, leverage, and margin.</p>
      </div>

      <form className="card stack" onSubmit={onSubmit}>
        <h3>Input message</h3>
        <textarea
          className="input"
          rows={8}
          value={input}
          onChange={(event) => setInput(event.target.value)}
          placeholder="[2026-05-01 08:27] Alex\n$USELESS\nLONG NOW @ $0.03950\nSTOP @ $0.038\nTP @ $0.045\nLeverage used 5 X\nMargin used 15%"
        />
        <button className="button" type="submit">Parse signal</button>
      </form>

      <div className="card">
        <h3>Session stats</h3>
        <p>Total parsed: <strong>{stats.total}</strong></p>
        <p>Actionable signals: <strong>{stats.actionable}</strong></p>
        <p>Open setups: <strong>{stats.openSignals}</strong></p>
      </div>

      <div className="stack">
        {signals.map((signal) => (
          <article className="card" key={signal.id}>
            <h4>{signal.symbol ?? 'UNKNOWN'} · {signal.eventType}</h4>
            <p>Author: {signal.author ?? 'Unknown'} | Time: {signal.time ?? 'N/A'} | Confidence: {signal.confidence}</p>
            <p>
              Side: {signal.side ?? 'N/A'} | Entry: {signal.entry ?? 'N/A'} | SL: {signal.stopLoss ?? 'N/A'} |
              TP: {signal.takeProfits.length ? signal.takeProfits.join(', ') : 'N/A'}
            </p>
            <p>Leverage: {signal.leverage ?? 'N/A'}x | Margin: {signal.marginPct ?? 'N/A'}%</p>
            <p>Notes: {signal.notes}</p>
            <details>
              <summary>Raw message</summary>
              <pre>{signal.rawText}</pre>
            </details>
          </article>
        ))}
      </div>
    </section>
  );
}
