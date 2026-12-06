const {
  withMainActivity,
  withMainApplication,
} = require('expo/config-plugins');

// The app's text grows with Android's font size up to 1.5×, no further: at the largest (2×) Home's clock
// wrapped and its dates overlapped. React Native's own `maxFontSizeMultiplier` would need setting on every
// <Text> (React 19 dropped `defaultProps`), so the cap is set on what Android gives the app instead: the
// Application's resources (React Native measures text with them) and the activity's context.
const MAX = '1.5f';

const HELPER = `
// withFontScaleCap (frontend/plugins/): Android's font size reaches the app capped at this.
internal const val MAX_FONT_SCALE = ${MAX}

@Suppress("DEPRECATION")
internal fun capFontScale(resources: android.content.res.Resources) {
  val config = resources.configuration
  if (config.fontScale <= MAX_FONT_SCALE) return
  val capped = android.content.res.Configuration(config).apply { fontScale = MAX_FONT_SCALE }
  resources.updateConfiguration(capped, resources.displayMetrics)
}
`;

const ATTACH = `
  // withFontScaleCap: the screen's context gets the same capped font size as the Application.
  override fun attachBaseContext(base: android.content.Context) {
    val config = base.resources.configuration
    if (config.fontScale > MAX_FONT_SCALE) {
      val capped = android.content.res.Configuration(config).apply { fontScale = MAX_FONT_SCALE }
      super.attachBaseContext(base.createConfigurationContext(capped))
    } else {
      super.attachBaseContext(base)
    }
  }
`;

// Fails the build loudly if Expo's template changes shape, rather than ship without the cap.
function replaceOnce(source, pattern, replacement, what) {
  if (!pattern.test(source)) {
    throw new Error(`withFontScaleCap: ${what} not found in the generated file`);
  }
  return source.replace(pattern, replacement);
}

module.exports = function withFontScaleCap(config) {
  config = withMainApplication(config, (mod) => {
    let src = mod.modResults.contents;
    if (!src.includes('capFontScale(')) {
      src = replaceOnce(
        src,
        /^(\s*)super\.onCreate\(\)/m,
        '$1capFontScale(resources)\n$1super.onCreate()',
        'MainApplication.onCreate',
      );
      src = replaceOnce(
        src,
        /^(\s*)super\.onConfigurationChanged\(newConfig\)/m,
        '$1super.onConfigurationChanged(newConfig)\n$1capFontScale(resources)',
        'MainApplication.onConfigurationChanged',
      );
      src = `${src.trimEnd()}\n${HELPER}`;
    }
    mod.modResults.contents = src;
    return mod;
  });
  return withMainActivity(config, (mod) => {
    let src = mod.modResults.contents;
    if (!src.includes('attachBaseContext(')) {
      src = replaceOnce(
        src,
        /(class MainActivity\s*:\s*ReactActivity\(\)\s*\{)/,
        `$1\n${ATTACH}`,
        'class MainActivity',
      );
    }
    mod.modResults.contents = src;
    return mod;
  });
};
