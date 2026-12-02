#!/usr/bin/env python3
"""Run the signed REP LIFT through Google's TalkBack on an Android emulator.

The emulator-only fixture observes the text that TalkBack sends to Android TTS.
The fixture supplies a silent TTS voice so CI requires no downloaded speech data.
"""

import argparse
import os
import re
import subprocess
import tempfile
import time
import xml.etree.ElementTree as ET
import zipfile
from pathlib import Path


TALKBACK_COMMIT = "229212fdf5842191d0a93fc95d9ca1423b346866"
TALKBACK_PACKAGE = "com.android.talkback"
TALKBACK_SERVICE = TALKBACK_PACKAGE + "/com.google.android.marvin.talkback.TalkBackService"
FIXTURE_PACKAGE = "jp.replift.talkbackcheck"
FIXTURE_RUNNER = FIXTURE_PACKAGE + "/.Check"
REP_LIFT_ACTIVITY = "jp.replift.training/.MainActivity"
SDK = Path(os.environ["ANDROID_HOME"])
BUILD_TOOLS = SDK / "build-tools" / "36.0.0"
ANDROID_JAR = SDK / "platforms" / "android-36" / "android.jar"


def run(*args, **kwargs):
    return subprocess.run([str(arg) for arg in args], check=True, text=True, encoding="utf-8", **kwargs)


def adb(*args):
    return run("adb", *args, capture_output=True).stdout.strip()


def build_tool(name):
    if os.name == "nt":
        suffix = ".bat" if name in {"apksigner", "d8"} else ".exe"
        name += suffix
    return BUILD_TOOLS / name


def await_condition(predicate, message, seconds=30):
    deadline = time.monotonic() + seconds
    while time.monotonic() < deadline:
        if predicate():
            return
        time.sleep(1)
    raise AssertionError(message)


def build_talkback(output):
    with tempfile.TemporaryDirectory(prefix="replift-talkback-") as temp:
        source = Path(temp) / "talkback"
        run("git", "init", "-q", source)
        run("git", "-C", source, "fetch", "--depth=1", "https://github.com/google/talkback.git", TALKBACK_COMMIT)
        run("git", "-C", source, "checkout", "--detach", "FETCH_HEAD")
        assert run("git", "-C", source, "rev-parse", "HEAD", capture_output=True).stdout.strip() == TALKBACK_COMMIT
        shared = source / "shared.gradle"
        original = shared.read_text(encoding="utf-8")
        arm_filters = 'abiFilters "armeabi-v7a", "arm64-v8a"'
        assert original.count(arm_filters) == 1
        shared.write_text(original.replace(arm_filters, 'abiFilters "x86_64"'), encoding="utf-8")
        (source / "local.properties").write_text(f"sdk.dir={SDK.as_posix()}\n", encoding="utf-8")
        run("gradle", "--no-daemon", ":assemblePhoneDebug", cwd=source)
        apks = list((source / "build" / "outputs" / "apk" / "phone" / "debug").glob("*.apk"))
        assert len(apks) == 1, apks
        output.write_bytes(apks[0].read_bytes())


MANIFEST = """<manifest xmlns:android="http://schemas.android.com/apk/res/android"
    package="jp.replift.talkbackcheck">
  <uses-sdk android:minSdkVersion="34" android:targetSdkVersion="34" />
  <application android:label="REP LIFT TalkBack CI fixture">
    <service android:name=".SpeechRecorder" android:exported="true" android:process=":speech">
      <intent-filter><action android:name="android.intent.action.TTS_SERVICE" />
        <category android:name="android.intent.category.DEFAULT" />
      </intent-filter>
      <meta-data android:name="android.speech.tts" android:resource="@xml/tts" />
    </service>
  </application>
  <instrumentation android:name=".Check" android:targetPackage="jp.replift.talkbackcheck" />
</manifest>"""


SPEECH_RECORDER = """package jp.replift.talkbackcheck;

import android.media.AudioFormat;
import android.speech.tts.SynthesisCallback;
import android.speech.tts.SynthesisRequest;
import android.speech.tts.TextToSpeech;
import android.speech.tts.TextToSpeechService;
import android.util.Log;

public final class SpeechRecorder extends TextToSpeechService {
    @Override protected String[] onGetLanguage() { return new String[] {"jpn", "JPN", ""}; }
    @Override protected int onIsLanguageAvailable(String language, String country, String variant) {
        return country.isEmpty() ? TextToSpeech.LANG_AVAILABLE : TextToSpeech.LANG_COUNTRY_AVAILABLE;
    }
    @Override protected int onLoadLanguage(String language, String country, String variant) {
        return onIsLanguageAvailable(language, country, variant);
    }
    @Override protected void onStop() {}
    @Override protected void onSynthesizeText(SynthesisRequest request, SynthesisCallback callback) {
        Log.i("RepliftSpeech", "Spoken: " + request.getCharSequenceText());
        if (callback.start(16000, AudioFormat.ENCODING_PCM_16BIT, 1) != TextToSpeech.SUCCESS) return;
        byte[] silence = new byte[Math.min(640, callback.getMaxBufferSize())];
        callback.audioAvailable(silence, 0, silence.length);
        callback.done();
    }
}"""


CHECK = r"""package jp.replift.talkbackcheck;

import android.app.Activity;
import android.app.Instrumentation;
import android.app.UiAutomation;
import android.graphics.Rect;
import android.os.Bundle;
import android.os.ParcelFileDescriptor;
import android.os.SystemClock;
import android.view.InputDevice;
import android.view.MotionEvent;
import android.view.accessibility.AccessibilityNodeInfo;
import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.function.Supplier;

public final class Check extends Instrumentation {
    private UiAutomation automation;
    private boolean linearFocusChanged;

    @Override public void onCreate(Bundle arguments) {
        super.onCreate(arguments);
        start();
    }

    @Override public void onStart() {
        Bundle result = new Bundle();
        try {
            automation = getUiAutomation(UiAutomation.FLAG_DONT_SUPPRESS_ACCESSIBILITY_SERVICES);
            activate("運動", false);
            activate("腕立て伏せ", false);
            activate("回数を1増やす", true);
            activate("セットを記録", true);
            announce("取り消す", false);
            if (!linearFocusChanged) {
                throw new AssertionError("TalkBack did not move focus on a linear swipe");
            }
            activate("終了・保存", false);
            activate("保存する", false);
            announce("運動を記録しました", false);
            result.putString("stream", "Verified TalkBack focus, Android TTS requests, record, and save.\n");
            finish(Activity.RESULT_OK, result);
        } catch (Exception | AssertionError error) {
            result.putString("stream", error.toString() + "\n" + speech());
            finish(Activity.RESULT_CANCELED, result);
        }
    }

    private void activate(String label, boolean tryLinearNavigation) {
        announce(label, tryLinearNavigation);
        Rect bounds = bounds(await(() -> matching(label, true), "Lost TalkBack focus: " + label));
        int x = bounds.centerX();
        int y = bounds.centerY();
        tap(x, y);
        SystemClock.sleep(90);
        tap(x, y);
        SystemClock.sleep(650);
    }

    private void announce(String label, boolean tryLinearNavigation) {
        AccessibilityNodeInfo node = await(() -> matching(label, false), "Missing visible UI: " + label);
        String previous = speech();
        if (tryLinearNavigation && matching(label, true) == null) {
            AccessibilityNodeInfo current = focused();
            if (current != null) {
                Rect bounds = bounds(current);
                if (bounds.centerY() > 0) {
                    swipe(260, bounds.centerY(), 580, bounds.centerY());
                    AccessibilityNodeInfo moved = focused();
                    if (moved != null && !moved.equals(current)) linearFocusChanged = true;
                }
            }
        }
        if (matching(label, true) != null && previous.contains(label)) {
            System.out.println("TalkBack already focused and requested speech for: " + label);
            return;
        }
        if (matching(label, true) == null) {
            Rect bounds = bounds(node);
            int x = bounds.centerX();
            int y = bounds.centerY();
            long down = SystemClock.uptimeMillis();
            pointer(MotionEvent.ACTION_DOWN, down, x, y);
            SystemClock.sleep(130);
            pointer(MotionEvent.ACTION_MOVE, down, x + 2, y);
            SystemClock.sleep(250);
            pointer(MotionEvent.ACTION_UP, down, x + 2, y);
        }
        await(() -> matching(label, true), "TalkBack did not focus: " + label);
        await(() -> {
            String current = speech();
            String recent = current.startsWith(previous) ? current.substring(previous.length()) : current;
            return recent.contains(label) ? recent : null;
        }, "TalkBack did not send the label to Android TTS: " + label);
        System.out.println("TalkBack focused and requested speech for: " + label);
    }

    private void tap(int x, int y) {
        long down = SystemClock.uptimeMillis();
        pointer(MotionEvent.ACTION_DOWN, down, x, y);
        SystemClock.sleep(35);
        pointer(MotionEvent.ACTION_UP, down, x, y);
    }

    private void swipe(int start, int y, int end, int endY) {
        long down = SystemClock.uptimeMillis();
        pointer(MotionEvent.ACTION_DOWN, down, start, y);
        for (int frame = 1; frame <= 8; frame++) {
            SystemClock.sleep(20);
            pointer(MotionEvent.ACTION_MOVE, down, start + (end - start) * frame / 8,
                    y + (endY - y) * frame / 8);
        }
        pointer(MotionEvent.ACTION_UP, down, end, endY);
        SystemClock.sleep(350);
    }

    private void pointer(int action, long down, int x, int y) {
        MotionEvent event = MotionEvent.obtain(down, SystemClock.uptimeMillis(), action, x, y, 0);
        event.setSource(InputDevice.SOURCE_TOUCHSCREEN);
        try {
            if (!automation.injectInputEvent(event, true)) {
                throw new AssertionError("Could not inject real touch gesture");
            }
        } finally {
            event.recycle();
        }
    }

    private AccessibilityNodeInfo focused() {
        AccessibilityNodeInfo root = automation.getRootInActiveWindow();
        return root == null ? null : root.findFocus(AccessibilityNodeInfo.FOCUS_ACCESSIBILITY);
    }

    private AccessibilityNodeInfo matching(String label, boolean requireFocus) {
        if (requireFocus) {
            AccessibilityNodeInfo focus = focused();
            if (focus != null && exact(focus, label)) return focus;
            return null;
        }
        AccessibilityNodeInfo root = automation.getRootInActiveWindow();
        if (root == null) return null;
        return findVisible(root, label);
    }

    private AccessibilityNodeInfo findVisible(AccessibilityNodeInfo node, String label) {
        if (node.isVisibleToUser() && !bounds(node).isEmpty() && exact(node, label)) return node;
        for (int child = 0; child < node.getChildCount(); child++) {
            AccessibilityNodeInfo next = node.getChild(child);
            if (next != null) {
                AccessibilityNodeInfo matched = findVisible(next, label);
                if (matched != null) return matched;
            }
        }
        return null;
    }

    private boolean exact(AccessibilityNodeInfo node, String label) {
        return label.contentEquals(value(node.getText())) || label.contentEquals(value(node.getContentDescription()));
    }

    private String value(CharSequence value) { return value == null ? "" : value.toString(); }

    private Rect bounds(AccessibilityNodeInfo node) {
        Rect rectangle = new Rect();
        node.getBoundsInScreen(rectangle);
        return rectangle;
    }

    private <T> T await(Supplier<T> get, String error) {
        for (int attempt = 0; attempt < 30; attempt++) {
            T value = get.get();
            if (value != null) return value;
            SystemClock.sleep(300);
        }
        throw new AssertionError(error);
    }

    private String speech() {
        if (automation == null) return "";
        try (ParcelFileDescriptor.AutoCloseInputStream stream = new ParcelFileDescriptor.AutoCloseInputStream(
                automation.executeShellCommand("logcat -d -v brief -s RepliftSpeech:I"))) {
            BufferedReader reader = new BufferedReader(new InputStreamReader(stream, StandardCharsets.UTF_8));
            StringBuilder output = new StringBuilder();
            for (String line; (line = reader.readLine()) != null;) {
                if (line.contains("Spoken:")) output.append(line).append('\n');
            }
            return output.toString();
        } catch (java.io.IOException error) {
            return "";
        }
    }
}"""


def build_fixture(output):
    with tempfile.TemporaryDirectory(prefix="replift-speech-") as temp:
        fixture = Path(temp)
        source = fixture / "src"
        source.mkdir()
        classes = fixture / "classes"
        classes.mkdir()
        resource = fixture / "res" / "xml"
        resource.mkdir(parents=True)
        (resource / "tts.xml").write_text("<tts-engine />\n", encoding="utf-8")
        (fixture / "AndroidManifest.xml").write_text(MANIFEST, encoding="utf-8")
        (source / "SpeechRecorder.java").write_text(SPEECH_RECORDER, encoding="utf-8")
        (source / "Check.java").write_text(CHECK, encoding="utf-8")
        run("javac", "-encoding", "UTF-8", "--release", "8", "-classpath", ANDROID_JAR,
            "-d", classes, source / "SpeechRecorder.java", source / "Check.java")
        compiled_classes = sorted(classes.rglob("*.class"))
        run(build_tool("d8"), "--min-api", "34", "--lib", ANDROID_JAR,
            "--output", fixture, *compiled_classes)
        compiled_resources = fixture / "resources.zip"
        run(build_tool("aapt2"), "compile", "--dir", "res", "-o", compiled_resources.name, cwd=fixture)
        unsigned = fixture / "unsigned.apk"
        run(build_tool("aapt2"), "link", "--manifest", "AndroidManifest.xml",
            "-I", ANDROID_JAR, "-o", unsigned.name, compiled_resources.name, cwd=fixture)
        with zipfile.ZipFile(unsigned, "a") as archive:
            archive.write(fixture / "classes.dex", "classes.dex")
        aligned = fixture / "aligned.apk"
        run(build_tool("zipalign"), "-f", "4", unsigned.name, aligned.name, cwd=fixture)
        keystore = fixture / "fixture.jks"
        run("keytool", "-genkeypair", "-keystore", keystore, "-storepass", "android",
            "-keypass", "android", "-alias", "fixture", "-keyalg", "RSA", "-keysize", "2048",
            "-dname", "CN=REP LIFT TalkBack CI fixture", "-validity", "3650")
        run(build_tool("apksigner"), "sign", "--ks", keystore, "--ks-key-alias", "fixture",
            "--ks-pass", "pass:android", "--key-pass", "pass:android", "--out", output, aligned)


def configure_talkback():
    adb("root")
    adb("wait-for-device")
    preferences = ET.Element("map")
    ET.SubElement(preferences, "string", name="pref_log_level").text = "2"
    for name, value in {"first_time_user": "false", "has_training_exit": "true",
                        "has_onboarding_exit": "true"}.items():
        ET.SubElement(preferences, "boolean", name=name, value=value)
    xml = ET.tostring(preferences, encoding="unicode")
    for data_root in ("/data/user/0", "/data/user_de/0"):
        config = f"{data_root}/{TALKBACK_PACKAGE}/shared_prefs"
        script = f"mkdir -p {config} && cat > {config}/{TALKBACK_PACKAGE}_preferences.xml"
        run("adb", "shell", "-T", "run-as", TALKBACK_PACKAGE, "sh", "-c", f"'{script}'", input=xml)
    adb("shell", "settings", "put", "secure", "tts_default_synth", FIXTURE_PACKAGE)
    adb("shell", "am", "start", "-W", "-n", TALKBACK_PACKAGE + "/com.android.talkback.TalkBackPreferencesActivity")
    adb("shell", "settings", "put", "secure", "enabled_accessibility_services", TALKBACK_SERVICE)
    adb("shell", "settings", "put", "secure", "accessibility_enabled", "1")
    adb("shell", "settings", "put", "secure", "touch_exploration_enabled", "1")

    def active():
        dump = adb("shell", "dumpsys", "accessibility")
        bound = re.search(r"Bound services:\{([\s\S]*?)\n\s*Enabled services:", dump)
        return bound and "Service[label=TalkBack" in bound.group(1) and "FEEDBACK_SPOKEN" in bound.group(1)

    await_condition(active, "Google TalkBack accessibility service did not bind")


def verify(apk, talkback_apk):
    if adb("shell", "getprop", "ro.kernel.qemu") != "1" and adb("shell", "getprop", "ro.boot.qemu") != "1":
        raise RuntimeError("TalkBack verification requires a disposable Android emulator")
    with tempfile.TemporaryDirectory(prefix="replift-talkback-run-") as temp:
        fixture_apk = Path(temp) / "fixture.apk"
        build_fixture(fixture_apk)
        for candidate in (apk, talkback_apk, fixture_apk):
            adb("install", "-r", candidate)
        adb("shell", "wm", "size", "1080x2196")
        adb("shell", "wm", "density", "320")
        adb("logcat", "-c")
        configure_talkback()
        adb("shell", "am", "start", "-W", "-n", REP_LIFT_ACTIVITY)
        result = adb("shell", "am", "instrument", "-w", "-r", FIXTURE_RUNNER)
        print(result)
        assert re.search(r"INSTRUMENTATION_CODE: -1\s*$", result), result
        utterances = adb("logcat", "-d", "-v", "brief", "-s", "RepliftSpeech:I")
        for label in ("運動", "腕立て伏せ", "回数を1増やす", "セットを記録",
                      "取り消す", "終了・保存", "保存する", "運動を記録しました"):
            assert re.search(r"Spoken: [^\n]*" + re.escape(label), utterances), f"TalkBack utterance evidence is missing: {label}"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--build-talkback", action="store_true")
    parser.add_argument("--apk", type=Path, default=Path("android-release/REP-LIFT-3.0.0.apk"))
    parser.add_argument("--talkback-apk", type=Path, default=Path("talkback-ci.apk"))
    args = parser.parse_args()
    if args.build_talkback:
        build_talkback(args.talkback_apk)
    else:
        verify(args.apk, args.talkback_apk)


if __name__ == "__main__":
    main()
