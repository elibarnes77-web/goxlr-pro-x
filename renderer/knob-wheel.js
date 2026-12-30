(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.KnobWheel = api;
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const EFFECT_KNOBS = 24;
  const GENDER_ENCODER_MIN = -24;
  const GENDER_ENCODER_MAX = 24;

  function wheelDirection(deltaY) {
    const delta = Number(deltaY);
    if (!Number.isFinite(delta) || delta === 0) return 0;
    return delta < 0 ? 1 : -1;
  }

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  // Rust f32::round, which GoXLR Utility uses, rounds halves away from zero.
  // JavaScript Math.round sends negative halves toward +infinity, so -12.5
  // would become -12 instead of the Utility amount -13.
  function roundHalfAway(value) {
    return value < 0 ? -Math.round(-value) : Math.round(value);
  }

  // GoXLR Utility stores Reverb and Echo as a knob from 0 to 24.
  // The status percent is (knob * 100) / 24, and a written percent becomes
  // (percent * 24) / 100. Both divisions truncate, so +1 percent stays on the
  // same knob and the displayed value does not rise.
  function utilityEffectPercent(amount) {
    const percent = clamp(Math.round(Number(amount) || 0), 0, 100);
    const knob = Math.floor((percent * EFFECT_KNOBS) / 100);
    return Math.floor((knob * 100) / EFFECT_KNOBS);
  }

  function knobFromPercent(amount) {
    const percent = clamp(Math.round(Number(amount) || 0), 0, 100);
    for (let knob = 0; knob <= EFFECT_KNOBS; knob += 1) {
      if (Math.floor((knob * 100) / EFFECT_KNOBS) === percent) return knob;
    }
    return Math.floor((percent * EFFECT_KNOBS) / 100);
  }

  function percentThatSetsKnob(knob) {
    const target = clamp(knob, 0, EFFECT_KNOBS);
    for (let percent = 0; percent <= 100; percent += 1) {
      if (Math.floor((percent * EFFECT_KNOBS) / 100) === target) return percent;
    }
    return Math.floor((target * 100) / EFFECT_KNOBS);
  }

  function nextEffectAmount(current, direction) {
    if (!direction) return clamp(Math.round(Number(current) || 0), 0, 100);
    const knob = knobFromPercent(current);
    const nextKnob = clamp(knob + direction, 0, EFFECT_KNOBS);
    if (nextKnob === knob) return Math.floor((knob * 100) / EFFECT_KNOBS);
    return percentThatSetsKnob(nextKnob);
  }

  function genderStyleName(style) {
    const name = String(style || 'Narrow');
    if (/medium/i.test(name)) return 'Medium';
    if (/wide/i.test(name)) return 'Wide';
    return 'Narrow';
  }

  // Full-size Gender is an encoder from -24 to 24. The amount Utility reports
  // depends on style: Narrow -12..12, Medium -25..25, Wide -50..50.
  function genderRange(style) {
    const name = genderStyleName(style);
    if (name === 'Medium') return { min: -25, max: 25, home: 0, style: name };
    if (name === 'Wide') return { min: -50, max: 50, home: 0, style: name };
    return { min: -12, max: 12, home: 0, style: 'Narrow' };
  }

  function genderAmountFromEncoder(style, encoder) {
    const knob = clamp(Math.round(Number(encoder) || 0), GENDER_ENCODER_MIN, GENDER_ENCODER_MAX);
    const name = genderStyleName(style);
    const scale = name === 'Medium' ? 25 : name === 'Wide' ? 50 : 12;
    return roundHalfAway((scale * knob) / 24);
  }

  function genderEncoderFromAmount(style, amount) {
    const range = genderRange(style);
    const value = clamp(Math.round(Number(amount) || 0), range.min, range.max);
    if (range.style === 'Medium') {
      const base = value + 25;
      return Math.trunc((base * 48) / 50) - 24;
    }
    if (range.style === 'Wide') {
      const base = value + 50;
      return Math.trunc((base * 48) / 100) - 24;
    }
    const base = value + 12;
    return Math.trunc((base * 48) / 24) - 24;
  }

  function genderReadback(style, amount) {
    return genderAmountFromEncoder(style, genderEncoderFromAmount(style, amount));
  }

  function genderEncoderFromDisplayed(style, amount, rawEncoder) {
    const raw = Number(rawEncoder);
    const shown = Math.round(Number(amount) || 0);
    if (Number.isFinite(raw)) {
      const encoder = clamp(Math.round(raw), GENDER_ENCODER_MIN, GENDER_ENCODER_MAX);
      if (!Number.isFinite(Number(amount)) || genderAmountFromEncoder(style, encoder) === shown) return encoder;
    }
    let best = 0;
    let bestDist = Infinity;
    for (let encoder = GENDER_ENCODER_MIN; encoder <= GENDER_ENCODER_MAX; encoder += 1) {
      const dist = Math.abs(genderAmountFromEncoder(style, encoder) - shown);
      if (dist < bestDist) {
        best = encoder;
        bestDist = dist;
      }
    }
    return best;
  }

  function genderWriteForEncoder(style, encoder) {
    const target = clamp(Math.round(Number(encoder) || 0), GENDER_ENCODER_MIN, GENDER_ENCODER_MAX);
    const range = genderRange(style);
    const shown = genderAmountFromEncoder(style, target);
    if (genderEncoderFromAmount(style, shown) === target) return shown;
    for (let amount = range.min; amount <= range.max; amount += 1) {
      if (genderEncoderFromAmount(style, amount) === target) return amount;
    }
    return shown;
  }

  function genderWriteForDisplay(style, requested) {
    const range = genderRange(style);
    const target = clamp(Math.round(Number(requested) || 0), range.min, range.max);
    let bestEncoder = 0;
    let bestDist = Infinity;
    let bestShown = 0;
    for (let encoder = GENDER_ENCODER_MIN; encoder <= GENDER_ENCODER_MAX; encoder += 1) {
      const shown = genderAmountFromEncoder(style, encoder);
      const dist = Math.abs(shown - target);
      const farther = target > 0 ? shown > bestShown : target < 0 ? shown < bestShown : shown === 0;
      if (dist < bestDist || (dist === bestDist && farther)) {
        bestEncoder = encoder;
        bestDist = dist;
        bestShown = shown;
      }
    }
    return genderWriteForEncoder(style, bestEncoder);
  }

  function applyGenderAmount(gender, amount) {
    const next = gender && typeof gender === 'object' ? gender : { style: 'Narrow' };
    const style = genderStyleName(next.style);
    const encoder = genderEncoderFromAmount(style, amount);
    next.style = next.style || style;
    next.raw_encoder = encoder;
    next.amount = genderAmountFromEncoder(style, encoder);
    return next;
  }

  function nextGenderWrite(gender, direction) {
    const state = gender && typeof gender === 'object' ? gender : { style: 'Narrow', amount: gender };
    const style = genderStyleName(state.style);
    const encoder = genderEncoderFromDisplayed(style, state.amount, state.raw_encoder);
    const startShown = genderAmountFromEncoder(style, encoder);
    if (!direction) return genderWriteForEncoder(style, encoder);
    let next = encoder;
    while (true) {
      const candidate = next + direction;
      if (candidate < GENDER_ENCODER_MIN || candidate > GENDER_ENCODER_MAX) break;
      next = candidate;
      if (genderAmountFromEncoder(style, next) !== startShown) break;
    }
    return genderWriteForEncoder(style, next);
  }

  function nextKnobValue(key, current, direction, spec, gender) {
    const min = spec && Number.isFinite(spec.min) ? spec.min : 0;
    const max = spec && Number.isFinite(spec.max) ? spec.max : 100;
    const value = Number(current);
    const start = Number.isFinite(value) ? value : (spec && spec.home) || 0;
    if (key === 'gender' && gender) return nextGenderWrite(gender, direction);
    if (!direction) return clamp(Math.round(start), min, max);
    if (key === 'reverb' || key === 'echo') {
      return clamp(nextEffectAmount(start, direction), min, max);
    }
    return clamp(Math.round(start) + direction, min, max);
  }

  return {
    wheelDirection,
    utilityEffectPercent,
    nextEffectAmount,
    nextKnobValue,
    genderStyleName,
    genderRange,
    genderAmountFromEncoder,
    genderEncoderFromAmount,
    genderReadback,
    genderWriteForEncoder,
    genderWriteForDisplay,
    applyGenderAmount,
    nextGenderWrite,
  };
}));
