module.exports = ({ config }) => ({
  ...config,
  android: {
    ...config.android,
    package: 'com.ravero.driver',
    config: {
      ...config.android?.config,
      googleMaps: {
        apiKey: process.env.EXPO_PUBLIC_GOOGLE_MAPS_ANDROID_KEY,
      },
    },
  },
});
