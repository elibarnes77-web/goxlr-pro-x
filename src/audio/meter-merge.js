'use strict';

function clampPeak(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return 0;
  return Math.max(0, Math.min(1, number));
}

function micPeakFromDb(level) {
  const db = Number(level);
  if (!Number.isFinite(db)) return 0;
  return clampPeak((db + 60) / 60);
}

/**
 * Utility 1.2.4 exposes a live mic level, not per-channel meters.
 * Other channels come from WASAPI endpoint peaks. Mic uses the louder of the two.
 */
function mergeMeterPeaks(wasapiPeaks, utilityMicDb) {
  const peaks = { ...(wasapiPeaks || {}) };
  if (utilityMicDb != null && Number.isFinite(Number(utilityMicDb))) {
    peaks.Mic = Math.max(clampPeak(peaks.Mic), micPeakFromDb(utilityMicDb));
  }
  return peaks;
}

/** Lift quiet live peaks so the Home meter cover moves, and leave silence at 0. */
function meterDisplayLevel(peak) {
  const value = clampPeak(peak);
  if (value <= 0.001) return 0;
  return Math.min(1, Math.pow(value, 0.55));
}

module.exports = { clampPeak, micPeakFromDb, mergeMeterPeaks, meterDisplayLevel };
