import os
import sys
import subprocess
import traceback

import servicemanager
import win32event
import win32service
import win32serviceutil

NODE_EXE = r"C:\Program Files\nodejs\node.exe"
PROJECT_DIR = os.path.dirname(os.path.abspath(__file__))
NEXT_SCRIPT = os.path.join(PROJECT_DIR, "node_modules", "next", "dist", "bin", "next")
PORT = "3002"
LOG_FILE = os.path.join(PROJECT_DIR, "service.log")
SVC_NAME = "NSDSignVault"


def log(msg):
    import datetime
    with open(LOG_FILE, "a") as f:
        f.write(f"[{datetime.datetime.now().isoformat()}] {msg}\n")


class SignVaultService(win32serviceutil.ServiceFramework):
    _svc_name_ = SVC_NAME
    _svc_display_name_ = "NSD SignVault"
    _svc_description_ = "NSD SignVault e-signing application (Next.js on port 3002)"

    def __init__(self, args):
        win32serviceutil.ServiceFramework.__init__(self, args)
        self._stop_event = win32event.CreateEvent(None, 0, 0, None)
        self.process = None

    def SvcStop(self):
        self.ReportServiceStatus(win32service.SERVICE_STOP_PENDING)
        if self.process:
            subprocess.call(['taskkill', '/F', '/T', '/PID', str(self.process.pid)])
        win32event.SetEvent(self._stop_event)

    def SvcDoRun(self):
        log("SvcDoRun started")
        try:
            os.chdir(PROJECT_DIR)
            node_log = open(os.path.join(PROJECT_DIR, "node.log"), "a")
            self.process = subprocess.Popen(
                [NODE_EXE, NEXT_SCRIPT, "start", "-p", PORT],
                cwd=PROJECT_DIR,
                stdout=node_log,
                stderr=node_log,
            )
            log(f"Popen OK, pid={self.process.pid}")
            with open(os.path.join(PROJECT_DIR, "node.pid"), "w") as f:
                f.write(str(self.process.pid))
            win32event.WaitForSingleObject(self._stop_event, win32event.INFINITE)
            log("Stop event received")
            if self.process:
                self.process.terminate()
                self.process.wait()
        except Exception:
            log(f"EXCEPTION:\n{traceback.format_exc()}")
            servicemanager.LogErrorMsg(traceback.format_exc())


def _python_exe():
    # Use the venv python that's running this script
    return os.path.abspath(sys.executable)


def cmd_install():
    python = _python_exe()
    script = os.path.abspath(__file__)
    bin_path = f'"{python}" "{script}"'
    subprocess.run(
        ['sc', 'create', SVC_NAME,
         f'binPath={bin_path}',
         'DisplayName=NSD SignVault',
         'start=auto'],
        check=True
    )
    subprocess.run(
        ['sc', 'description', SVC_NAME,
         'NSD SignVault e-signing application (Next.js on port 3002)'],
        check=True
    )
    print(f"Service installed. Binary: {bin_path}")


def cmd_remove():
    subprocess.run(['sc', 'stop', SVC_NAME], capture_output=True)
    subprocess.run(['sc', 'delete', SVC_NAME], check=True)
    print("Service removed.")


def cmd_start():
    subprocess.run(['sc', 'start', SVC_NAME], check=True)
    print("Service started.")


def cmd_stop():
    subprocess.run(['sc', 'stop', SVC_NAME], check=True)
    print("Service stopped.")


if __name__ == "__main__":
    if len(sys.argv) == 1:
        # Launched by Windows SCM — run as service
        servicemanager.Initialize()
        servicemanager.PrepareToHostSingle(SignVaultService)
        servicemanager.StartServiceCtrlDispatcher()
    else:
        cmd = sys.argv[1].lower()
        if cmd == 'install':
            cmd_install()
        elif cmd == 'remove':
            cmd_remove()
        elif cmd == 'start':
            cmd_start()
        elif cmd == 'stop':
            cmd_stop()
        elif cmd == 'debug':
            svc = SignVaultService([SVC_NAME])
            svc.SvcDoRun()
        else:
            win32serviceutil.HandleCommandLine(SignVaultService)
