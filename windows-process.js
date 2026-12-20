'use strict';
// Also retained beside recovery.js after uninstall. Only built-in Node and the
// same Windows .NET Framework compiler used by the launcher are needed.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');

const source = `using System;
using System.Globalization;
using System.Runtime.InteropServices;
class ProcessIdentity {
    [StructLayout(LayoutKind.Sequential)] struct FileTime { public uint Low, High; }
    [DllImport("kernel32.dll", SetLastError=true)] static extern IntPtr OpenProcess(uint access, bool inherit, uint pid);
    [DllImport("kernel32.dll", SetLastError=true)] static extern bool GetExitCodeProcess(IntPtr h, out uint code);
    [DllImport("kernel32.dll", SetLastError=true)] static extern bool GetProcessTimes(IntPtr h, out FileTime created, out FileTime ended, out FileTime kernel, out FileTime user);
    [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
    static int Failed() {
        int error = Marshal.GetLastWin32Error();
        return error == 5 || error == 87 ? 2 : 75;
    }
    static int Main(string[] args) {
        uint pid;
        if (args.Length != 1 || !UInt32.TryParse(args[0], out pid) || pid == 0) return 2;
        IntPtr handle = OpenProcess(0x1000, false, pid);
        if (handle == IntPtr.Zero) return Failed();
        try {
            uint code; FileTime created, ended, kernel, user;
            if (!GetExitCodeProcess(handle, out code)) return Failed();
            if (code != 259) return 2;
            if (!GetProcessTimes(handle, out created, out ended, out kernel, out user)) return Failed();
            if (!GetExitCodeProcess(handle, out code)) return Failed();
            if (code != 259) return 2;
            ulong value = ((ulong)created.High << 32) | created.Low;
            if (value == 0) return 2;
            Console.WriteLine(value.ToString(CultureInfo.InvariantCulture));
            return 0;
        } finally { CloseHandle(handle); }
    }
}`;

function createQuery({ directory = path.join(os.homedir(), '.codex-switch', 'process-identity'),
  systemRoot = process.env.SystemRoot || 'C:\\Windows', run = spawnSync, now = Date.now } = {}) {
  const digest = crypto.createHash('sha256').update(source).digest('hex');
  const folder = path.join(directory, digest), executable = path.join(folder, 'process-identity.exe');
  let retryBuildAt = 0;
  function prepare() {
    if (fs.existsSync(executable)) return true;
    if (now() < retryBuildAt) return false;
    const compiler = ['Framework64', 'Framework'].map(arch =>
      path.join(systemRoot, 'Microsoft.NET', arch, 'v4.0.30319', 'csc.exe')).find(file => fs.existsSync(file));
    if (!compiler) { retryBuildAt = now() + 60000; return false; }
    fs.mkdirSync(folder, { recursive: true });
    const token = `${process.pid}-${crypto.randomUUID()}`;
    const input = path.join(folder, `${token}.cs`), output = path.join(folder, `${token}.exe`);
    try {
      fs.writeFileSync(input, source, { flag: 'wx', mode: 0o600 });
      const result = run(compiler, ['/nologo', '/target:exe', '/platform:anycpu', `/out:${output}`, input],
        { windowsHide: true, timeout: 30000, stdio: 'ignore' });
      if (result.status !== 0 || !fs.existsSync(output)) { retryBuildAt = now() + 60000; return false; }
      // Multiple windows can compile a cold cache concurrently. Publish a
      // complete helper atomically, never replace one another's running file.
      try { fs.linkSync(output, executable); } catch (error) { if (error.code !== 'EEXIST') throw error; }
      return true;
    } finally {
      for (const file of [input, output]) { try { fs.unlinkSync(file); } catch {} }
    }
  }
  return pid => {
    if (!Number.isSafeInteger(pid) || pid <= 0 || pid > 0xffffffff) return null;
    try {
      if (!prepare()) return null;
      for (let attempt = 0; attempt < 3; attempt++) {
        const result = run(executable, [String(pid)], { windowsHide: true, encoding: 'utf8', timeout: 3000, maxBuffer: 1024 });
        if (result.status === 0) {
          const value = result.stdout?.trim();
          return /^[1-9][0-9]{0,19}$/.test(value || '') && BigInt(value) <= 0xffffffffffffffffn ? value : null;
        }
        const transient = result.status === 75 || ['ETIMEDOUT', 'EAGAIN', 'EBUSY', 'ENOMEM'].includes(result.error?.code);
        if (!transient) return null;
      }
    } catch { /* Unknown identity never authorizes client confirmation or cleanup. */ }
    return null;
  };
}
const query = createQuery();
module.exports = { query, createQuery };
