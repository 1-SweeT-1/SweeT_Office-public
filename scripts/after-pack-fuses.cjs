const path = require('path');
const { flipFuses, FuseVersion, FuseV1Options } = require('@electron/fuses');

/**
 * electron-builder afterPack hook that applies Electron security fuses
 * to the packaged executable before installer/portable bundling.
 */
exports.default = async function afterPack(context) {
  const ext = context.electronPlatformName === 'win32'
    ? '.exe'
    : context.electronPlatformName === 'darwin'
      ? '.app'
      : '';

  const exeName = context.packager.appInfo.productFilename + ext;
  const targetPath = context.electronPlatformName === 'darwin'
    ? path.join(context.appOutDir, exeName)
    : path.join(context.appOutDir, exeName);

  const fuseConfig = {
    version: FuseVersion.V1,
    resetAdHocDarwinSignature: context.electronPlatformName === 'darwin',
    [FuseV1Options.RunAsNode]: false,
    [FuseV1Options.EnableCookieEncryption]: true,
    [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false,
    [FuseV1Options.EnableNodeCliInspectArguments]: false,
    [FuseV1Options.EnableEmbeddedAsarIntegrityValidation]: true,
    [FuseV1Options.OnlyLoadAppFromAsar]: true,
    [FuseV1Options.LoadBrowserProcessSpecificV8Snapshot]: false,
    [FuseV1Options.GrantFileProtocolExtraPrivileges]: false,
    [FuseV1Options.WasmTrapHandlers]: true,
  };

  for (let attempt = 1; attempt <= 8; attempt += 1) {
    try {
      await flipFuses(targetPath, fuseConfig);
      return;
    } catch (error) {
      const code = error && typeof error === 'object' ? error.code : undefined;
      if ((code === 'EBUSY' || code === 'EPERM') && attempt < 8) {
        await new Promise((resolve) => setTimeout(resolve, 500));
        continue;
      }
      throw error;
    }
  }
};
