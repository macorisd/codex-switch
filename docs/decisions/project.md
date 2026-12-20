# Project and delivery decisions

Source: explicit user instructions and initialization answers, 2026-11-07.

## Versions and plans

- Start from version **0.1.0**, matching the extension already installed before
  this repository was created. This baseline is not a claim of a published tag.
- Increment the **minor** version only when adding a new provider or making a
  substantial change to an existing provider. Use the skill's planning and
  approval workflow for those changes.
- All other changes and refinements are **patches without a PLAN**, including
  UI, model-list, packaging and repository adjustments. This project-specific
  classification overrides the skill's general definition of a minor change.
- Keep plans versioned in `docs/plans/`; preserve their history and approvals.
- Keep the extension manifest and release history consistent. Record actual
  publication status; do not describe a local build as a published release.
- No new provider is introduced by moving existing ChatGPT and DeepSeek support
  into this repository.

## Product and documentation

- The product is **codex-switch**, a VS Code extension accessible from the
  sidebar. Its UI is minimal and follows the editor's theme.
- Support convenient switching between an existing ChatGPT subscription and
  the supported API-key providers. Provider-specific history and tools can differ; switching
  requires the appropriate Codex client reload and a new conversation. After a
  successful **Switch to ChatGPT** or **Switch to DeepSeek** action, reload VS
  Code automatically without an additional confirmation prompt.
- **Switch to ChatGPT** must always select the official `openai` provider. If a
  saved snapshot contains another provider such as CC Switch's `custom`, or a
  DeepSeek model, recover the most recent valid ChatGPT values from Codex Switch
  configuration backups instead of restoring the incompatible snapshot.
- Follow microplanner's README structure: an SVG banner, a three-line product
  explanation, a provider/access table without an Available models column, **Install**, **Version
  History**, and a **Developer setup** disclosure. Use **Codex Switch** as the
  banner title and **Switch AI providers in Codex with a click. Without ever
  leaving VS Code.** as its subtitle. Treat the slogan as one continuous paragraph;
  wrap only for available space, never force a new paragraph between sentences.
  Source: user refinements, 2026-11-12.
- Document installation from the latest GitHub Release, plus local development,
  tests, packaging and runtime-state requirements in the developer disclosure.
- Keep a suitable `.gitignore` for source, tooling, packaging and local state.

## Workspace provider selection

Source: explicit multi-window bug report and requested behavior, 2026-11-14.

- Each workspace must independently select and persist its Codex provider across
  reopening. Selecting a provider in one workspace must not select it in another
  open window. Preserve the existing credentials and ChatGPT authentication.
- Codex Switch must not identify a provider as active in a window merely because
  that provider appears in the shared global configuration. A saved preference,
  the configuration applied to a client and the provider of an existing chat are
  distinct facts; do not represent one as confirmation of another. Unknown or
  unapplied state must be explicit rather than showing a false Current Setting.
- Existing conversations can retain their original provider. Preserve their
  history and make the new-conversation requirement clear when applying a
  workspace selection; never claim that changing a preference migrated a chat.
- Verification must cover simultaneous workspaces with different providers,
  switching in either without affecting the other, reopening and persistence,
  and consistency of the sidebar with the client state it actually verifies.
- The workspace-isolation investigation used terminal, tests and non-UI APIs.
- After extension preparation and the initial configuration/account/provider
  loads settle, allow 5 seconds for a verified provider. If still unconfirmed,
  refresh Codex Switch's state and usage automatically; if that completes
  without confirmation, wait 10 seconds and refresh once more. These are two
  bounded state refreshes, never workbench reloads or provider switches. Stop
  when confirmed or disposed, avoid overlapping startup/manual/provider work,
  and also recover the native usage item when the sidebar is closed. Retain
  explicit unknown state when confirmation cannot be obtained; never infer it
  from a saved selection. Source: recurring startup report, 2026-12-20.

Implementation approved in the 0.5.0 workspace-isolation PLAN, 2026-11-14:

- Launch the official Codex with per-window overrides, keeping CODEX_HOME and its
  authentication store. Bind its IDE app-server spawn within the owning extension
  host, preserving application settings across local and remote hosts. Preserve
  a pre-existing custom executable and offer
  explicit recovery to the bundled Codex when it is unavailable.
- Confirm the provider through a private config/read exchange with that exact
  app-server process. Bind receipts to workspace, activation nonce, configuration
  revision and a live process's OS creation identity. Unknown, dead, mismatched
  or unapplied state cannot display a blue active card or Current Setting.
  Confirmation must start from a successful initialize response; do not require
  the optional initialized notification, which the installed official IDE client
  does not send. Test launch-protocol changes against that actual extension as
  well as fixtures. Source: repeated unconfirmed-window regression, 2026-11-14.
- Current Configuration describes the verified default for new chats in this
  workspace, not the provider of an arbitrary visible historical conversation.
  Keep that distinction in documentation, without a permanent explanatory note
  in the panel. In the normal confirmed state, hide the note entirely and retain
  the original spacing; show notes only for actionable configuration problems.
  Source: explicit removal and spacing correction, 2026-11-14.
  After a successful switch, reload the
  window and open a new Codex chat without sending a message or deleting history.
- Persist model choices per workspace/provider. Credentials, catalogs and account
  metrics remain shared local resources; hidden providers still make no requests.
  Accepted model changes from Codex's native picker must update that workspace's
  saved model and the sidebar's Selected value, surviving reopening. Do not infer
  changes from a historical chat or persist failed requests or another provider's
  choices. Source: explicit native-picker synchronization request, 2026-11-14.
- Migrate only an old global provider block owned by this extension, preserving
  its backup, ChatGPT restore values and unrelated TOML. Subsequent switches must
  not write the shared global selection. Never use ignored project provider keys
  or copy authentication into separate workspace homes.

## Sidebar interface

Source: explicit user instructions, 2026-11-08.

- The view tab is titled **Codex Switch**. All visible interface copy is in
  English.
- Show only **Current Configuration** and **Provider**. Current Configuration
  names the active provider and its subtitle, such as **ChatGPT (Your Plan)** or
  **DeepSeek (API key)**, and never exposes a concrete model.
- Show ChatGPT with its detected plan subtitle (see ChatGPT Usage) and API
  providers with **API key**, except multi-provider services (currently
  OpenRouter), which use **Multi-provider API key** in the card, Current
  Configuration and Manage Providers. Respect visibility/order.
  Source: explicit subtitle refinement, 2026-11-15.
- Place each provider's recognizable logo in a compact rounded app-icon tile
  to the left of its name and subtitle, aligned as one header identity group.
  Bundle the logo assets locally, retain their attribution, and make the image
  decorative for screen readers because the adjacent name already labels it.
  Preserve identity alignment and narrow layouts.
  Source: explicit patch request, 2026-11-11.
  Use the available brand-color variants for provider logos, preserving their
  colors and gradients with a contrasting tile background. Source: user
  correction about monochrome logos, 2026-11-12.
- Highlight the active provider's card with a blue perimeter.
- Show provider cards in one column below a 550px webview width and two equal
  columns from 550px onward. Allow the content to grow to 960px in the wide
  layout, retain the managed order and visibility, and let a sole visible card
  span the full row. Do not impose a minimum width on the sidebar itself.
  In the two-column layout only, stretch cards in each row to the tallest
  card and put surplus space directly above each shorter card's final switch
  button, aligning the buttons while retaining their existing minimum gap.
  Below 550px, keep natural card heights and existing spacing.
  Source: explicit responsive-layout request, 2026-11-11.
- Multi-provider cards (currently OpenRouter) use the same responsive widths and
  managed order as other providers. Do not span the full row or backfill grid
  gaps specially for them. Source: explicit removal of the special width and
  its surrounding layout logic, 2026-11-15.
  Provide a combinable **Free models only** filter using
  the provider's verified free-model metadata/identifier rules. Never guess that
  an unknown price means free. Source: explicit refinements, 2026-11-12.
- In OpenRouter's model picker, show the readable provider/model name without
  appending the model ID in parentheses. Append a single **(free)** only when
  verified free-model metadata marks it free. Keep IDs as selection values and
  search targets. Other providers retain their existing model labels.
  Source: explicit refinement, 2026-11-13.
- Place one sync icon to the right of the active provider label in Current
  Configuration. Remove provider-specific balance sync icons. It refreshes
  configuration and all visible providers' account/credential status, catalog
  and usage/balance; keep catalog and connection actions available separately.
  Spin counter-clockwise until all refresh work settles, including failures.
- Preserve the existing initial extension-loading behavior. Subsequent periodic
  refreshes retain all displayed provider/account/configuration data and control
  appearance until every request settles, then publish the completed results
  together. Never flash Loading, hide sections or dim buttons during polling.
  Block conflicting actions without changing their appearance; keep independent
  browsing and provider management available. The global sync wheel is the only
  refresh indicator and spins counter-clockwise throughout the periodic refresh,
  including failures. Source: explicit refinement, 2026-11-13.
- A provider unchecked in Manage Providers must never load or refresh its data:
  skip initial, automatic and global/manual requests; stop its timers and cancel
  pending requests when hidden. Re-enabling it loads fresh data and resumes
  polling while the panel is visible. Shared local configuration metadata may
  be read to identify the active provider and enforce its mandatory visibility.
  Source: explicit sync and resource-saving instructions, 2026-11-11.
- ChatGPT shows account status and usage (see ChatGPT Usage), followed by
  **Switch to ChatGPT**, or disabled **Current Setting** when it is active.
- DeepSeek shows a red or green status circle with **Not configured** or
  **Configured**, a **Set API key** button, **Check connection**, and a
  **Switch to DeepSeek** button, or a disabled **Current Setting** button when
  it is active. Green **Configured** means the key has been validated, not only
  saved.
- **Check connection** is a discreet text link in its own action row below the
  credential status. Keep provider headers dedicated to logo, name and subtitle.
  Long names must not move credential controls into different rows.
  Source: full responsive-interface review requested on 2026-11-12, superseding
  the previous placement beside the API key subtitle.
- Place **API endpoint** to the right of **Check connection** in that action row,
  with feedback in its fixed result slot. Hide the endpoint action whenever the
  provider is not configured. Initial setup for providers with regional or
  plan-specific endpoints must remain possible through the native key setup.
  Source: explicit placement/visibility refinement, 2026-11-12.
- **Set API key** opens VS Code's native password dialog. The key is not entered,
  displayed or retained in the sidebar GUI.
- When a saved API key exists, its native password dialog offers a trash icon
  with the **Remove API key** tooltip. Removing it clears only that provider's
  secure credential and validation/balance state, then shows Not configured.
  Preserve provider selection/endpoint, other keys and ChatGPT authentication;
  cancelling the dialog leaves the saved key intact. Keep removal inside this
  dialog rather than adding a control to the provider card.
  Source: API-key management refinement, 2026-11-13.
- Model catalog and Available balance remain absent while DeepSeek has no
  validated API key. A new provider without a catalog endpoint may reveal its
  documented fallback models for an explicit validation test; switching stays
  disabled until credentials have been validated. Saving a key triggers validation automatically; only a
  successful validation reveals those sections. The provider switch button
  remains visible directly below the credential controls whether or not the key
  is configured, and becomes enabled only after successful validation.
- A failed API-key validation must release busy controls immediately and keep
  **Set API key** available for another attempt. Show that validation failure in
  the local connection feedback rather than waiting for a native notification
  to be dismissed.
- During initial loading or explicit credential actions, while a stored or newly
  entered API key is being read and validated, show
  **Loading...** with a neutral status indicator. Do not show a transient
  **Not configured** state before that check completes, and disable credential
  actions until it resolves to **Configured** or **Not configured**.
- **Update model catalog** and **Check connection** show green success or red
  error feedback next to the action that produced it. The feedback has no icon
  or emoji, remains visible for exactly 5 seconds, then disappears.
  Use plain colored text in a fixed result column beside each action, with no
  badge border, background or padding. Reserve the result column in the action
  row so feedback cannot move neighboring controls or alter card height. Keep
  empty/expired messages hidden. Source: full responsive-interface review,
  2026-11-12, refining the earlier empty-feedback correction.
- Give all cards the same header, spacing, control sizing and section alignment.
  Keep titles, model identifiers, errors and secondary controls contained at
  narrow widths. Model updates must retain picker scroll position and focus.
  Connection checks require a saved key and never report success for a missing
  key. Source: full responsive-interface review, 2026-11-12.
- A **Manage Providers** action next to the Provider heading opens the complete
  provider list, with an X control that closes the panel. Each provider is labeled
  as **Provider (subtitle)**, has a checkbox and controls to move it up or down;
  checking and unchecking update the Provider section immediately and reliably.
  Unchecked providers are absent from that section and checked providers appear
  in the managed order. Persist that selection and order across reloads. The
  active provider cannot be unchecked and must remain visible in Current
  Configuration and the Provider section; repair any persisted layout that hides
  it. Keep the provider section hidden until the persisted filter and order have
  been applied so a window reload never flashes the complete provider list.
  Checkbox and ordering actions must use the current layout after host
  acknowledgements and account/configuration refreshes. Verify repeated edits
  through the real webview/host message loop, including persistence and hidden
  request suppression. Source: reported visibility regression, 2026-11-12.
- Keep the sidebar compact. API-key providers expose searchable model selection
  inside their collapsed catalog; persist each provider's model. Do not include
  Reasoning controls in any provider card: users set reasoning in Codex's chat.
  Preserve capability metadata for Codex's native model controls.
  Source: explicit refinement, 2026-11-12, superseding sidebar effort selection.
- Providers with API-key credentials show the model catalog in a disclosure that
  is collapsed by default. Expanding it shows model selection and
  **Update model catalog**. The collapsed disclosure has a single bottom divider,
  never both top and bottom borders. The following Available balance section
  must not add a second top divider.
- Model lists shrink to the displayed options when fewer than six models remain,
  including after search/laboratory/free filtering. Keep a listbox for a single
  match, reserve one row for no matches, and omit a scrollbar when the options
  fit. At six or more options retain the existing 135px height and scrolling
  when needed. Source: explicit compact-selector request, 2026-11-15.

## API provider architecture

Source: explicit implementation request, 2026-11-12.

- Support ten provider cards: ChatGPT subscription, DeepSeek, OpenRouter,
  OpenAI API, Z.AI (GLM), Moonshot AI (Kimi), Alibaba Cloud (Qwen), xAI (Grok),
  MiniMax and Xiaomi MiMo. ChatGPT authentication remains a separate case.
- Share declarative definitions, encrypted credential storage, lifecycle,
  model discovery, validation, selection, switching and card rendering across
  API providers. Preserve the existing DeepSeek key and ChatGPT restore path.
- Connect directly using native OpenAI Responses endpoints. Never introduce
  local protocol converters or proxies for Anthropic or Google models.
- Discover catalogs and capabilities from official APIs where available;
  documented model-specific overrides and bounded fallbacks cover missing
  metadata. Do not label catalog discovery as a successful inference test.
- OpenRouter remains one provider with search and laboratory filtering. Filter
  out models without text output and tool support. Explain remaining tool and
  reasoning compatibility limits and provide an explicit model test.
- Show only reliable published balance/usage metrics; hide unsupported metrics.
  Ordinary keys must not require organization-admin billing credentials.
- Tests use mocked APIs because the user has no keys for the eight new services.
  Record official sources and distinguish documentation, mocks and real-key
  verification. Never claim actual inference was verified without executing it.

## ChatGPT Usage

Source: user request and approved 0.3.0 PLAN, 2026-11-11.

- Read the existing Codex ChatGPT account without changing sign-in or the
  selected provider. Account configuration is independent of provider selection.
- Use **Your Free/Go/Plus/Pro/Business Plan** when identified, otherwise
  **Your Plan**, consistently in the card, Current Configuration and Manage
  Providers. Show **Loading...**, then **Configured** or **Not configured**
  with the corresponding neutral, green or red indicator. A request failure
  is not proof that no account exists; mark retained information as out of date.
- ChatGPT never shows a model catalog.
- Show remaining percentages in accessible usage bars for the windows actually
  reported, identifying them by duration rather than plan or response slot.
  Preserve the five-hour/weekly presentation when those windows exist; hide
  absent windows and render additional durations. Each includes an exact local
  reset date and time in the user's local time zone without a GMT/UTC suffix.
  Label countdowns **Resets in**; use hours and minutes for five-hour usage
  and days, hours and minutes (`xd xh xm`) for weekly usage. Source: explicit
  refinement and clarification, 2026-11-11.
- Omit every zero-valued countdown unit in both windows. When no complete
  minute remains, display **Resets in a few seconds. Blink and you'll miss it!**
  Source: explicit refinement, 2026-11-11.
- Color each ChatGPT remaining-usage fill by its actual percentage: 0–10%
  inclusive red, above 10% through 25% inclusive yellow, above 25% the existing
  theme blue. Keep accessible numeric values and apply these colors independently
  to ChatGPT and API quota windows (expanded by approved 0.6.0 plan).
- Overlay a thin current-time marker on each available ChatGPT usage bar. Its
  horizontal position is remaining time divided by the actual window duration
  (five hours or seven days), clamped to 0–100%: right at the start, left at
  reset. Update with the existing minute countdown without extra requests.
  Keep the marker visible; show its small **Now** label only while hovering the
  ChatGPT provider card (or focusing within it for keyboard users), without
  layout shifts. Keep labels inside the bar width, including both endpoints.
  Hide the marker if the reset time or remaining usage is unavailable; never
  invent a reset time. Source: explicit visual refinements, 2026-11-15.
- Show the available **Banked resets** count, without consuming resets.
- Missing fields are **Unavailable**, never assumed to be zero. Refresh when
  the panel opens and every 60 seconds while visible, without overlapping
  requests; stop inactive/hidden polling when the panel is closed. The verified
  active provider retains demand from its status-bar item, sharing the same
  reading. Update countdowns locally without additional requests.
- Keep tokens, email, account identifiers and unfiltered service responses
  outside the webview and logs. Preserve existing credentials and configuration.

## Provider usage status bar

Source: explicit study-and-plan request with Codex Usage screenshot, 2026-11-17.
Plan approved explicitly with "sí, implementa", 2026-11-17. Apply the following
rules with the approved 0.6.0 plan.

- Add a native status-bar indicator inspired by ganymede404's Codex Usage:
  provider icon (preferably a monochrome derivative of its logo) and remaining
  usage for the provider verified in that workspace. Preserve multi-window/SSH
  isolation and do not infer activation from saved preferences or a global file.
- For usage windows, match the reference's compact label, remaining percentage,
  reset countdown and separators. Show the windows actually available; do not
  assume every ChatGPT plan has both five-hour and weekly limits.
- For this status-bar window indicator, any remaining percentage <=10 is red,
  otherwise any <=25 is yellow, otherwise normal. Red takes precedence. Missing
  data is not zero. Keep the existing ChatGPT card's percentage rules.
- For money or native Credits, show the actual remaining amount/unit. Reuse the
  provider card's positive Balance alert threshold: yellow below it, red when
  exhausted. At threshold 0, keep the normal color even when exhausted.
- Study each integrated billing modality and its accessible API before coding.
  Do not fabricate balances, convert arbitrary credits to money, or confuse
  inference rate limits/key spending caps with account funds. Preserve existing
  credential permissions and the requirement that all behavior ships in VSIX.
- Use one shared metric service for sidebar and status bar. While the sidebar
  is closed, the verified active provider still has usage demand; poll only that
  provider every 60 seconds, deduplicate requests and update countdowns locally.
  Existing stop-when-hidden rules still apply to inactive/unchecked providers.
- Advance sidebar and status-bar reset countdowns from the same clock tick and
  timestamp, including when reopening the sidebar. A minute transition must not
  leave one surface showing 1m while the other shows 0m. Keep the existing
  countdown formats and update without additional service requests.
  Source: explicit screenshot correction, 2026-12-14.
- Render unavailable/stale readings as a neutral dash with an explanation;
  never invent a zero, a reset or a provider confirmation. Reject late readings
  after provider, endpoint or credential changes.
- Apply fixed percentage colors to API quota windows too (MiniMax/Z.AI),
  replacing threshold-based display colors for those windows. Monetary/native
  credit thresholds and opt-in notification crossings remain unchanged.
- Use native status-bar warning/error backgrounds and accessible theme text,
  a right-aligned item, compact reference format, useful tooltip and the existing
  open-selector command on click. Package monochrome glyphs derived from the
  bundled SVG logos as WOFF; no runtime downloads or Codex Usage dependency.
- Remote tooltips must not assume the server's timezone is the client's. Obtain
  the client zone from the sidebar's normal ready message. Until it is known,
  label absolute tooltip dates explicitly as UTC; relative countdowns remain
  correct and the sidebar formats its dates on the client as before.

## DeepSeek Usage

Source: approved PLAN for version 0.2.0, 2026-11-09.

- Providers with API-key credentials may show a minimal **Available balance**
  section. DeepSeek is the only provider in version 0.2.0.
- The section has no subtitle or secondary heading. The historical usage dashboard,
  period selector and spending chart are deferred until DeepSeek publishes an
  official usage API; the documented balance endpoint provides current balance
  only.
- Display DeepSeek's USD `total_balance` as dollars. Never present another
  currency as USD.
- Sync balance when the panel opens, when the global sync is pressed, and every 60
  seconds while the panel remains visible. Cancel polling when hidden or
  disposed and prevent overlapping requests.
- The global sync spinner rotates counter-clockwise while provider refreshes
  are active. It stops when all requests settle, independently of how long a
  native balance notification remains open.
- **Balance alert** is shared by every API-key provider and stores an independent
  threshold, default **0**. This new opt-in system replaces the legacy automatic
  DeepSeek threshold; old implicit settings do not activate it. Its bordered
  editor has an X close control and a 10 px gap before the switch button.
  Keep its copy concise: omit "Initial readings are silent"; silent startup is
  behavior, not explanatory UI copy. Source: explicit correction, 2026-11-12.
  Clamp negative input to 0 on blur. At 0, disable every notification and keep
  monetary/native-credit balances in the normal foreground, even when exhausted.
  Quota-window display colors use fixed 10/25 boundaries; their optional alert
  notifications still use the configured percentage threshold.
- With a positive threshold, balances at/above it use the normal foreground,
  positive balances below it are yellow, and exhausted balances are red.
  Use reported currency units or, for quota-only providers, the lowest reported
  remaining percentage. Never fabricate data for a provider without a reliable
  balance/quota API; explain that limitation in its alert editor.
- On each extension start, the first valid reading establishes a silent baseline
  per provider. Notify once on normal-to-low and low-to-exhausted transitions.
  A direct normal-to-exhausted transition produces only the exhausted warning.
  Never notify on unchanged states or recovery; recovery rearms subsequent
  downward transitions, including exhausted-to-low-to-exhausted. Threshold,
  currency/metric or credential changes establish a new silent baseline.
  Source for the shared opt-in transition rules: explicit user refinement,
  2026-11-12, superseding the earlier DeepSeek-only alert behavior.
- Balance notifications must not block completion of a balance sync. Showing a
  warning is fire-and-forget, and the manual update always clears its loading
  state in a cleanup path even if synchronization throws.
- Hide every webview scrollbar visually while preserving wheel, touch and
  keyboard scrolling. Put vertical scrolling on the `main` element, hide its
  native bar and prevent the root `html`/`body` from creating a second bar.

## Brand assets

Source: user-supplied logo and explicit instructions, 2026-11-07.

- Preserve the supplied purple rosette silhouette and its internal six-tooth
  gear when vectorizing the logo. Remove the white rounded-square backdrop.
- Reuse one vector geometry for the colored logo, README banner and sidebar
  icon; avoid redrawing or simplifying the icon into a different symbol.
- Start the README with an SVG banner in the same general composition as
  microplanner: logo on the left, product title and a short subtitle. Include
  only the title and subtitle; omit platform labels, badges and extra copy.
- The banner subtitle ends with a period and the title/subtitle block is
  optically centered vertically against the logo.
- Preserve the original banner logo scale/placement and typography when changing
  its decorative detail: logo at (74,70), scale .18; title Segoe UI/Arial 64px,
  weight 650, tracking -2px, at (282,141); subtitle 23px at (285,188), with 31px
  line spacing when wrapped. Keep the original text colors. Wrap the slogan
  before "Without", placing "Without ever leaving VS Code." on the second line
  of the same text element. Source: explicit banner refinement, 2026-11-15,
  superseding the prior wrap after "Without".
- Replace the right-hand crossing ribbons with the user's supplied pixel art
  (`image-pixelart.png`, supplied 2026-11-15). Blend it smoothly into the light
  background with a longer, gradual fade that softens its prominence while
  retaining the full left-inclusive framing and visible scene detail. Preserve
  the original logo, typography, placement and complete slogan. Keep the pixel
  art sharp and embed it in the SVG so the banner renders independently of local
  paths and external resources. The repository keeps the source image for the
  existing brand generator. This supersedes the previous switching motif and
  the initial fade and the subsequently too-prominent narrow fade rejected by
  the user on 2026-11-15.
- Use a transparent monochrome SVG for the VS Code Activity Bar, with the gear
  expressed as negative space. It replaces the original two-arrow symbol and
  follows the editor's icon color in both light and dark themes.

## Credentials and verification

Source for cross-platform compatibility: explicit user request, 2026-11-11.
Windows, macOS and Linux desktop use the same provider features. For legacy and
standalone desktop compatibility, preserve the Windows DPAPI format and existing
keys; use macOS Keychain and Linux Secret
Service directly, without requiring users to install Python keyring or configure
a virtual environment. Bundle the small Linux D-Bus client with the extension
and deploy it with the standalone auth helper. No runtime pip installation or
dependency downloads. Preserve existing service/account identities and fail
closed if the native secure store is unavailable; never use a plaintext fallback.
Allow the OS to present normal unlock/authorization dialogs when needed. An OS
without a functioning secure store cannot be silently treated as encrypted.
Keep the standalone Codex credential helper functional outside the extension
host. Source for automatic credential setup: explicit Mac failure report and
Windows/macOS/Linux usability requirement, 2026-11-12.
Use Python 3.11+, defaulting to python on Windows and python3 on macOS/Linux;
allow codexSwitch.pythonPath to select a compatible virtual environment.
Honor CODEX_HOME consistently. Run alongside the official Codex workspace
extension, locally for local folders and on the remote host for SSH/remote
folders. Read that host's account and credentials. This replaces the earlier
local-desktop-only assumption, corrected by the picasso SSH failure reported
on 2026-11-15. Keep ChatGPT authentication on its owning host.
Select an available Python 3.11+ automatically when the default command resolves
to an older interpreter, while respecting an explicit pythonPath setting.
CI must test real native credential stores,
provider behavior and packaging across the three OSes and x64/ARM64, with
minimum/current Python coverage. Report actual execution evidence separately
from platform detection tests; do not claim untested systems are verified.

Source: explicit shared-key choice after the picasso headless-vault failure,
2026-11-15. Share API keys across local/SSH workspaces of the same VS Code
profile using SecretStorage, encrypted on the client. Automatically migrate
existing native desktop keys on local activation without overwriting a newer
explicit key or resurrecting a deleted key. Keep local native encrypted copies
in sync for the standalone helper. Remote hosts obtain keys only in memory
through an authenticated, window-owned local IPC broker while VS Code is
connected; never persist API keys on the server. A remote standalone CLI without
that connection requires its own secure vault. Ship/deploy the broker and helper
in the VSIX. Preserve ChatGPT sign-in and independent workspace provider/model
choices. Report credential-storage failures distinctly from invalid API keys.

- Preserve the existing API key, ChatGPT sign-in and user configuration during
  migration. Credentials and local configuration backups remain outside Git.
- Keep DeepSeek credentials encrypted for the Windows user. Never put a key in
  settings, process arguments, logs, source or VSIX artifacts.
- Enter the DeepSeek API key through VS Code's native password dialog as refined
  on 2026-11-08. The sidebar only receives the configured/not-configured state;
  never send, prefill or retain the key in the webview.
- Never force `forced_login_method = "api"` to switch providers: this was
  observed to sign out an existing ChatGPT account during initial setup.
- **Do not use computer-use tools in this project**, including native Windows
  automation and browser computer-use integrations. Source: explicit user
  instruction, 2026-11-11. Use terminal, tests and supported non-UI APIs for
  development, installation and verification. This supersedes earlier directions
  to automate inspection of the VS Code sidebar.
  Exception: on 2026-11-12 the user explicitly authorized computer use for the
  current responsive-interface review. Scope it to this extension's interface
  and visual fixtures, with capture cleanup after the review. The default rule
  remains applicable to subsequent work without another authorization.
  The resumed review explicitly excludes Chrome and uses VS Code instead.
  Exception for the lifecycle implementation, 2026-11-14, permits Computer Use
  only where it materially improves verification, as explicitly authorized by
  the user. Prefer terminal and non-UI integration tests.
- Verify backend/configuration behavior and extension tests when code changes.
  For visible changes, report the automated checks and any pending user visual
  review separately; automated tests do not establish visual verification.
- Before delivering a PR, install the exact VSIX built from that PR's
  final source into the user's **current VS Code instance and active profile**.
  Verify the version actually loaded in that window through supported non-UI
  evidence when available; leave visual review to the user.
  Installing into the default CLI profile, inspecting an installation directory,
  or testing only in an isolated development host is not sufficient.
- Reload that actual window when needed so the user can inspect the proposed
  changes before merging. Preserve workspace, open editors, credentials and
  configuration. If an active agent connection prevents a safe reload, explain
  the concrete blocker and do not claim the installation is active until the
  current-window check is complete. If that check
  requires UI interaction, request the user's reload/review instead of using
  computer use.
- Always publish the implementation branch and open a real PR in the same
  delivery. A pending reload, current-window check or user visual review must
  never prevent PR creation: open a normal PR, never a draft, record remaining
  checks in the PLAN and report them honestly. The user tests and merges when
  satisfied, or requests fixes in the same PR while it remains open. If it is
  closed, start a new branch and PR from current main. Do not ask whether to
  create the PR. Source: explicit corrections, 2026-11-11, superseding the
  earlier requirement to defer PR creation and the proposed draft workaround.
- This current-window installation requirement was explicitly added by the user
  on 2026-11-07 after a CLI installation left the current window stale. It applies
  to every future codex-switch PR and update.
- This is a VS Code extension project. microplanner's Flutter, Windows release
  bundle and physical Android verification rules do not apply here.

## Installable behavior and clean-install audit

Source: explicit mandatory user instruction, 2026-11-14.

- Every delivered feature and fix must be reproducible from the distributed
  VSIX and its automatic installation/activation paths. A repair performed only
  on the developer's computer, installed extension directory, credentials store
  or runtime directory is not a delivered fix.
- Any required generated helper, migration, setting or runtime file must be
  shipped or created automatically by code inside that exact VSIX. Never rely
  on development scripts, repository files, pre-populated caches, an earlier
  installation or undocumented machine-specific setup.
- Distinguish artifact completeness from external prerequisites (VS Code, Codex,
  runtimes, OS vaults, accounts, keys and service availability). State those
  prerequisites and tested limits; do not promise universal or perfect behavior
  merely because source and installed files match or CI passes.
- Verify clean installation using the packaged artifact, isolated settings and
  empty extension/runtime state, and audit every feature against that path.
- In the requested audit, report irregularities and explain feasibility before
  implementing functional fixes. Recording this decision and audit evidence is
  authorized; finding a problem does not authorize implementing its solution.

## Disable and uninstall recovery

Source: lifecycle proposal approved explicitly by the user, 2026-11-14.

- Disabling Codex Switch globally or in a workspace, uninstalling it, restarting
  or updating VS Code must leave ordinary Codex usable. Retain a previous custom
  CLI choice and subsequent user edits. Restore only settings still owned by
  Codex Switch. Preserve credentials, sign-in, conversations and saved workspace
  choices.
- Register each activation synchronously before asynchronous setup. An owned
  activation that is preparing or has failed must never silently substitute a
  different provider. An invocation without an owning activation delegates to
  ordinary Codex after a bounded startup wait for its own activation claim.
  Opening or restoring a workspace must never automatically reload the window.
  Resolve startup ordering in the launcher and publish the provisional claim
  before subprocesses or asynchronous setup. A client that starts unbound stays
  explicitly unconfirmed unless the exact live child can be verified through
  the attachment described below; otherwise retain the explicit reload action.
  Source: reported infinite workspace-startup reload loop, 2026-11-15.
- An optional startup adapter must await Codex Switch before activating the
  original Codex module, even when restored views activate first after an
  extension-host restart. Generate a small separate entry file beside the
  installed official extension and conditionally point only its manifest main
  field to that entry. Preserve the official source and binaries byte-for-byte.
  When Switch is disabled, uninstalled, unavailable or fails activation, delegate straight to
  the original module without requiring Switch files, Python or runtime state.
  Restore only the still-owned manifest field on uninstall and retain the tiny
  inert entry for stale scan caches; preserve newer adapters and unrelated edits.
  Deploy and maintain it automatically from the VSIX on both local/remote hosts.
  Never set a shared launcher path/command that is absent on another server.
  Source: repeated cold-start failure with restored local/SSH views, 2026-11-16.
- Attach the per-window launcher to the official IDE app-server spawn in its own
  extension host. Match the IDE origin marker and app-server arguments, delegate
  unrelated spawns unchanged and restore the hook on deactivation. Keep all
  bridge/bootstrap code in the VSIX. This replaces changing the application-wide
  executable setting, which cannot represent local Windows and remote Linux
  paths simultaneously. Retire a legacy owned selector with its owning host's
  saved original setting. A remote activation may read the client's recovery
  metadata through VS Code's client file service, then conditionally restore
  only that still-owned application setting. Never substitute server snapshots
  for desktop settings or read/copy authentication. If the client snapshot is
  unavailable, retain the setting and explain the required local activation.
  Preserve custom executable choices.
  A retained independent cleanup monitor retires final owned model writes after
  the last owner and client exit, including forced shutdown. It must not require
  an installed extension, Python or a later managed executable invocation.
  An unavailable OS creation-identity lookup must retain live ownership and
  locks until verified, rather than authorize cleanup. It never confirms a client.
- On Windows, query process creation identity through the native Windows API,
  without starting PowerShell. Generate/cache the small helper automatically
  using the same installed .NET Framework compiler as the launcher, and retain
  its source with standalone recovery so disable/uninstall needs neither Python
  nor the removed extension. Use bounded retries for transient query failures;
  invalid, inaccessible, exited or still-unknown processes never confirm a client.
  Verify the owning parent through a native process snapshot as well, and
  recheck creation identity after that snapshot to reject a reused/exited PID.
  Test cold creation, missing cache, transient timeouts, permanent failures and
  PID/start identity compatibility. Source: preventive fix approved, 2026-12-20.
- The retained launcher and recovery code must work without Python and without
  the removed extension directory. Resolve the current official Codex binary
  from the invoking official extension's PATH, avoiding a pinned extension version.
- Restore the previous executable setting when the last owning activation
  releases it, using the VS Code configuration API and conditional JSONC-file
  recovery if shutdown has already closed that API. Keep shared launchers usable
  for other windows and profiles. The official uninstall hook provides final
  conditional settings cleanup. Keep the small runtime fallback available for
  outstanding references, including an interrupted shutdown.
  If a launched client is still alive during deactivation, retain recovery until
  an ordinary startup can retire its final in-flight model writes and restore
  the executable setting.
- If a client started before the initial upgrade installed the startup adapter,
  attach only to the exact live IDE child of that extension host. Confirm it
  through its own private config/read response and OS process identity, never
  infer it from a separate account process. Preserve its byte stream and observe
  acknowledged model changes. A genuinely unapplied saved provider still needs
  the explicit reload action; never hide that mismatch or reload automatically.
- Verification must restore the official view without manually activating Codex
  Switch first, force the official-first order, restart the extension host and
  cover folderless windows, saved API providers, concurrent local/SSH hosts,
  native model selection and disabled/uninstalled ordinary startup.
- Track only the model-setting edits made through API-provider clients. Restore
  incompatible shared defaults conditionally, preserving later user changes and
  unrelated TOML. Never restore an entire old configuration file.
  On upgrade from 0.5.0, matching accepted native-model records and their saved
  window bindings can establish ownership of a still-matching shared API model.
  Use the saved ChatGPT snapshot for that conditional recovery.
- Ship all lifecycle code and its dependencies in the VSIX and deploy recovery
  files automatically. Verify installed-artifact activation, disable, reopen,
  uninstall, multiple owners, custom executable and interrupted setup behavior.
- For this implementation the user permits Computer Use only where it adds
  value. Terminal and non-UI integration tests remain the preferred approach.

## Release artifacts

Source: explicit user request, 2026-11-07.

- Every GitHub version release must provide the corresponding installable VSIX.
  Package the source at its immutable version tag and verify that the manifest
  version matches the tag before publication.
- After successful artifact publication, automatically hyperlink the matching
  version in the README history table to its GitHub Release. Preserve the
  banner, provider table, descriptions and other version rows.
- Release publication must be repeatable without replacing different existing
  artifacts or moving tags. An existing tag without a Release must be
  recoverable through a manual workflow dispatch.
