// Applies the MOSS Editor overlay to upstream's product.json.
// Usage: node scripts/apply-product.mjs <path to the upstream checkout>
// Written against microsoft/vscode 1.150.0. Every upstream key is decided below, with a reason.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = process.argv[2];
if (!root) { console.error('usage: apply-product.mjs <vscode dir>'); process.exit(2); }
const file = join(root, 'product.json');
const p = JSON.parse(readFileSync(file, 'utf8'));

const REPO = 'https://github.com/waifucave/moss-editor';

// Keys removed. Reason per key:
const drop = {
  agentsTelemetryAppName: 'Microsoft agents telemetry name; no telemetry here',
  trustedExtensionAuthAccess: 'lets Copilot Chat use GitHub / Microsoft sign-in silently; no Copilot',
  voiceWsUrl: 'Microsoft voice service endpoint',
  serverLicensePrompt: 'the licence prompt of the server start-up; MOSS Editor shows none',
  serverGreeting: 'upstream value is empty; removed so nothing is printed at start-up',
  serverLicense: 'upstream value is empty; removed with the prompt',
  webviewContentExternalBaseUrlTemplate: 'points at a Microsoft CDN; webviews are served by the server itself (patches/0001)',
};
for (const k of Object.keys(drop)) delete p[k];

// Keys set. Reason per key:
Object.assign(p, {
  nameShort: 'MOSS Editor',                 // the product's name
  nameLong: 'MOSS Editor',
  applicationName: 'moss-editor',           // CLI / binary name
  dataFolderName: '.moss-editor',           // own data folder, never shares with Code - OSS
  sharedDataFolderName: '.moss-editor-shared',
  serverApplicationName: 'moss-editor-server',
  serverDataFolderName: '.moss-editor-server',
  tunnelApplicationName: 'moss-editor-tunnel',
  urlProtocol: 'moss-editor',
  licenseName: 'MIT',                       // unchanged: Code - OSS is MIT
  licenseUrl: `${REPO}/blob/main/LICENSE`,
  serverLicenseUrl: `${REPO}/blob/main/LICENSE`,
  licenseFileName: 'LICENSE.txt',           // unchanged: packaging expects this file name
  reportIssueUrl: `${REPO}/issues/new`,
  // Platform identities (own ids so an install never collides with Code - OSS).
  darwinBundleIdentifier: 'com.waifucave.moss-editor',
  darwinProfileUUID: '0D06824B-C8E4-42D4-BA79-114CDF4407ED',
  darwinProfilePayloadUUID: '0262D0DA-4DE0-4FBC-9D29-978A28CD43E1',
  linuxDesktopName: 'com.waifucave.MossEditor',
  linuxIconName: 'moss-editor',
  win32MutexName: 'mosseditor',
  win32DirName: 'MOSS Editor',
  win32NameVersion: 'MOSS Editor',
  win32RegValueName: 'MOSSEditor',
  win32AppUserModelId: 'com.waifucave.MossEditor',
  win32ShellNameShort: 'MOSS &Editor',
  win32TunnelServiceMutex: 'mosseditor-tunnelservice',
  win32TunnelMutex: 'mosseditor-tunnel',
  // Inno Setup ids keep upstream's escaped '{{' form.
  win32x64AppId: '{{AF4E4258-27DF-4C6F-B144-3E9DA2E5995D}',
  win32arm64AppId: '{{74F874B7-9D59-4EB5-B75C-2B1D7E8EAD85}',
  win32x64UserAppId: '{{580286CE-E349-4238-B4DC-F7DE9200357C}',
  win32arm64UserAppId: '{{1BDCA411-BC6E-41E1-9202-52B64F5C9267}',
  // Extensions come from Open VSX (the keys VSCodium sets, plus the 1.150 resource and extension URL templates).
  extensionsGallery: {
    serviceUrl: 'https://open-vsx.org/vscode/gallery',
    itemUrl: 'https://open-vsx.org/vscode/item',
    extensionUrlTemplate: 'https://open-vsx.org/vscode/gallery/{publisher}/{name}/latest',
    resourceUrlTemplate: 'https://open-vsx.org/vscode/unpkg/{publisher}/{name}/{version}/{path}',
    controlUrl: 'https://raw.githubusercontent.com/EclipseFdn/publish-extensions/refs/heads/master/extension-control/extensions.json', // Open VSX's list of blocked (known-malicious) extensions
    nlsBaseUrl: '',
  },
  linkProtectionTrustedDomains: ['https://open-vsx.org'],
  builtInExtensionsEnabledWithAutoUpdates: [], // upstream lists only GitHub.copilot-chat; the server needs the key to be a list, so it is empty
  // Not removed, emptied: the workbench reads defaultChatAgent without a guard in many places (accounts, extension gallery, tools), so a missing key stops it at
  // start-up. Every value is empty; the provider ids are placeholders that match nothing. The AI features are switched off in the page config (patch 0006).
  defaultChatAgent: {
    "extensionId": "",
    "chatExtensionId": "",
    "chatExtensionOutputId": "",
    "chatExtensionOutputExtensionStateCommand": "",
    "documentationUrl": "",
    "termsStatementUrl": "",
    "privacyStatementUrl": "",
    "skusDocumentationUrl": "",
    "optimizeUsageDocumentationUrl": "",
    "publicCodeMatchesUrl": "",
    "managePlanUrl": "",
    "upgradePlanUrl": "",
    "signUpUrl": "",
    "provider": {
      "default": {
        "id": "none-default",
        "name": ""
      },
      "enterprise": {
        "id": "none-enterprise",
        "name": ""
      },
      "google": {
        "id": "none-google",
        "name": ""
      },
      "apple": {
        "id": "none-apple",
        "name": ""
      },
      "microsoft": {
        "id": "none-microsoft",
        "name": ""
      }
    },
    "providerExtensionId": "",
    "providerUriSetting": "",
    "providerScopes": [
      []
    ],
    "entitlementUrl": "",
    "entitlementSignupLimitedUrl": "",
    "chatQuotaExceededContext": "",
    "completionsQuotaExceededContext": "",
    "walkthroughCommand": "",
    "completionsMenuCommand": "",
    "chatRefreshTokenCommand": "",
    "generateCommitMessageCommand": "",
    "resolveMergeConflictsCommand": "",
    "completionsAdvancedSetting": "",
    "completionsEnablementSetting": "",
    "nextEditSuggestionsSetting": "",
    "tokenEntitlementUrl": "",
    "mcpRegistryDataUrl": "",
    "mcpConnectorsUrl": "",
    "managedSettingsUrl": ""
  },
  // Telemetry off: no instrumentation key exists in this product, and the flag is explicit.
  enableTelemetry: false,
});

// Kept as upstream has them (reason):
//  builtInExtensions            the three MIT ms-vscode extensions (js-debug, its companion, profile table)
//  nodejsArtifactFeed, electronArtifactFeed   empty strings, build-time only
//  onboardingThemes             the themes ship in the product
//  sessionsWindowAllowedExtensions   empty list
// onboardingKeymaps: kept, with the "VS Code" label of the default entry made neutral.
p.onboardingKeymaps = (p.onboardingKeymaps ?? []).map(k => k.id === 'vscode' ? { ...k, label: 'Default' } : k);

writeFileSync(file, JSON.stringify(p, null, '\t') + '\n');
console.log('product.json: overlay applied; keys:', Object.keys(p).length);
