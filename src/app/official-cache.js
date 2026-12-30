'use strict';

function cacheFromStatus(status) {
  if (!status || !status.mixers || !status.files) return null;
  const serial = Object.keys(status.mixers)[0];
  const mixer = serial ? status.mixers[serial] : null;
  const profiles = Array.isArray(status.files.profiles) ? status.files.profiles.filter(Boolean) : [];
  if (!profiles.length) return null;
  return {
    serial: serial || 'OFFICIAL-CACHE',
    profiles: profiles.slice(),
    micProfiles: Array.isArray(status.files.mic_profiles) ? status.files.mic_profiles.slice() : [],
    profileName: mixer ? mixer.profile_name || '' : '',
    micProfileName: mixer ? mixer.mic_profile_name || '' : '',
    volumes: mixer && mixer.levels && mixer.levels.volumes ? { ...mixer.levels.volumes } : {},
    status: JSON.parse(JSON.stringify(status)),
  };
}

function statusFromCache(cache, baseStatus) {
  if (cache && cache.status && cache.status.mixers && cache.status.files) {
    const status = JSON.parse(JSON.stringify(cache.status));
    const serial = cache.serial && status.mixers[cache.serial]
      ? cache.serial
      : Object.keys(status.mixers)[0];
    status.files.profiles = Array.isArray(cache.profiles) ? cache.profiles.slice() : [];
    return { status, serial };
  }
  const status = JSON.parse(JSON.stringify(baseStatus));
  const serial = Object.keys(status.mixers)[0];
  const mixer = status.mixers[serial];
  const profiles = cache && Array.isArray(cache.profiles) ? cache.profiles.slice() : [];
  status.files.profiles = profiles;
  status.files.mic_profiles = cache && Array.isArray(cache.micProfiles) ? cache.micProfiles.slice() : [];
  status.files.presets = [];
  if (status.files.samples) status.files.samples = {};
  if (mixer) {
    mixer.profile_name = (cache && cache.profileName) || profiles[0] || '';
    mixer.mic_profile_name = (cache && cache.micProfileName) || '';
    if (cache && cache.volumes) {
      for (const [channel, value] of Object.entries(cache.volumes)) {
        if (mixer.levels.volumes[channel] != null && Number.isFinite(Number(value))) {
          mixer.levels.volumes[channel] = Math.max(0, Math.min(255, Math.round(Number(value))));
        }
      }
    }
  }
  return { status, serial };
}

module.exports = { cacheFromStatus, statusFromCache };
