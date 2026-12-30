/* Fast panic restore. Finds the official GoXLR App from the registry or
 * Program Files, stops the Utility daemon, and asks Pro X in this folder
 * to close. Does not touch GoXLRAudioCplApp.
 */
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <stdio.h>
#include <wchar.h>

static wchar_t g_log[MAX_PATH];
static DWORD g_started;

static void log_line(const char *line) {
  FILE *f;
  SYSTEMTIME st;
  if (!g_log[0]) return;
  f = _wfopen(g_log, L"ab");
  if (!f) return;
  GetLocalTime(&st);
  fprintf(f, "%04d-%02d-%02dT%02d:%02d:%02d.%03d %s elapsed=%lums\r\n",
          st.wYear, st.wMonth, st.wDay, st.wHour, st.wMinute, st.wSecond, st.wMilliseconds,
          line, (unsigned long)(GetTickCount() - g_started));
  fclose(f);
}

static void start_hidden(const wchar_t *cmd) {
  STARTUPINFOW si;
  PROCESS_INFORMATION pi;
  wchar_t mutable[1400];
  memset(&si, 0, sizeof(si));
  memset(&pi, 0, sizeof(pi));
  si.cb = sizeof(si);
  si.dwFlags = STARTF_USESHOWWINDOW;
  si.wShowWindow = SW_HIDE;
  wcsncpy(mutable, cmd, 1399);
  mutable[1399] = 0;
  if (CreateProcessW(NULL, mutable, NULL, NULL, FALSE, CREATE_NO_WINDOW, NULL, NULL, &si, &pi)) {
    CloseHandle(pi.hThread);
    CloseHandle(pi.hProcess);
  }
}

static void start_visible(const wchar_t *exe) {
  STARTUPINFOW si;
  PROCESS_INFORMATION pi;
  wchar_t cmd[1024];
  memset(&si, 0, sizeof(si));
  memset(&pi, 0, sizeof(pi));
  si.cb = sizeof(si);
  _snwprintf(cmd, 1023, L"\"%s\"", exe);
  if (CreateProcessW(exe, cmd, NULL, NULL, FALSE, 0, NULL, NULL, &si, &pi)) {
    CloseHandle(pi.hThread);
    CloseHandle(pi.hProcess);
  }
}

static int file_exists(const wchar_t *path) {
  return path && path[0] && GetFileAttributesW(path) != INVALID_FILE_ATTRIBUTES;
}

static int read_reg_sz(HKEY root, const wchar_t *key, const wchar_t *value, wchar_t *out, DWORD outChars) {
  HKEY handle;
  DWORD type = 0;
  DWORD size = outChars * sizeof(wchar_t);
  if (RegOpenKeyExW(root, key, 0, KEY_READ, &handle) != ERROR_SUCCESS) return 0;
  LONG rc = RegQueryValueExW(handle, value, NULL, &type, (LPBYTE)out, &size);
  RegCloseKey(handle);
  if (rc != ERROR_SUCCESS || (type != REG_SZ && type != REG_EXPAND_SZ)) return 0;
  out[outChars - 1] = 0;
  return out[0] != 0;
}

static int find_official(wchar_t *out, DWORD outChars) {
  const wchar_t *override = _wgetenv(L"GOXLR_PROX_OFFICIAL_EXE");
  wchar_t buf[MAX_PATH];
  wchar_t candidate[MAX_PATH];
  const wchar_t *roots[3];
  int i;
  if (override && file_exists(override)) {
    wcsncpy(out, override, outChars - 1);
    out[outChars - 1] = 0;
    return 1;
  }
  if (read_reg_sz(HKEY_LOCAL_MACHINE, L"SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths\\GoXLR App.exe", L"", buf, MAX_PATH) && file_exists(buf)) {
    wcsncpy(out, buf, outChars - 1);
    return 1;
  }
  if (read_reg_sz(HKEY_LOCAL_MACHINE, L"SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\GoXLR", L"InstallLocation", buf, MAX_PATH)
      || read_reg_sz(HKEY_LOCAL_MACHINE, L"SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\GoXLR", L"InstallLocation", buf, MAX_PATH)) {
    _snwprintf(candidate, MAX_PATH, L"%s\\GoXLR App.exe", buf);
    if (file_exists(candidate)) {
      wcsncpy(out, candidate, outChars - 1);
      return 1;
    }
  }
  roots[0] = _wgetenv(L"ProgramFiles(x86)");
  roots[1] = _wgetenv(L"ProgramFiles");
  roots[2] = _wgetenv(L"ProgramW6432");
  for (i = 0; i < 3; i += 1) {
    if (!roots[i]) continue;
    _snwprintf(candidate, MAX_PATH, L"%s\\TC-Helicon\\GOXLR\\GoXLR App.exe", roots[i]);
    if (file_exists(candidate)) {
      wcsncpy(out, candidate, outChars - 1);
      return 1;
    }
    _snwprintf(candidate, MAX_PATH, L"%s\\TC-Helicon\\GoXLR\\GoXLR App.exe", roots[i]);
    if (file_exists(candidate)) {
      wcsncpy(out, candidate, outChars - 1);
      return 1;
    }
  }
  return 0;
}

static void close_prox_beside(const wchar_t *dir) {
  wchar_t pattern[MAX_PATH];
  wchar_t file[MAX_PATH];
  wchar_t cmd[1400];
  WIN32_FIND_DATAW data;
  HANDLE find;
  _snwprintf(pattern, MAX_PATH, L"%s\\*.exe", dir);
  find = FindFirstFileW(pattern, &data);
  if (find == INVALID_HANDLE_VALUE) return;
  do {
    if (_wcsicmp(data.cFileName, L"GoXLR-Panic-Restore.exe") == 0) continue;
    if (_wcsicmp(data.cFileName, L"GoXLR-Dismiss-Update.exe") == 0) continue;
    if (_wcsicmp(data.cFileName, L"GoXLR-Wait-Exit.exe") == 0) continue;
    if (_wcsicmp(data.cFileName, L"goxlr-wasapi-v11.exe") == 0) continue;
    if (_wcsnicmp(data.cFileName, L"GoXLR-ProX", 10) != 0 && _wcsicmp(data.cFileName, L"GoXLR Pro X.exe") != 0) continue;
    _snwprintf(file, MAX_PATH, L"%s\\%s", dir, data.cFileName);
    _snwprintf(cmd, 1400, L"taskkill.exe /IM \"%s\"", data.cFileName);
    start_hidden(cmd);
  } while (FindNextFileW(find, &data));
  FindClose(find);
  start_hidden(L"taskkill.exe /IM \"GoXLR Pro X.exe\"");
}

static void write_release_marker(void) {
  const wchar_t *appdata = _wgetenv(L"APPDATA");
  wchar_t marker[MAX_PATH];
  FILE *file;
  if (!appdata) return;
  _snwprintf(marker, MAX_PATH, L"%s\\GoXLR-ProX\\panic-release", appdata);
  file = _wfopen(marker, L"wb");
  if (!file) return;
  fprintf(file, "panic\n");
  fclose(file);
}

int wmain(void) {
  wchar_t self[MAX_PATH];
  wchar_t dir[MAX_PATH];
  wchar_t helper[MAX_PATH];
  wchar_t helperCmd[1400];
  wchar_t official[MAX_PATH];
  wchar_t *slash;
  const wchar_t *appdata = _wgetenv(L"APPDATA");

  g_started = GetTickCount();
  official[0] = 0;
  if (appdata) _snwprintf(g_log, MAX_PATH, L"%s\\GoXLR-ProX\\logs\\restore.log", appdata);
  if (g_log[0]) {
    wchar_t parent[MAX_PATH];
    wchar_t folder[MAX_PATH];
    _snwprintf(parent, MAX_PATH, L"%s\\GoXLR-ProX", appdata);
    _snwprintf(folder, MAX_PATH, L"%s\\GoXLR-ProX\\logs", appdata);
    CreateDirectoryW(parent, NULL);
    CreateDirectoryW(folder, NULL);
  }
  log_line("panic start");

  GetModuleFileNameW(NULL, self, MAX_PATH);
  wcsncpy(dir, self, MAX_PATH - 1);
  slash = wcsrchr(dir, L'\\');
  if (slash) *slash = 0;

  if (find_official(official, MAX_PATH)) {
    start_visible(official);
    log_line("panic launched official app");
  } else {
    log_line("panic official app missing");
  }

  start_hidden(L"taskkill.exe /IM goxlr-daemon.exe /F");
  start_hidden(L"taskkill.exe /IM \"GoXLR Utility.exe\" /F");
  write_release_marker();
  close_prox_beside(dir);
  log_line("panic release requested");

  _snwprintf(helper, MAX_PATH, L"%s\\GoXLR-Dismiss-Update.exe", dir);
  if (file_exists(helper)) {
    _snwprintf(helperCmd, 1400, L"\"%s\" --log \"%s\"", helper, g_log);
    start_hidden(helperCmd);
    log_line("panic helper started");
  }
  log_line("panic done");
  return 0;
}
