'use strict';
const vscode = require('vscode');
const { spawn } = require('node:child_process');
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');
const crypto = require('node:crypto');
const process = require('node:process');
const codexAccount = require('./codex-account');
const { ApiSessions } = require('./api-session');
const { WorkspaceRuntime } = require('./workspace-runtime');
const pythonRuntime = require('./python-runtime');
const { CredentialVault } = require('./credential-vault');
const balanceAlerts = require('./media/balance-alerts');
const { UsageService } = require('./usage-service');
const { UsageStatus } = require('./usage-status');
const DEFINITIONS = require('./backend/providers.json');
const PROVIDERS = [{ id: 'openai', name: 'ChatGPT', subtitle: 'Your Plan' }, ...DEFINITIONS];
const PROVIDER_LAYOUT_KEY = 'providerLayout';
const BALANCE_ALERT_KEY = 'apiBalanceAlerts';
const codexHome = (process.env.CODEX_HOME || '.codex').replace(/^~(?=$|[/\\])/, os.homedir());
const root = path.join(path.resolve(os.homedir(), codexHome), 'provider-switcher');

async function backend(request, signal) {
  await activeVault?.ready;
  const interpreter = await pythonRuntime.resolve(vscode.workspace.getConfiguration?.('codexSwitch')?.get('pythonPath') || '');
  signal?.throwIfAborted();
  return new Promise((resolve, reject) => {
    const child = spawn(interpreter, [path.join(__dirname, 'backend', 'bridge.py')], {
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'pipe'],
      cwd: os.homedir(),
      signal,
      env: { ...process.env, ...(activeVault?.connection ? { CODEX_SWITCH_VAULT: activeVault.connection } : {}) },
    });
    let stdout = '';
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error('The operation took too long. Please try again.'));
    }, 65000);
    child.stdout.on('data', chunk => {
      stdout += chunk;
      if (stdout.length > 4_000_000) child.kill();
    });
    // Never log process output or the request: it may contain credentials.
    child.stderr.resume();
    child.stdin.on('error', () => {});
    child.on('error', () => {
      clearTimeout(timer);
      reject(new Error('The local Codex connector could not start.'));
    });
    child.on('close', () => {
      clearTimeout(timer);
      try {
        const result = JSON.parse(stdout);
        if (!result.ok) throw Object.assign(new Error(result.error), { code: result.code });
        resolve(result.data);
      } catch (error) {
        reject(Object.assign(new Error(error instanceof SyntaxError ? 'The local Codex configuration could not be read.' : error.message), { code: error.code }));
      }
    });
    child.stdin.end(JSON.stringify(request));
  });
}

class Selector {
  constructor(context, runtime) {
    this.context = context;
    this.runtime = runtime;
    this.busy = false;
    this.layoutRevision = 0;
    this.layoutUpdate = Promise.resolve();
    this.activeProvider = null;
    this.viewVisible = false;
    this.statusRevision = 0;
    this.statusRequests = 0;
    this.startupAttempts = 0;
    context.subscriptions.push({ dispose: () => {
      this.disposed = true;
      clearTimeout(this.startupTimer);
    } });
    this.chatgpt = { loading: true };
    const savedAlerts = context.globalState.get(BALANCE_ALERT_KEY, {});
    this.balanceAlerts = Object.fromEntries(DEFINITIONS.map(p => [p.id, { threshold: balanceAlerts.threshold(savedAlerts?.[p.id]?.threshold) }]));
    this.alertTracker = new balanceAlerts.Tracker();
    if (vscode.window.createStatusBarItem) {
      this.usage = new UsageService({ demanded: id => this.canLoad(id) || this.activeProvider === id,
        load: async (id, signal) => {
          if (id !== 'openai') return DEFINITIONS.find(p => p.id === id)?.usage
            ? runtime.request({ action: 'api', provider: id, operation: 'usage' }, signal)
            : { balance: null, reason: 'Remaining usage is not available with this provider credential.' };
          const account = await codexAccount.readAccount(codexAccount.executable(vscode), { signal });
          const windows = account.windows || [{ ...account.fiveHour, durationMins: 300 }, { ...account.weekly, durationMins: 10080 }];
          return { account, balance: account.configured ? { windows } : null, reason: 'ChatGPT usage is unavailable.' };
        }, changed: id => this.usageChanged(id) });
      this.statusBar = new UsageStatus(vscode, PROVIDERS, id => this.balanceAlerts[id]?.threshold || 0);
      const poll = setInterval(() => { if (!this.viewVisible) void this.update(); }, 60000);
      const clock = setInterval(() => this.renderUsage(), 30000);
      poll.unref?.(); clock.unref?.();
      context.subscriptions.push(this.statusBar, { dispose: () => { clearInterval(poll); clearInterval(clock); this.usage.dispose(); } });
    }
    this.api = new ApiSessions({ definitions: DEFINITIONS, request: runtime.request,
      visible: id => this.canLoad(id), post: value => this.post(value),
      input: options => this.input(options),
      apply: work => this.applyProvider(work),
      alerts: (id, balance) => this.checkBalance(id, balance),
      balance: this.usage ? async (id, signal, manual) => {
        const reading = await this.usage.read(id, manual); signal?.throwIfAborted(); return reading?.balance || null;
      } : undefined,
      invalidate: id => this.invalidateUsage(id) });
  }
  invalidateUsage(id) {
    this.alertTracker.reset(id);
    const state = this.api?.sessions.get(id); if (state) state.balance = null;
    this.usage?.invalidate(id);
  }
  renderUsage(now = Date.now(), publishClock = true) {
    if (this.disposed || !this.statusBar) return;
    this.usageNow = now;
    const reading = this.refreshUsage?.provider === this.activeProvider
      ? this.refreshUsage.reading : this.usage?.get(this.activeProvider);
    this.statusBar.render(this.activeProvider, reading, now);
    if (this.viewVisible && publishClock) void this.post({ type: 'usageClock' });
  }
  usageChanged(id) {
    const reading = this.usage.get(id);
    if (id === 'openai' && reading) {
      this.chatgpt = reading.account ? { ...reading.account, loading: false, stale: reading.status !== 'ready' }
        : { ...this.chatgpt, loading: false, stale: true };
      void this.post({ type: 'chatgpt', account: this.chatgpt });
    } else if (reading && this.api) {
      const state = this.api.sessions.get(id);
      if (state) { state.balance = reading.balance; if (reading.balance) this.checkBalance(id, reading.balance); }
      if (!this.api.pending.has(id)) void this.api.publish(id);
    }
    this.renderUsage();
  }
  canLoad(id) { return this.viewVisible && this.providerLayout().some(p => p.id === id && p.visible); }
  input({ allowRemove, ...options }) {
    if (!allowRemove) return vscode.window.showInputBox(options);
    return new Promise(resolve => {
      const box = vscode.window.createInputBox();
      Object.assign(box, options);
      const remove = { iconPath: new vscode.ThemeIcon('trash'), tooltip: 'Remove API key' };
      box.buttons = [remove];
      let settled = false;
      const listeners = [];
      const finish = value => {
        if (settled) return;
        settled = true;
        for (const listener of listeners) listener.dispose();
        box.value = ''; box.hide(); box.dispose();
        resolve(value);
      };
      listeners.push(box.onDidAccept(() => finish(box.value)),
        box.onDidTriggerButton(button => { if (button === remove) finish({ remove: true }); }),
        box.onDidHide(() => finish(undefined)));
      box.show();
    });
  }
  post(value) {
    if (this.disposed) return Promise.resolve();
    // Polling publishes one completed snapshot, never intermediate loading data.
    if (this.refreshMessages && ['state', 'apiState', 'chatgpt'].includes(value.type)) {
      this.refreshMessages.set(`${value.type}:${value.provider || ''}`, value);
      return Promise.resolve();
    }
    return this.view?.webview.postMessage({ ...value, usageNow: this.usageNow });
  }
  reconcilePolling() {
    if (this.viewVisible && this.providerLayout().some(p => p.visible)) {
      if (!this.refreshTimer) this.refreshTimer = setInterval(() => this.syncAll(false), 60000);
    } else { clearInterval(this.refreshTimer); this.refreshTimer = null; }
  }
  resolveWebviewView(view) {
    this.view = view;
    this.viewVisible = view.visible !== false;
    const media = vscode.Uri.joinPath(this.context.extensionUri, 'media');
    view.webview.options = { enableScripts: true, localResourceRoots: [media] };
    const nonce = crypto.randomBytes(24).toString('base64');
    let html = fs.readFileSync(path.join(this.context.extensionPath, 'media', 'index.html'), 'utf8');
    const replacements = { '{{NONCE}}': nonce, '{{CSP}}': view.webview.cspSource };
    for (const [name, file] of Object.entries({ STYLE: 'style.css', SCRIPT: 'view.js', API_SCRIPT: 'api-view.js', ALERT_SCRIPT: 'balance-alerts.js', METRICS_SCRIPT: 'usage-metrics.js', CHATGPT_ICON: 'providers/openai.svg', DEEPSEEK_ICON: 'providers/deepseek.svg' })) {
      replacements[`{{${name}}}`] = view.webview.asWebviewUri(vscode.Uri.joinPath(media, ...file.split('/'))).toString();
    }
    for (const [key, value] of Object.entries(replacements)) html = html.split(key).join(value);
    view.webview.html = html;
    this.context.subscriptions.push(view.webview.onDidReceiveMessage(m => this.run(m)),
      view.onDidChangeVisibility(() => {
        this.viewVisible = view.visible;
        if (this.viewVisible) void this.ready();
        else { this.api.reconcile(); this.stopAccountPolling(); this.reconcilePolling(); this.usage?.reconcile(); }
      }), { dispose: () => { this.viewVisible = false; this.api.dispose(); this.stopAccountPolling(); this.reconcilePolling(); } });
    if (view.onDidDispose) this.context.subscriptions.push(view.onDidDispose(() => {
      this.viewVisible = false; this.api.dispose(); this.stopAccountPolling(); this.reconcilePolling(); this.usage?.reconcile();
    }));
  }
  async update(busy = this.busy) {
    if (this.disposed) return;
    const revision = ++this.statusRevision;
    this.statusRequests++;
    try {
      const local = await this.runtime.status();
      // Startup, receipt watchers and refreshes can finish out of order. An
      // earlier unconfirmed snapshot must not erase a later verified client.
      if (this.disposed || revision !== this.statusRevision) return;
      const previous = this.activeProvider;
      this.activeProvider = local.verified ? local.provider : null;
      if (this.activeProvider) clearTimeout(this.startupTimer);
      this.usage?.reconcile();
      this.renderUsage();
      if (this.activeProvider) void this.usage?.read(this.activeProvider,
        previous !== this.activeProvider && this.usage?.get(this.activeProvider)?.status === 'unavailable');
      this.selectedProvider = local.selectedProvider;
      const native = local.nativeSelection;
      if (native?.sequence && native.sequence !== this.nativeSequence) {
        const session = this.api.sessions.get(native.provider);
        const pending = this.api.pending.get(native.provider);
        if (pending) void pending.then(() => this.update());
        else if (session) {
          this.nativeSequence = native.sequence;
          Object.assign(session, { model: native.model, effort: native.effort, tested: null });
          await this.api.publish(native.provider);
        }
      }
      if (this.disposed || revision !== this.statusRevision) return;
      await this.post({ type: 'state', busy, state: { ...local,
        providers: PROVIDERS.map(p => ({ ...p, iconUri: p.icon && this.view ? this.view.webview.asWebviewUri(vscode.Uri.joinPath(this.context.extensionUri, 'media', 'providers', p.icon)).toString() : undefined })), providerLayout: this.providerLayout(), providerLayoutRevision: this.layoutRevision,
        chatgpt: this.chatgpt, balanceAlerts: this.balanceAlerts } });
      this.api.reconcile();
      this.reconcilePolling();
      if (!this.canLoad('openai')) this.stopAccountPolling();
    } catch {
      if (!this.disposed && revision === this.statusRevision) void vscode.window.showErrorMessage('The local Codex configuration could not be read.');
    } finally { this.statusRequests--; }
  }
  ready() {
    if (this.disposed) return Promise.resolve();
    if (this.readyRequest) return this.readyRequest;
    this.readyRequest = (async () => {
      await this.update();
      if (this.disposed) return;
      await Promise.allSettled([this.syncAccount(true), this.api.refreshAll(true),
        this.activeProvider ? this.usage?.read(this.activeProvider) : undefined]);
    })().finally(() => { this.readyRequest = null; });
    return this.readyRequest;
  }
  async start() {
    // Keep this outside activate's return promise: Codex may need activation to
    // finish before it starts its app-server. Wait for actual initial loads,
    // including the native usage item, before starting the recovery countdown.
    await this.runtime.prepared;
    await this.ready();
    this.scheduleStartupRefresh(5000);
  }
  scheduleStartupRefresh(delay) {
    clearTimeout(this.startupTimer);
    if (this.disposed || this.activeProvider || this.startupAttempts >= 2) return;
    this.startupTimer = setTimeout(() => this.refreshStartup(), delay);
    this.startupTimer.unref?.();
  }
  async refreshStartup() {
    if (this.disposed || this.activeProvider) return;
    // Do not race an initial load, manual refresh, credential prompt or model
    // change. Waiting for that work does not consume one of the two attempts.
    if (this.busy || this.readyRequest || this.statusRequests || this.accountRequest || this.api.pending.size || this.usage?.pending.size) {
      this.scheduleStartupRefresh(1000);
      return;
    }
    this.startupAttempts++;
    try {
      if (this.viewVisible) await this.syncAll();
      else {
        await this.update();
        if (!this.disposed && this.activeProvider) await this.usage?.read(this.activeProvider, true);
      }
    } finally { this.scheduleStartupRefresh(10000); }
  }
  stopAccountPolling() { this.accountAbort?.abort(); }
  syncAccount(manual = false) {
    if (!this.canLoad('openai')) return Promise.resolve();
    if (this.usage) return this.usage.read('openai', manual);
    if (this.accountRequest) return this.accountAbort?.signal.aborted ? this.accountRequest.then(() => this.syncAccount()) : this.accountRequest;
    this.accountAbort = new AbortController();
    const controller = this.accountAbort;
    this.accountRequest = (async () => {
      try {
        const account = await codexAccount.readAccount(codexAccount.executable(vscode), { signal: controller.signal });
        if (this.canLoad('openai') && !controller.signal.aborted) this.chatgpt = { ...account, loading: false, stale: false };
      } catch { if (this.canLoad('openai') && !controller.signal.aborted) this.chatgpt = { ...this.chatgpt, loading: false, stale: true }; }
      if (this.canLoad('openai') && !controller.signal.aborted) await this.post({ type: 'chatgpt', account: this.chatgpt });
    })().finally(() => { this.accountRequest = null; });
    return this.accountRequest;
  }
  checkBalance(id, balance) {
    if (!balance) { this.alertTracker.reset(id); return; }
    const warning = this.alertTracker.observe(id, balance, this.balanceAlerts[id].threshold);
    if (!warning) return;
    const name = DEFINITIONS.find(p => p.id === id).name;
    const remaining = warning.unit === '%' ? `${warning.value.toFixed(1)}%`
      : warning.unit === 'Credits' ? `${warning.value.toLocaleString('en-US')} Credits`
        : new Intl.NumberFormat('en-US', { style: 'currency', currency: warning.unit, currencyDisplay: 'code' }).format(warning.value);
    void vscode.window.showWarningMessage(warning.level === 'zero'
      ? `${name} ${warning.unit === '%' ? 'quota' : 'credits'} exhausted.`
      : `${name} ${warning.unit === '%' ? 'quota' : 'balance'} is low: ${remaining} remaining.`);
  }
  async applyProvider(work) {
    if (this.busy) return;
    this.busy = true;
    try { await work(); await this.runtime.reload(); }
    finally { this.busy = false; }
  }
  async syncAll(manual = true) {
    if (this.disposed || this.busy || !this.viewVisible) return;
    // Do not start a poll over startup or an explicit credential/model action.
    if (!manual && (this.accountRequest || this.api.pending.size)) return;
    this.busy = true;
    if (!manual) {
      this.refreshMessages = new Map();
      if (this.statusBar) this.refreshUsage = { provider: this.activeProvider, reading: this.usage?.get(this.activeProvider) };
    }
    try {
      await this.post({ type: 'syncLoading', loading: true, quiet: !manual });
      await this.update();
      await Promise.allSettled([this.syncAccount(manual), this.api.refreshAll(manual),
        this.activeProvider ? this.usage?.read(this.activeProvider, manual) : undefined]);
      // Provider management stays available; include any newly enabled provider.
      while (this.accountRequest || this.api.pending.size) {
        await Promise.allSettled([this.accountRequest, ...this.api.pending.values()]);
      }
    } finally {
      await this.update(false);
      const updates = this.refreshMessages ? [...this.refreshMessages.values()] : undefined;
      this.refreshMessages = null;
      if (this.refreshUsage) {
        this.refreshUsage = null;
        this.renderUsage(Date.now(), false);
      }
      this.busy = false;
      await this.post({ type: 'syncLoading', loading: false, updates });
    }
  }
  async run(message) {
    if (!message || typeof message.action !== 'string') return;
    if (message.action === 'ready') {
      this.statusBar?.setTimeZone(message.timeZone); this.renderUsage();
      await this.ready();
      // The first host snapshot can precede script readiness. Always replay it
      // to the ready webview, even when it joined a load already in progress.
      await this.update();
      return Promise.allSettled(DEFINITIONS.filter(p => this.canLoad(p.id)).map(p => this.api.publish(p.id)));
    }
    if (message.action === 'reloadWindow' && !this.busy) return this.runtime.reload();
    if (message.action === 'repairWindow' && !this.busy) return this.runtime.repair();
    if (message.action === 'saveProviderLayout') return this.saveProviderLayout(message.layout, message.revision);
    if (message.action === 'api') return this.busy ? undefined : this.api.run(message);
    if (message.action === 'saveBalanceAlert') {
      const id = message.provider;
      if (!DEFINITIONS.some(p => p.id === id) || !this.canLoad(id) || !Number.isFinite(Number(message.threshold))) return;
      const value = balanceAlerts.threshold(message.threshold);
      this.balanceAlerts[id] = { threshold: value };
      this.alertTracker.reset(id);
      this.alertTracker.observe(id, this.api.sessions.get(id).balance, value);
      await this.context.globalState.update(BALANCE_ALERT_KEY, this.balanceAlerts);
      await this.view?.webview.postMessage({ type: 'balanceAlerts', balanceAlerts: this.balanceAlerts });
      this.renderUsage();
      return;
    }
    if (message.action === 'syncAll') {
      return this.syncAll();
    }
    if (message.action === 'apply' && message.provider === 'openai' && !this.busy) {
      try { await this.applyProvider(() => this.runtime.request({ action: 'apply', provider: 'openai' })); }
      catch { void vscode.window.showErrorMessage('Could not restore the ChatGPT configuration.'); }
    }
  }

  providerLayout(activeProvider = this.activeProvider) {
    const saved = this.context.globalState.get(PROVIDER_LAYOUT_KEY, []);
    const known = new Set(PROVIDERS.map(provider => provider.id));
    const seen = new Set();
    const layout = [];
    if (Array.isArray(saved)) {
      for (const entry of saved) {
        if (!entry || !known.has(entry.id) || seen.has(entry.id)) continue;
        seen.add(entry.id);
        layout.push({ id: entry.id, visible: entry.visible !== false });
      }
    }
    for (const provider of PROVIDERS) {
      if (!seen.has(provider.id)) layout.push({ id: provider.id, visible: true });
    }
    for (const id of [activeProvider, this.selectedProvider]) {
      const active = layout.find(entry => entry.id === id);
      if (active) active.visible = true;
    }
    return layout;
  }

  async saveProviderLayout(value, revision) {
    if (!Array.isArray(value)) return;
    const known = new Set(PROVIDERS.map(provider => provider.id));
    const seen = new Set();
    const layout = [];
    for (const entry of value) {
      if (!entry || !known.has(entry.id) || seen.has(entry.id)) continue;
      seen.add(entry.id);
      layout.push({ id: entry.id, visible: Boolean(entry.visible) });
    }
    for (const provider of PROVIDERS) {
      if (!seen.has(provider.id)) layout.push({ id: provider.id, visible: true });
    }
    for (const id of [this.activeProvider, this.selectedProvider]) {
      const active = layout.find(entry => entry.id === id);
      if (active) active.visible = true;
    }
    const nextRevision = Number.isInteger(revision) ? revision : this.layoutRevision + 1;
    this.layoutUpdate = this.layoutUpdate.catch(() => {}).then(async () => {
      if (nextRevision < this.layoutRevision) return;
      this.layoutRevision = nextRevision;
      try {
        const previous = this.providerLayout();
        await this.context.globalState.update(PROVIDER_LAYOUT_KEY, layout);
        if (!this.canLoad('openai')) this.stopAccountPolling();
        this.api.reconcile();
        this.usage?.reconcile();
        await this.view?.webview.postMessage({
          type: 'providerLayout',
          layout,
          revision: nextRevision,
        });
        for (const entry of layout) {
          if (!entry.visible || previous.find(item => item.id === entry.id)?.visible) continue;
          if (entry.id === 'openai') void this.syncAccount();
          else void this.api.refresh(entry.id, true);
        }
      } catch (error) {
        await this.view?.webview.postMessage({
          type: 'providerLayoutError',
          layout: this.providerLayout(),
          revision: this.layoutRevision,
          message: error.message,
        });
      }
    });
    return this.layoutUpdate;
  }


}

let activeRuntime, activeVault;
function activate(context) {
  const previousVault = process.env.CODEX_SWITCH_VAULT;
  const vault = activeVault = new CredentialVault(context, DEFINITIONS, Boolean(vscode.env?.remoteName));
  void vault.ready.then(() => { if (vault.connection) process.env.CODEX_SWITCH_VAULT = vault.connection; });
  const runtime = new WorkspaceRuntime(vscode, context, backend, root);
  activeRuntime = runtime;
  runtime.prepared = (async () => {
    if (vault.enabled) {
      await vault.ready;
      await backend({ action: 'credentialMaintenance', mode: 'migrate' }).catch(() => {});
      await backend({ action: 'credentialMaintenance', mode: 'sync' }).catch(() => {});
    }
    await runtime.initialize();
  })();
  const selector = new Selector(context, runtime);
  let maintenance = Promise.resolve();
  if (vault.enabled) context.subscriptions.push(context.secrets.onDidChange(event => {
    const id = vault.provider(event.key);
    if (!id) return;
    selector.invalidateUsage(id);
    maintenance = maintenance.then(async () => {
      await runtime.prepared;
      if (!vscode.env.remoteName) await backend({ action: 'credentialMaintenance', mode: 'sync' }).catch(() => {});
      if (selector.canLoad(id)) await selector.api.refresh(id, true);
      else if (selector.activeProvider === id) await selector.usage?.read(id, true);
    }).catch(() => {});
  }));
  context.subscriptions.push({ dispose: () => {
    if (process.env.CODEX_SWITCH_VAULT === vault.connection) {
      if (previousVault === undefined) delete process.env.CODEX_SWITCH_VAULT;
      else process.env.CODEX_SWITCH_VAULT = previousVault;
    }
    // Live Codex clients keep their in-memory credential access until their
    // owning extension host exits. Fresh ordinary launches inherit no broker.
    if (!require('./recovery').hasClients(root)) void vault.close();
  } });
  context.subscriptions.push(vscode.window.registerWebviewViewProvider('codexSwitch.selector', selector));
  context.subscriptions.push(vscode.commands.registerCommand(
    'codexSwitch.open',
    () => vscode.commands.executeCommand('codexSwitch.selector.focus'),
  ));
  context.subscriptions.push(vscode.commands.registerCommand('codexSwitch.useBundledCodex', () => selector.busy ? undefined : runtime.repair()));
  context.subscriptions.push(vscode.window.registerUriHandler({
    handleUri: () => vscode.commands.executeCommand('codexSwitch.selector.focus'),
  }));
  let pending;
  const refresh = () => {
    clearTimeout(pending);
    pending = setTimeout(() => selector.update(), 200);
  };
  for (const [directory, pattern] of [[path.dirname(root), 'config.toml'],
    [root, `workspaces/${runtime.workspace}/*.json`], [root, `windows/${runtime.window}/runtime.json`]]) {
    const watcher = vscode.workspace.createFileSystemWatcher(new vscode.RelativePattern(directory, pattern));
    context.subscriptions.push(watcher, watcher.onDidChange(refresh), watcher.onDidCreate(refresh),
      watcher.onDidDelete?.(refresh) || { dispose() {} });
  }
  context.subscriptions.push({ dispose: () => clearTimeout(pending) });
  if (vscode.extensions?.onDidChange) context.subscriptions.push(vscode.extensions.onDidChange(() => {
    // New official versions receive the same optional adapter automatically.
    // Never restart another extension or a workbench as a side effect.
    try { require('./codex-adapter').install(vscode, context, root); } catch {}
  }));
  // VS Code waits for eager activation before onStartupFinished consumers.
  // Do not await opening a view here: that can recursively activate Codex.
  void selector.start();
  void runtime.prepared.then(() => runtime.openPendingChat());
  return runtime.prepared;
}

module.exports = { activate, deactivate: () => activeRuntime?.release() };
