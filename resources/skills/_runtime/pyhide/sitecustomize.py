"""Imported automatically by every Python the app starts for a skill script.

On Windows a console program started by a process that has no console window
(which is how the app runs scripts) opens a new black console window. Scripts
call FFmpeg and other tools through subprocess many times, so windows flashed
all over the screen. This makes "no window" the default for subprocess; a call
that passes its own creationflags for a new console or a detached process is
left alone.
"""
import sys

if sys.platform == "win32":
    import subprocess

    _NO_WINDOW = 0x08000000
    _OWN_CHOICE = 0x00000010 | 0x00000008  # CREATE_NEW_CONSOLE | DETACHED_PROCESS
    _original_init = subprocess.Popen.__init__

    def _init(self, *args, **kwargs):
        flags = kwargs.get("creationflags", 0) or 0
        if not flags & _OWN_CHOICE:
            kwargs["creationflags"] = flags | _NO_WINDOW
        _original_init(self, *args, **kwargs)

    subprocess.Popen.__init__ = _init
