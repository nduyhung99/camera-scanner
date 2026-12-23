const fs = require('node:fs/promises');
const path = require('node:path');
const { AndroidConfig, IOSConfig, withAndroidManifest, withDangerousMod, withXcodeProject } = require('expo/config-plugins');
const variants = require('../assets/launcher/colors.json');

const defaultIcon = variants[0];
const alternates = variants.slice(1);
const iconName = (id) => `CameraScannerIcon${id}`;
const resourceName = (id) => `camera_scanner_${id.toLowerCase()}`;
const darkInk = new Set(['Sky', 'Lime']);
const launcherAction = 'android.intent.action.MAIN';
const launcherCategory = 'android.intent.category.LAUNCHER';

function isLauncher(filter) {
  return filter.action?.some((entry) => entry.$['android:name'] === launcherAction) &&
    filter.category?.some((entry) => entry.$['android:name'] === launcherCategory);
}

function withLauncherAliases(config) {
  return withAndroidManifest(config, (mod) => {
    const application = AndroidConfig.Manifest.getMainApplicationOrThrow(mod.modResults);
    const main = AndroidConfig.Manifest.getMainActivityOrThrow(mod.modResults);
    main['intent-filter'] = main['intent-filter']?.filter((filter) => !isLauncher(filter)) ?? [];
    const existing = application['activity-alias'] ?? [];
    const managed = new Set(variants.map(({ id }) => `.${iconName(id)}`));
    application['activity-alias'] = [
      ...existing.filter(({ $ }) => !managed.has($['android:name'])),
      ...variants.map(({ id }) => ({
        $: {
          'android:name': `.${iconName(id)}`,
          'android:targetActivity': main.$['android:name'],
          'android:enabled': String(id === defaultIcon.id),
          'android:exported': 'true',
          'android:icon': id === defaultIcon.id ? '@mipmap/ic_launcher' : `@mipmap/${resourceName(id)}`,
        },
        'intent-filter': [{ action: [{ $: { 'android:name': launcherAction } }],
          category: [{ $: { 'android:name': launcherCategory } }] }],
      })),
    ];
    return mod;
  });
}

function withAndroidIcons(config) {
  return withDangerousMod(config, ['android', async (mod) => {
    const { projectRoot, platformProjectRoot } = mod.modRequest;
    const assets = path.join(projectRoot, 'assets', 'launcher');
    const resources = path.join(platformProjectRoot, 'app', 'src', 'main', 'res');
    const drawable = path.join(resources, 'drawable-nodpi');
    const mipmap = path.join(resources, 'mipmap-xxxhdpi');
    const adaptive = path.join(resources, 'mipmap-anydpi-v26');
    const values = path.join(resources, 'values');
    await Promise.all([drawable, mipmap, adaptive, values].map((dir) => fs.mkdir(dir, { recursive: true })));
    await fs.copyFile(path.join(assets, 'scan-mark.png'), path.join(drawable, 'camera_scanner_mark.png'));
    await fs.copyFile(path.join(assets, 'scan-mark-dark.png'), path.join(drawable, 'camera_scanner_mark_dark.png'));
    const backgrounds = alternates.map(({ id, color }) => `  <color name="${resourceName(id)}">${color}</color>`).join('\n');
    await fs.writeFile(path.join(values, 'camera_launcher_colors.xml'), `<resources>\n${backgrounds}\n</resources>\n`);
    for (const { id } of alternates) {
      const name = resourceName(id);
      await fs.copyFile(path.join(assets, `${id}-android.png`), path.join(mipmap, `${name}.png`));
      await fs.writeFile(path.join(adaptive, `${name}.xml`), `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
  <background android:drawable="@color/${name}" />
  <foreground android:drawable="@drawable/camera_scanner_mark${darkInk.has(id) ? '_dark' : ''}" />
</adaptive-icon>
`);
    }
    return mod;
  }]);
}

function withIosIcons(config) {
  config = withXcodeProject(config, (mod) => {
    const project = mod.modResults;
    const { getApplicationNativeTarget, getBuildConfigurationsForListId } = IOSConfig.XcodeUtils;
    const { target } = getApplicationNativeTarget({ project, projectName: mod.modRequest.projectName });
    const names = alternates.map(({ id }) => iconName(id)).join(' ');
    for (const [, configuration] of getBuildConfigurationsForListId(project, target.buildConfigurationList)) {
      configuration.buildSettings.ASSETCATALOG_COMPILER_ALTERNATE_APPICON_NAMES = `"${names}"`;
    }
    return mod;
  });
  return withDangerousMod(config, ['ios', async (mod) => {
    const { projectRoot, platformProjectRoot } = mod.modRequest;
    const project = IOSConfig.XcodeUtils.getProjectName(projectRoot);
    for (const { id } of alternates) {
      const folder = path.join(platformProjectRoot, project, 'Images.xcassets', `${iconName(id)}.appiconset`);
      await fs.mkdir(folder, { recursive: true });
      await fs.copyFile(path.join(projectRoot, 'assets', 'launcher', `${id}.png`), path.join(folder, 'Icon.png'));
      await fs.writeFile(path.join(folder, 'Contents.json'), JSON.stringify({
        images: [{ filename: 'Icon.png', idiom: 'universal', platform: 'ios', size: '1024x1024' }],
        info: { author: 'expo', version: 1 },
      }, null, 2));
    }
    return mod;
  }]);
}

module.exports = (config) => withIosIcons(withAndroidIcons(withLauncherAliases(config)));
