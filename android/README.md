# CodeCollab for Android

A native Android app written in Java, without a WebView or Gradle. It uses the same accounts, rooms and backend as the website. To install it, download the APK from [Releases](https://github.com/codertoji-spec/CodeCollab/releases/latest).

## Build

You need JDK 17 and, from the Android SDK, `aapt2`, `zipalign`, `apksigner`, `android.jar` (API 34) and `d8.jar`. Put the two jars in one folder, and keep the three commands on your `PATH`.

```bash
TOOLS=/path/to/jars JAVAC=/path/to/jdk-17/bin/javac bash build.sh
```

This writes `CodeCollab.apk`. The first build creates `signing.jks`, which Git ignores. An APK signed with your own key can't update the released app, so uninstall that one first.

`libs/` holds the Socket.IO Java client and its dependencies from Maven Central.

## Test

`test/run.sh` runs the screens on Android's own runtime with a pretend server. It needs a phone with a Linux shell, such as Termux with PRoot.

```bash
TOOLS=/path/to/jars JAVAC=/path/to/jdk-17/bin/javac bash test/run.sh pictures
```

Failed checks start with `FAIL`. Pictures of each screen are saved in the folder you name.

## Release

Raise `--version-code` and `--version-name` in `build.sh`, build with the release key, and attach the APK as `CodeCollab.apk` to a release tagged `android-v<version>`. The main README links to that file name.
