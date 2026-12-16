"""Windows-only smoke check. Send events exclusively to the child window; isolate its save."""
import ctypes as c
from ctypes import wintypes as wt
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import time

user = c.WinDLL("user32", use_last_error=True)
user.PostMessageW.argtypes = [wt.HWND, wt.UINT, wt.WPARAM, wt.LPARAM]
enum = c.WINFUNCTYPE(wt.BOOL, wt.HWND, wt.LPARAM)
exe = Path(sys.argv[1]).resolve()

def lookup(child):
    handles = []
    @enum
    def collect(h, _):
        pid = wt.DWORD()
        user.GetWindowThreadProcessId(wt.HWND(h), c.byref(pid))
        if pid.value == child.pid and user.IsWindowVisible(wt.HWND(h)):
            title = c.create_unicode_buffer(256)
            user.GetWindowTextW(wt.HWND(h), title, 256)
            if title.value.startswith("Everdoor Engine"):
                handles.append(h)
        return True
    for _ in range(950):
        user.EnumWindows(collect, 0)
        if handles:
            return handles[0]
        if child.poll() is not None:
            break
        time.sleep(.1)
    raise RuntimeError("no viewer window")

def run(folder, reopen):
    path = Path(folder)/"EverdoorEngine"/"Prototype06"/"ford.json"
    proc = subprocess.Popen([exe], env=dict(os.environ, LOCALAPPDATA=folder))
    try:
        hwnd = lookup(proc)
        def post(msg, key=0, param=0):
            if proc.poll() is not None or not user.PostMessageW(hwnd, msg, key, param):
                raise RuntimeError("child window unavailable")
            time.sleep(.07)
        def tap(key, duration=0):
            if isinstance(key, str):
                key = ord(key)
            bits = 1 | (user.MapVirtualKeyW(key, 0) << 16)
            if key == 0x24:
                bits |= 1 << 24  # Extended Home, distinct from numpad 7.
            post(0x100, key, bits)
            time.sleep(duration)
            post(0x101, key, bits | 0xc0000000)
        def save():
            before = path.stat().st_mtime_ns if path.exists() else None
            tap(0x74)
            for _ in range(50):
                if path.exists() and path.stat().st_mtime_ns != before:
                    return json.loads(path.read_text())
                time.sleep(.05)
            raise RuntimeError(f"F5 did not save {list(Path(folder).rglob('ford.json'))} {proc.poll()}")
        time.sleep(1.)
        if reopen:
            tap(0x78)
            data = save()
            assert data["active"] == 1 and data["night"] and data["stone"], data
            assert data["climate"]["mode"] == "Rain" and data["sky"]["snow"] > 0, data
            assert len(data["props"]) == 1, data
            assert data["sky"]["season"] == 3 and data["sky"]["snow"] > 0 and data["sky"]["clock"], data
            print("Restart and F9 OK")
            tap("B")
            tap("Z")
            assert not save()["props"]
            print("Undo OK")
            return
        start = save()
        tap("K")
        tap(0x7B)
        for _ in range(60):
            pngs = list((path.parent/"screenshots").glob("*.png"))
            if pngs and pngs[0].stat().st_size>10000:
                break
            time.sleep(.05)
        else:
            raise RuntimeError("no F12 winter render")
        assert save()["sky"]["snow"] >= .73
        time.sleep(.4)
        if len(sys.argv)>2:
            with Path(sys.argv[2]).open("xb") as out:
                out.write(pngs[0].read_bytes())
        print("Winter via K and F12 OK")
        for _ in range(3):
            tap("K")
        tap("P")
        tap("P")
        tap("T")
        tap("N")
        tap(9)
        tap("K")
        tap("L")
        tap("Y")
        tap("Y")
        tap("W", .19)
        wet = save()
        assert wet["heroes"][1] != start["heroes"][1], wet
        assert wet["climate"]["mode"] == "Rain" and wet["stone"] and wet["night"], wet
        assert wet["sky"]["season"] == 3 and not wet["sky"]["running"], wet
        print("W, P, Tab, N, T, K, Y OK")
        tap("V")
        tap("H")
        tap("H")
        tap(0x24)
        user.SetWindowPos(wt.HWND(hwnd), 0, 0, 0, 1240, 800, 0x16)
        time.sleep(.35)
        rect = wt.RECT()
        user.GetClientRect(wt.HWND(hwnd), c.byref(rect))
        tap("B")
        tap("R")
        for u,v in [(79,45),(86,38),(14,64),(84,62),(68,53),(83,48)]:
            xy = int(rect.right*u/100) | (int(rect.bottom*v/100)<<16)
            post(0x200, 0, xy)
            post(0x201, 1, xy)
            post(0x202, 0, xy)
            data = save()
            if data["props"]:
                break
        assert len(data["props"]) == 1 and data["props"][0]["angle"] > .7, data
        print("Resize, rotate and click placement OK")
    finally:
        if proc.poll() is None:
            if "hwnd" in locals():
                user.PostMessageW(hwnd, 0x10, 0, 0)
            try:
                proc.wait(timeout=5)
            except subprocess.TimeoutExpired:
                proc.terminate()
                proc.wait()

with tempfile.TemporaryDirectory(prefix="everdoor-window-") as root:
    run(root, False)
    run(root, True)
