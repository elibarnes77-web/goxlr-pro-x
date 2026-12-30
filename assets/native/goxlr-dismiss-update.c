/* Close the official GoXLR App "Update Check Failed" dialog.
 * Does not touch GoXLRAudioCplApp or the audio driver.
 */
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <tlhelp32.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <wchar.h>

#define MAX_WINS 256

typedef struct {
  HWND hwnd;
  HWND parent;
  DWORD pid;
  wchar_t cls[128];
  wchar_t title[256];
  wchar_t childText[1024];
  RECT rect;
  int child;
} WinInfo;

static wchar_t g_log[MAX_PATH];
static WinInfo g_wins[MAX_WINS];
static int g_count;
static DWORD g_pids[64];
static int g_pidCount;

static void log_line(const char *line) {
  FILE *f;
  SYSTEMTIME st;
  if (!g_log[0]) return;
  f = _wfopen(g_log, L"ab");
  if (!f) return;
  GetLocalTime(&st);
  fprintf(f, "%04d-%02d-%02dT%02d:%02d:%02d.%03d %s\r\n",
          st.wYear, st.wMonth, st.wDay, st.wHour, st.wMinute, st.wSecond, st.wMilliseconds, line);
  fclose(f);
}

static void wide_to_utf8(const wchar_t *in, char *out, int outLen) {
  if (!in) { out[0] = 0; return; }
  WideCharToMultiByte(CP_UTF8, 0, in, -1, out, outLen, NULL, NULL);
  out[outLen - 1] = 0;
}

static int pid_wanted(DWORD pid) {
  int i;
  for (i = 0; i < g_pidCount; i++) if (g_pids[i] == pid) return 1;
  return 0;
}

static void collect_pids(void) {
  HANDLE snap = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
  PROCESSENTRY32W pe;
  g_pidCount = 0;
  if (snap == INVALID_HANDLE_VALUE) return;
  pe.dwSize = sizeof(pe);
  if (Process32FirstW(snap, &pe)) {
    do {
      if (_wcsicmp(pe.szExeFile, L"GoXLR App.exe") == 0 && g_pidCount < 64) {
        g_pids[g_pidCount++] = pe.th32ProcessID;
      }
    } while (Process32NextW(snap, &pe));
  }
  CloseHandle(snap);
}

static void read_window(HWND hwnd, HWND parent, int child, WinInfo *info) {
  DWORD pid = 0;
  memset(info, 0, sizeof(*info));
  info->hwnd = hwnd;
  info->parent = parent;
  info->child = child;
  GetWindowThreadProcessId(hwnd, &pid);
  info->pid = pid;
  GetClassNameW(hwnd, info->cls, 128);
  GetWindowTextW(hwnd, info->title, 256);
  GetWindowRect(hwnd, &info->rect);
}

static BOOL CALLBACK child_text_cb(HWND hwnd, LPARAM lp) {
  WinInfo *info = (WinInfo *)lp;
  wchar_t title[256];
  int n = GetWindowTextW(hwnd, title, 256);
  if (n > 0) {
    if (info->childText[0]) wcsncat(info->childText, L" | ", 1024 - wcslen(info->childText) - 1);
    wcsncat(info->childText, title, 1024 - wcslen(info->childText) - 1);
  }
  return TRUE;
}

static BOOL CALLBACK child_cb(HWND hwnd, LPARAM lp) {
  HWND parent = (HWND)lp;
  if (!IsWindowVisible(hwnd) || g_count >= MAX_WINS) return TRUE;
  read_window(hwnd, parent, 1, &g_wins[g_count]);
  g_count++;
  return TRUE;
}

static BOOL CALLBACK top_cb(HWND hwnd, LPARAM lp) {
  DWORD pid = 0;
  (void)lp;
  if (!IsWindowVisible(hwnd) || g_count >= MAX_WINS) return TRUE;
  GetWindowThreadProcessId(hwnd, &pid);
  if (!pid_wanted(pid)) return TRUE;
  read_window(hwnd, NULL, 0, &g_wins[g_count]);
  EnumChildWindows(hwnd, child_text_cb, (LPARAM)&g_wins[g_count]);
  g_count++;
  EnumChildWindows(hwnd, child_cb, (LPARAM)hwnd);
  return TRUE;
}

static int contains_i(const wchar_t *hay, const wchar_t *needle) {
  size_t n, h, i;
  if (!hay || !needle) return 0;
  n = wcslen(needle);
  h = wcslen(hay);
  if (n == 0 || h < n) return 0;
  for (i = 0; i + n <= h; i++) {
    if (_wcsnicmp(hay + i, needle, n) == 0) return 1;
  }
  return 0;
}

static int named_popup(const WinInfo *w) {
  return contains_i(w->title, L"Update Check Failed")
    || contains_i(w->childText, L"Update Check Failed")
    || contains_i(w->title, L"Status Code: 404")
    || contains_i(w->childText, L"Status Code: 404");
}

static int splash_window(const WinInfo *w) {
  int width = w->rect.right - w->rect.left;
  int height = w->rect.bottom - w->rect.top;
  if (named_popup(w)) return 0;
  if (_wcsicmp(w->title, L"GOXLR") == 0 || _wcsicmp(w->title, L"GoXLR") == 0) return 1;
  /* The official splash is about 402x108. The update dialog is about 415x182. */
  if (width >= 360 && width <= 450 && height >= 80 && height <= 130) return 1;
  return 0;
}

static BOOL CALLBACK ok_present_cb(HWND hwnd, LPARAM lp) {
  wchar_t title[64];
  int *found = (int *)lp;
  GetWindowTextW(hwnd, title, 64);
  if (_wcsicmp(title, L"OK") == 0) {
    *found = 1;
    return FALSE;
  }
  return TRUE;
}

static int has_ok_button(const WinInfo *w) {
  int found = 0;
  if (contains_i(w->childText, L"OK")) return 1;
  EnumChildWindows(w->hwnd, ok_present_cb, (LPARAM)&found);
  return found;
}

static int popup_size(const WinInfo *w) {
  int width = w->rect.right - w->rect.left;
  int height = w->rect.bottom - w->rect.top;
  return width >= 360 && width <= 480 && height >= 150 && height <= 230;
}

static int is_popup(const WinInfo *w, int largest) {
  int width = w->rect.right - w->rect.left;
  int height = w->rect.bottom - w->rect.top;
  int area = width * height;
  (void)largest;
  if (splash_window(w)) return 0;
  if (named_popup(w)) return 1;
  if (popup_size(w) && has_ok_button(w) && height >= 150) return 1;
  (void)area;
  return 0;
}

static void focus_enter(HWND hwnd) {
  SetForegroundWindow(hwnd);
  keybd_event(VK_RETURN, 0, 0, 0);
  keybd_event(VK_RETURN, 0, KEYEVENTF_KEYUP, 0);
  PostMessageW(hwnd, WM_KEYDOWN, VK_RETURN, 0);
  PostMessageW(hwnd, WM_KEYUP, VK_RETURN, 0);
}

static BOOL CALLBACK ok_cb(HWND hwnd, LPARAM lp) {
  wchar_t title[64];
  int *clicked = (int *)lp;
  GetWindowTextW(hwnd, title, 64);
  if (_wcsicmp(title, L"OK") == 0) {
    SendMessageW(hwnd, BM_CLICK, 0, 0);
    *clicked = 1;
    return FALSE;
  }
  return TRUE;
}

static void click_ok(const WinInfo *w) {
  int clicked = 0;
  int width = w->rect.right - w->rect.left;
  int height = w->rect.bottom - w->rect.top;
  int x, y, inset;
  EnumChildWindows(w->hwnd, ok_cb, (LPARAM)&clicked);
  if (clicked) return;
  inset = height * 18 / 100;
  if (inset < 24) inset = 24;
  x = w->rect.left + width / 2;
  y = w->rect.top + height - inset;
  SetForegroundWindow(w->hwnd);
  SetCursorPos(x, y);
  mouse_event(MOUSEEVENTF_LEFTDOWN, 0, 0, 0, 0);
  mouse_event(MOUSEEVENTF_LEFTUP, 0, 0, 0, 0);
}

static void log_windows(void) {
  int i;
  char cls[256], title[512], child[2048], line[2800];
  for (i = 0; i < g_count; i++) {
    WinInfo *w = &g_wins[i];
    int width = w->rect.right - w->rect.left;
    int height = w->rect.bottom - w->rect.top;
    wide_to_utf8(w->cls, cls, sizeof(cls));
    wide_to_utf8(w->title, title, sizeof(title));
    wide_to_utf8(w->childText, child, sizeof(child));
    if (w->child) {
      snprintf(line, sizeof(line), "update-child hwnd=%p parent=%p pid=%lu class=%s title=%s size=%dx%d",
               (void *)w->hwnd, (void *)w->parent, (unsigned long)w->pid, cls, title, width, height);
    } else {
      snprintf(line, sizeof(line), "update-window hwnd=%p pid=%lu class=%s title=%s size=%dx%d child=%s",
               (void *)w->hwnd, (unsigned long)w->pid, cls, title, width, height, child);
    }
    log_line(line);
    if (!w->child && splash_window(w)) {
      snprintf(line, sizeof(line), "update-splash ignored hwnd=%p size=%dx%d", (void *)w->hwnd, width, height);
      log_line(line);
    }
  }
}

int wmain(int argc, wchar_t **argv) {
  int seconds = 30;
  int i;
  DWORD deadline;
  int dismissed = 0;
  char prev[8192];
  prev[0] = 0;

  for (i = 1; i < argc; i++) {
    if (wcscmp(argv[i], L"--log") == 0 && i + 1 < argc) {
      wcsncpy(g_log, argv[++i], MAX_PATH - 1);
    } else if (wcscmp(argv[i], L"--seconds") == 0 && i + 1 < argc) {
      seconds = _wtoi(argv[++i]);
    }
  }
  if (!g_log[0]) {
    const wchar_t *appdata = _wgetenv(L"APPDATA");
    if (appdata) _snwprintf(g_log, MAX_PATH, L"%s\\GoXLR-ProX\\logs\\restore.log", appdata);
  }
  if (seconds < 1) seconds = 1;
  log_line("update-dismiss helper start");
  deadline = GetTickCount() + (DWORD)seconds * 1000;

  while ((LONG)(GetTickCount() - deadline) < 0) {
    char sig[8192];
    int largest = 0;
    int best = -1;
    int bestArea = 0;
    collect_pids();
    g_count = 0;
    if (g_pidCount > 0) EnumWindows(top_cb, 0);
    sig[0] = 0;
    for (i = 0; i < g_count; i++) {
      char piece[128];
      int width = g_wins[i].rect.right - g_wins[i].rect.left;
      int height = g_wins[i].rect.bottom - g_wins[i].rect.top;
      snprintf(piece, sizeof(piece), "%p:%dx%d;", (void *)g_wins[i].hwnd, width, height);
      strncat(sig, piece, sizeof(sig) - strlen(sig) - 1);
      if (!g_wins[i].child && width * height > largest) largest = width * height;
    }
    if (strcmp(sig, prev) != 0) {
      strncpy(prev, sig, sizeof(prev) - 1);
      log_windows();
    }
    for (i = 0; i < g_count; i++) {
      int width = g_wins[i].rect.right - g_wins[i].rect.left;
      int height = g_wins[i].rect.bottom - g_wins[i].rect.top;
      int area = width * height;
      if (!is_popup(&g_wins[i], largest)) continue;
      if (best < 0 || (!g_wins[i].child && g_wins[best].child) || area < bestArea) {
        best = i;
        bestArea = area;
      }
    }
    if (best >= 0) {
      WinInfo *popup = &g_wins[best];
      char line[256];
      int width = popup->rect.right - popup->rect.left;
      int height = popup->rect.bottom - popup->rect.top;
      {
        char title[256];
        wide_to_utf8(popup->title, title, sizeof(title));
        snprintf(line, sizeof(line), "update-popup found hwnd=%p size=%dx%d title=%s", (void *)popup->hwnd, width, height, title);
      }
      log_line(line);
      focus_enter(popup->hwnd);
      log_line("update-popup sent Enter");
      Sleep(250);
      if (IsWindowVisible(popup->hwnd)) {
        click_ok(popup);
        log_line("update-popup clicked OK");
        Sleep(250);
      }
      if (IsWindowVisible(popup->hwnd)) {
        PostMessageW(popup->hwnd, WM_CLOSE, 0, 0);
        log_line("update-popup WM_CLOSE");
        Sleep(250);
      }
      if (!IsWindowVisible(popup->hwnd)) {
        log_line("update-popup dismissed");
        dismissed = 1;
      } else {
        log_line("update-popup still open");
      }
    }
    Sleep(400);
  }

  log_line(dismissed ? "update-dismiss helper done" : "update-dismiss helper finished, update popup not closed");
  return 0;
}
