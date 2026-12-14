import { describe, expect, it } from 'vitest';
import { contrastRatio, parseHex } from '../../lib/contrast';
import { parseTokens } from '../../lib/tokens';
import tokensCss from '../../styles/tokens.css?raw';
import { LOW_LEVEL, readMeter } from './meter';
import meterCss from './meter.css?raw';

describe('readMeter', () => {
  it('reads a value out of a maximum', () => {
    expect(readMeter(12, 20)).toEqual({
      now: 12,
      max: 20,
      ratio: 0.6,
      level: 'full',
      text: '12 de 20',
      face: '12/20',
    });
  });

  it('calls zero "empty", the low mark and below "low", and the rest "full"', () => {
    expect(readMeter(0, 20).level).toBe('empty');
    expect(readMeter(1, 20).level).toBe('low');
    expect(readMeter(20 * LOW_LEVEL, 20).level).toBe('low');
    expect(readMeter(20 * LOW_LEVEL + 1, 20).level).toBe('full');
    expect(readMeter(20, 20).level).toBe('full');
  });

  it('limits a value outside the range to the range', () => {
    expect(readMeter(-5, 20)).toMatchObject({ now: 0, ratio: 0, level: 'empty', text: '0 de 20' });
    expect(readMeter(35, 20)).toMatchObject({ now: 20, ratio: 1, level: 'full', text: '20 de 20' });
  });

  it('reads a bad number as nothing to show, never as a broken gauge', () => {
    for (const reading of [readMeter(Number.NaN, 20), readMeter(5, 0), readMeter(5, -3)]) {
      expect(reading.ratio).toBe(0);
      expect(reading.level).toBe('empty');
      expect(Number.isFinite(reading.now)).toBe(true);
    }
    expect(readMeter(5, Number.NaN).max).toBe(0);
    expect(readMeter(5, Number.POSITIVE_INFINITY).max).toBe(0);
  });
});

describe('the plate behind the number of a Bar or an Orb', () => {
  // The number is --text-body over a dark plate over the fill. The fill alone gives 2.8:1 (life)
  // and 2.3:1 (resource), so the plate is what makes the number readable; the token it uses is read
  // from meter.css, the fills and the text from tokens.css.
  const tokens = parseTokens(tokensCss);

  function plateOver(fillToken: string): string {
    const plateToken = /--ui-meter-plate:\s*var\((--[\w-]+)\)/.exec(meterCss)?.[1];
    if (plateToken === undefined) throw new Error('--ui-meter-plate is missing from meter.css');
    const plate = /^rgb\(\s*(\d+)\s+(\d+)\s+(\d+)\s*\/\s*([\d.]+)\s*\)$/.exec(
      tokens.get(plateToken) ?? '',
    );
    if (plate === null) throw new Error(`${plateToken} is not an rgb(r g b / a) color`);
    const alpha = Number(plate[4]);
    const fill = parseHex(tokens.get(fillToken) ?? '');
    const mixed = [1, 2, 3].map((index, channel) =>
      Math.round(Number(plate[index]) * alpha + (fill[channel] ?? 0) * (1 - alpha)),
    );
    return `#${mixed.map((value) => value.toString(16).padStart(2, '0')).join('')}`;
  }

  it('keeps --text-body at 4.5:1 or more over the plate, on the life fill', () => {
    expect(
      contrastRatio(tokens.get('--text-body') ?? '', plateOver('--fill-life')),
    ).toBeGreaterThanOrEqual(4.5);
  });

  it('keeps --text-body at 4.5:1 or more over the plate, on the resource fill', () => {
    expect(
      contrastRatio(tokens.get('--text-body') ?? '', plateOver('--fill-resource')),
    ).toBeGreaterThanOrEqual(4.5);
  });

  it('is what the number of the Bar and of the Orb is drawn on', () => {
    expect(meterCss).toMatch(
      /\.ui-bar__value,\s*\.ui-orb__value\s*\{[^}]*background:\s*var\(--ui-meter-plate\)/,
    );
  });
});
