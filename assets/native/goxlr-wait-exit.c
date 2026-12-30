/* Wait until GoXLR App.exe has exited, then start the Utility daemon
 * immediately. Does not stop any process. */
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <tlhelp32.h>
#include <stdio.h>
#include <wchar.h>

static int image_running(const wchar_t *image, HANDLE *process) {
  HANDLE snap = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
  PROCESSENTRY32W pe;
  int found = 0;
  if (process) *process = NULL;
  if (snap == INVALID_HANDLE_VALUE) return 0;
  pe.dwSize = sizeof(pe);
  if (Process32FirstW(snap, &pe)) {
    do {
      if (_wcsicmp(pe.szExeFile, image) == 0) {
        found = 1;
        if (process && !*process) {
          *process = OpenProcess(SYNCHRONIZE, FALSE, pe.th32ProcessID);
        }
      }
    } while (Process32NextW(snap, &pe));
  }
  CloseHandle(snap);
  return found;
}

static int spawn_daemon(const wchar_t *exe, const wchar_t *cwd) {
  STARTUPINFOW si;
  PROCESS_INFORMATION pi;
  wchar_t cmd[1024];
  if (!exe || !exe[0]) return 0;
  ZeroMemory(&si, sizeof(si));
  si.cb = sizeof(si);
  si.dwFlags = STARTF_USESHOWWINDOW;
  si.wShowWindow = SW_HIDE;
  _snwprintf(cmd, 1023, L"\"%s\" --http-bind-address 127.0.0.1 --log-level warn", exe);
  cmd[1023] = 0;
  if (!CreateProcessW(exe, cmd, NULL, NULL, FALSE, DETACHED_PROCESS | CREATE_NEW_PROCESS_GROUP, NULL, cwd && cwd[0] ? cwd : NULL, &si, &pi)) {
    return 0;
  }
  CloseHandle(pi.hThread);
  CloseHandle(pi.hProcess);
  wprintf(L"spawned %lu\n", pi.dwProcessId);
  fflush(stdout);
  return 1;
}

int wmain(int argc, wchar_t **argv) {
  const wchar_t *image = L"GoXLR App.exe";
  const wchar_t *spawn = L"";
  const wchar_t *cwd = L"";
  DWORD timeout = 2000;
  DWORD started = GetTickCount();
  int i;
  for (i = 1; i < argc; i++) {
    if (wcscmp(argv[i], L"--image") == 0 && i + 1 < argc) image = argv[++i];
    else if (wcscmp(argv[i], L"--timeout") == 0 && i + 1 < argc) timeout = (DWORD)_wtoi(argv[++i]);
    else if (wcscmp(argv[i], L"--spawn") == 0 && i + 1 < argc) spawn = argv[++i];
    else if (wcscmp(argv[i], L"--cwd") == 0 && i + 1 < argc) cwd = argv[++i];
  }
  while (GetTickCount() - started < timeout) {
    HANDLE process = NULL;
    if (!image_running(image, &process)) {
      if (process) CloseHandle(process);
      if (spawn[0]) spawn_daemon(spawn, cwd);
      return 0;
    }
    if (process) {
      DWORD left = timeout - (GetTickCount() - started);
      DWORD wait = WaitForSingleObject(process, left);
      CloseHandle(process);
      if (wait == WAIT_OBJECT_0 && !image_running(image, NULL)) {
        if (spawn[0]) spawn_daemon(spawn, cwd);
        return 0;
      }
    } else {
      Sleep(5);
    }
  }
  return image_running(image, NULL) ? 1 : 0;
}
