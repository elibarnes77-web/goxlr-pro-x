/*
 * GoXLR Pro X WASAPI helper.
 * Prints one JSON line about every 33 ms with peak meters and endpoint volumes
 * for the GoXLR Windows devices. Reads commands on stdin:
 *   set <Channel> <0..1>
 *   mute <Channel> <0|1>
 * Channels: System, Game, Chat, Music, Sample, Broadcast, Mic
 * This program only talks to Windows audio endpoints. It does not open the
 * official GoXLR app's files and it does not send firmware commands.
 */
#define COBJMACROS
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <mmdeviceapi.h>
#include <endpointvolume.h>
#include <audiopolicy.h>
#include <audiosessiontypes.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <math.h>

static const GUID CLSID_MMDeviceEnumerator_ = {0xBCDE0395,0xE52F,0x467C,{0x8E,0x3D,0xC4,0x57,0x92,0x91,0x69,0x2E}};
static const GUID IID_IMMDeviceEnumerator_ = {0xA95664D2,0x9614,0x4F35,{0xA7,0x46,0xDE,0x8D,0xB6,0x36,0x17,0xE6}};
static const GUID IID_IAudioMeterInformation_ = {0xC02216F6,0x8C67,0x4B5B,{0x9D,0x00,0xD0,0x08,0xE7,0x3E,0x00,0x64}};
static const GUID IID_IAudioEndpointVolume_ = {0x5CDF2C82,0x841E,0x4546,{0x97,0x22,0x0C,0xF7,0x40,0x78,0x22,0x9A}};
static const GUID IID_IAudioEndpointVolumeCallback_ = {0x657804fa,0xd6ad,0x4496,{0x8a,0x60,0x35,0x27,0x52,0xaf,0x4f,0x89}};
static const GUID IID_IAudioSessionManager2_ = {0x77AA99A0,0x1BD6,0x484F,{0x8B,0xC7,0x2C,0x65,0x4C,0x9A,0x9B,0x6F}};
static const PROPERTYKEY PKEY_Device_FriendlyName_ = {{0xa45c254e,0xdf1c,0x4efd,{0x80,0x20,0x67,0xd1,0x46,0xa8,0x50,0xe0}}, 14};
static const PROPERTYKEY PKEY_Device_DeviceDesc_ = {{0xa45c254e,0xdf1c,0x4efd,{0x80,0x20,0x67,0xd1,0x46,0xa8,0x50,0xe0}}, 2};
static const PROPERTYKEY PKEY_DeviceInterface_FriendlyName_ = {{0x026e516e,0xb814,0x414b,{0x83,0xcd,0x85,0x6d,0x6f,0xef,0x48,0x22}}, 2};

/* MinGW declares IAudioMeterInformation but does not ship its methods. */
#ifndef __PROX_METER_DEFINED__
#define __PROX_METER_DEFINED__
typedef struct IAudioMeterInformationVtbl {
  HRESULT (STDMETHODCALLTYPE *QueryInterface)(IAudioMeterInformation *This, REFIID riid, void **ppv);
  ULONG (STDMETHODCALLTYPE *AddRef)(IAudioMeterInformation *This);
  ULONG (STDMETHODCALLTYPE *Release)(IAudioMeterInformation *This);
  HRESULT (STDMETHODCALLTYPE *GetPeakValue)(IAudioMeterInformation *This, float *peak);
  HRESULT (STDMETHODCALLTYPE *GetMeteringChannelCount)(IAudioMeterInformation *This, UINT *count);
  HRESULT (STDMETHODCALLTYPE *GetChannelsPeakValues)(IAudioMeterInformation *This, UINT32 count, float *peaks);
  HRESULT (STDMETHODCALLTYPE *QueryHardwareSupport)(IAudioMeterInformation *This, DWORD *mask);
} IAudioMeterInformationVtbl;
struct IAudioMeterInformation { const IAudioMeterInformationVtbl *lpVtbl; };
#define IAudioMeterInformation_GetPeakValue(This, peak) (This)->lpVtbl->GetPeakValue(This, peak)
#define IAudioMeterInformation_Release(This) (This)->lpVtbl->Release(This)
#endif

typedef struct {
  const char *channel;
  char name[512];
  int rank;
  IAudioMeterInformation *meter;
  IAudioEndpointVolume *volume;
  IAudioSessionManager2 *sessions;
  float peak;
  float endpointPeak;
  float sessionPeak;
  float level;
  int mute;
} Endpoint;

static Endpoint endpoints[16];
static int endpointCount = 0;
static CRITICAL_SECTION lock;
static volatile LONG volumeDirty = 1;

typedef struct {
  IAudioEndpointVolumeCallbackVtbl *lpVtbl;
  LONG refs;
} VolumeNotify;

static ULONG STDMETHODCALLTYPE NotifyAddRef(IAudioEndpointVolumeCallback *This);
static HRESULT STDMETHODCALLTYPE NotifyQI(IAudioEndpointVolumeCallback *This, REFIID riid, void **ppv) {
  if (!ppv) return E_POINTER;
  if (IsEqualIID(riid, &IID_IUnknown) || IsEqualIID(riid, &IID_IAudioEndpointVolumeCallback_)) {
    *ppv = This;
    NotifyAddRef(This);
    return S_OK;
  }
  *ppv = NULL;
  return E_NOINTERFACE;
}
static ULONG STDMETHODCALLTYPE NotifyAddRef(IAudioEndpointVolumeCallback *This) {
  return (ULONG)InterlockedIncrement(&((VolumeNotify *)This)->refs);
}
static ULONG STDMETHODCALLTYPE NotifyRelease(IAudioEndpointVolumeCallback *This) {
  return (ULONG)InterlockedDecrement(&((VolumeNotify *)This)->refs);
}
static HRESULT STDMETHODCALLTYPE NotifyChanged(IAudioEndpointVolumeCallback *This, PAUDIO_VOLUME_NOTIFICATION_DATA data) {
  (void)This;
  (void)data;
  InterlockedExchange(&volumeDirty, 1);
  return S_OK;
}
static IAudioEndpointVolumeCallbackVtbl notifyVtbl = { NotifyQI, NotifyAddRef, NotifyRelease, NotifyChanged };
static VolumeNotify notify = { &notifyVtbl, 1 };

static int containsI(const char *hay, const char *needle) {
  size_t n = strlen(needle);
  for (const char *p = hay; *p; p++) {
    size_t i = 0;
    while (i < n) {
      char a = p[i], b = needle[i];
      if (a >= 'A' && a <= 'Z') a = (char)(a - 'A' + 'a');
      if (b >= 'A' && b <= 'Z') b = (char)(b - 'A' + 'a');
      if (a != b) break;
      i++;
    }
    if (i == n) return 1;
  }
  return 0;
}

static int isGoXLRName(const char *name) {
  return containsI(name, "goxlr") || containsI(name, "tc-helicon") || containsI(name, "tc helicon");
}

static int micRank(const char *name) {
  if (containsI(name, "chat mic")) return 3;
  if (containsI(name, "broadcast")) return 2;
  if (containsI(name, "microphone") || containsI(name, "mic")) return 1;
  return 0;
}

static const char *channelForName(const char *name, int capture) {
  if (!isGoXLRName(name)) return NULL;
  if (capture) return micRank(name) ? "Mic" : NULL;
  if (containsI(name, "broadcast")) return "Broadcast";
  if (containsI(name, "system")) return "System";
  if (containsI(name, "game")) return "Game";
  if (containsI(name, "chat")) return "Chat";
  if (containsI(name, "music")) return "Music";
  if (containsI(name, "sample")) return "Sample";
  return NULL;
}

static void readProp(IPropertyStore *props, const PROPERTYKEY *key, char *out, size_t outSize) {
  PROPVARIANT value;
  PropVariantInit(&value);
  if (SUCCEEDED(IPropertyStore_GetValue(props, key, &value)) && value.vt == VT_LPWSTR && value.pwszVal) {
    WideCharToMultiByte(CP_UTF8, 0, value.pwszVal, -1, out, (int)outSize - 1, NULL, NULL);
  }
  PropVariantClear(&value);
}

static float readSessionPeak(IAudioSessionManager2 *sessions) {
  IAudioSessionEnumerator *enumerator = NULL;
  int count = 0;
  int i;
  float best = 0;
  if (!sessions) return 0;
  if (FAILED(IAudioSessionManager2_GetSessionEnumerator(sessions, &enumerator)) || !enumerator) return 0;
  if (FAILED(IAudioSessionEnumerator_GetCount(enumerator, &count))) {
    IAudioSessionEnumerator_Release(enumerator);
    return 0;
  }
  for (i = 0; i < count; i++) {
    IAudioSessionControl *control = NULL;
    IAudioMeterInformation *meter = NULL;
    AudioSessionState state = AudioSessionStateInactive;
    float peak = 0;
    if (FAILED(IAudioSessionEnumerator_GetSession(enumerator, i, &control)) || !control) continue;
    IAudioSessionControl_GetState(control, &state);
    if (state == AudioSessionStateActive
        && SUCCEEDED(IAudioSessionControl_QueryInterface(control, &IID_IAudioMeterInformation_, (void **)&meter))
        && meter) {
      IAudioMeterInformation_GetPeakValue(meter, &peak);
      if (peak > best) best = peak;
      IAudioMeterInformation_Release(meter);
    }
    IAudioSessionControl_Release(control);
  }
  IAudioSessionEnumerator_Release(enumerator);
  return best;
}

static void releaseEndpointAudio(Endpoint *endpoint) {
  if (endpoint->meter) IAudioMeterInformation_Release(endpoint->meter);
  if (endpoint->volume) IAudioEndpointVolume_Release(endpoint->volume);
  if (endpoint->sessions) IAudioSessionManager2_Release(endpoint->sessions);
  endpoint->meter = NULL;
  endpoint->volume = NULL;
  endpoint->sessions = NULL;
}

static void addDevice(IMMDevice *device, int capture) {
  IPropertyStore *props = NULL;
  if (FAILED(IMMDevice_OpenPropertyStore(device, STGM_READ, &props)) || !props) return;
  char friendly[512] = {0};
  char desc[512] = {0};
  char iface[512] = {0};
  readProp(props, &PKEY_Device_FriendlyName_, friendly, sizeof(friendly));
  readProp(props, &PKEY_Device_DeviceDesc_, desc, sizeof(desc));
  readProp(props, &PKEY_DeviceInterface_FriendlyName_, iface, sizeof(iface));
  IPropertyStore_Release(props);

  char combined[1600];
  snprintf(combined, sizeof(combined), "%s | %s | %s", friendly, desc, iface);
  fprintf(stderr, "seen %s %s\n", capture ? "capture" : "render", combined);

  const char *channel = channelForName(combined, capture);
  if (!channel) return;
  int rank = capture ? micRank(combined) : 1;
  for (int i = 0; i < endpointCount; i++) {
    if (strcmp(endpoints[i].channel, channel) != 0) continue;
    if (!(capture && rank > endpoints[i].rank)) return;
    releaseEndpointAudio(&endpoints[i]);
    IAudioMeterInformation *meter = NULL;
    IAudioEndpointVolume *volume = NULL;
    IAudioSessionManager2 *sessions = NULL;
    IMMDevice_Activate(device, &IID_IAudioMeterInformation_, CLSCTX_ALL, NULL, (void **)&meter);
    IMMDevice_Activate(device, &IID_IAudioEndpointVolume_, CLSCTX_ALL, NULL, (void **)&volume);
    IMMDevice_Activate(device, &IID_IAudioSessionManager2_, CLSCTX_ALL, NULL, (void **)&sessions);
    if (volume) IAudioEndpointVolume_RegisterControlChangeNotify(volume, (IAudioEndpointVolumeCallback *)&notify);
    endpoints[i].meter = meter;
    endpoints[i].volume = volume;
    endpoints[i].sessions = sessions;
    endpoints[i].rank = rank;
    strncpy(endpoints[i].name, friendly[0] ? friendly : combined, sizeof(endpoints[i].name) - 1);
    fprintf(stderr, "endpoint %s %s\n", channel, endpoints[i].name);
    return;
  }
  if (endpointCount >= 16) return;

  IAudioMeterInformation *meter = NULL;
  IAudioEndpointVolume *volume = NULL;
  IAudioSessionManager2 *sessions = NULL;
  IMMDevice_Activate(device, &IID_IAudioMeterInformation_, CLSCTX_ALL, NULL, (void **)&meter);
  IMMDevice_Activate(device, &IID_IAudioEndpointVolume_, CLSCTX_ALL, NULL, (void **)&volume);
  IMMDevice_Activate(device, &IID_IAudioSessionManager2_, CLSCTX_ALL, NULL, (void **)&sessions);
  if (volume) IAudioEndpointVolume_RegisterControlChangeNotify(volume, (IAudioEndpointVolumeCallback *)&notify);
  if (!meter && !volume && !sessions) return;
  endpoints[endpointCount].channel = channel;
  endpoints[endpointCount].meter = meter;
  endpoints[endpointCount].volume = volume;
  endpoints[endpointCount].sessions = sessions;
  endpoints[endpointCount].peak = 0;
  endpoints[endpointCount].endpointPeak = 0;
  endpoints[endpointCount].sessionPeak = 0;
  endpoints[endpointCount].level = 0;
  endpoints[endpointCount].mute = 0;
  endpoints[endpointCount].rank = rank;
  strncpy(endpoints[endpointCount].name, friendly[0] ? friendly : combined, sizeof(endpoints[endpointCount].name) - 1);
  endpointCount++;
  fprintf(stderr, "endpoint %s %s\n", channel, endpoints[endpointCount - 1].name);
}

static void scan(IMMDeviceEnumerator *enumerator, EDataFlow flow, int capture) {
  IMMDeviceCollection *collection = NULL;
  if (FAILED(IMMDeviceEnumerator_EnumAudioEndpoints(enumerator, flow, DEVICE_STATE_ACTIVE, &collection)) || !collection) return;
  UINT count = 0;
  IMMDeviceCollection_GetCount(collection, &count);
  for (UINT i = 0; i < count; i++) {
    IMMDevice *device = NULL;
    if (SUCCEEDED(IMMDeviceCollection_Item(collection, i, &device)) && device) {
      addDevice(device, capture);
      IMMDevice_Release(device);
    }
  }
  IMMDeviceCollection_Release(collection);
}

static Endpoint *findChannel(const char *channel) {
  for (int i = 0; i < endpointCount; i++) if (_stricmp(endpoints[i].channel, channel) == 0) return &endpoints[i];
  return NULL;
}

static DWORD WINAPI stdinThread(LPVOID param) {
  (void)param;
  char line[128];
  while (fgets(line, sizeof(line), stdin)) {
    char cmd[16] = {0};
    char channel[32] = {0};
    float value = 0;
    if (sscanf(line, "%15s %31s %f", cmd, channel, &value) < 3) continue;
    EnterCriticalSection(&lock);
    Endpoint *endpoint = findChannel(channel);
    if (endpoint && endpoint->volume) {
      if (strcmp(cmd, "set") == 0) {
        if (value < 0) value = 0;
        if (value > 1) value = 1;
        IAudioEndpointVolume_SetMasterVolumeLevelScalar(endpoint->volume, value, NULL);
      } else if (strcmp(cmd, "mute") == 0) {
        IAudioEndpointVolume_SetMute(endpoint->volume, value >= 0.5f ? TRUE : FALSE, NULL);
      }
    }
    LeaveCriticalSection(&lock);
  }
  return 0;
}

int main(void) {
  HRESULT hr = CoInitializeEx(NULL, COINIT_MULTITHREADED);
  if (FAILED(hr)) return 2;
  InitializeCriticalSection(&lock);
  IMMDeviceEnumerator *enumerator = NULL;
  hr = CoCreateInstance(&CLSID_MMDeviceEnumerator_, NULL, CLSCTX_ALL, &IID_IMMDeviceEnumerator_, (void **)&enumerator);
  if (FAILED(hr) || !enumerator) return 3;
  scan(enumerator, eRender, 0);
  scan(enumerator, eCapture, 1);
  printf("{\"type\":\"hello\",\"count\":%d", endpointCount);
  for (int i = 0; i < endpointCount; i++) {
    printf(",\"%s\":\"", endpoints[i].channel);
    for (const char *p = endpoints[i].name; *p; p++) {
      if (*p == '"' || *p == '\\') putchar('\\');
      if ((unsigned char)*p >= 32) putchar(*p);
    }
    printf("\"");
  }
  printf("}\n");
  fflush(stdout);
  HANDLE thread = CreateThread(NULL, 0, stdinThread, NULL, 0, NULL);
  (void)thread;
  DWORD lastPeakLog = 0;
  for (;;) {
    EnterCriticalSection(&lock);
    printf("{\"type\":\"levels\",\"source\":\"wasapi-session\"");
    for (int i = 0; i < endpointCount; i++) {
      float endpointPeak = 0;
      float session = 0;
      float peak = 0;
      float level = 0;
      BOOL mute = FALSE;
      if (endpoints[i].meter) IAudioMeterInformation_GetPeakValue(endpoints[i].meter, &endpointPeak);
      session = readSessionPeak(endpoints[i].sessions);
      peak = endpointPeak > session ? endpointPeak : session;
      if (endpoints[i].volume) {
        IAudioEndpointVolume_GetMasterVolumeLevelScalar(endpoints[i].volume, &level);
        IAudioEndpointVolume_GetMute(endpoints[i].volume, &mute);
      }
      endpoints[i].endpointPeak = endpointPeak;
      endpoints[i].sessionPeak = session;
      endpoints[i].peak = peak;
      endpoints[i].level = level;
      endpoints[i].mute = mute ? 1 : 0;
      printf(",\"%s\":{\"peak\":%.4f,\"endpoint\":%.4f,\"session\":%.4f,\"volume\":%.4f,\"mute\":%s}",
             endpoints[i].channel, peak, endpoints[i].endpointPeak, session, level, mute ? "true" : "false");
    }
    printf("}\n");
    fflush(stdout);
    if (GetTickCount() - lastPeakLog >= 1000) {
      lastPeakLog = GetTickCount();
      fprintf(stderr, "meters wasapi-session");
      for (int i = 0; i < endpointCount; i++) {
        fprintf(stderr, " %s=%.3f/e%.3f/s%.3f", endpoints[i].channel, endpoints[i].peak, endpoints[i].endpointPeak, endpoints[i].sessionPeak);
      }
      fprintf(stderr, "\n");
    }
    LeaveCriticalSection(&lock);
    /* Callbacks mark a change immediately. The 33 ms loop keeps meters near 30 fps
       even when a callback is missed, so fader follow stays under 100 ms. */
    Sleep(volumeDirty ? 10 : 33);
    InterlockedExchange(&volumeDirty, 0);
  }
  return 0;
}
