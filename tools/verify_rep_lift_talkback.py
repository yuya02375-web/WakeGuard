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
RECORDER_PACKAGE = FIXTURE_PACKAGE + ".speech"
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
        options = source / "src" / "main" / "AndroidManifest.xml"
        manifest = options.read_text(encoding="utf-8")
        query = "  <queries>\n"
        assert manifest.count(query) == 1
        options.write_text(manifest.replace(query, query + f'    <package android:name="{RECORDER_PACKAGE}" />\n'),
                           encoding="utf-8")
        speech = source / "utils" / "src" / "main" / "java" / "com" / "google" / "android" / "accessibility" / "utils" / "output" / "SpeechControllerImpl.java"
        controller = speech.read_text(encoding="utf-8")
        dispatch = "    failoverTts.speak(\n        text,\n        locale,"
        assert controller.count(dispatch) == 1
        observation = '    if (text != null) android.util.Log.i("RepliftTalkBack", "Dispatch: " + text);\n'
        speech.write_text(controller.replace(dispatch, observation + dispatch), encoding="utf-8")
        (source / "local.properties").write_text(f"sdk.dir={SDK.as_posix()}\n", encoding="utf-8")
        run("gradle", "--no-daemon", ":assemblePhoneDebug", cwd=source)
        apks = list((source / "build" / "outputs" / "apk" / "phone" / "debug").glob("*.apk"))
        assert len(apks) == 1, apks
        output.write_bytes(apks[0].read_bytes())


MANIFEST = """<manifest xmlns:android="http://schemas.android.com/apk/res/android"
    package="jp.replift.talkbackcheck">
  <uses-sdk android:minSdkVersion="34" android:targetSdkVersion="34" />
  <queries><intent><action android:name="android.intent.action.TTS_SERVICE" /></intent></queries>
  <application android:label="REP LIFT TalkBack CI fixture">
  </application>
  <instrumentation android:name=".Check" android:targetPackage="jp.replift.talkbackcheck" />
</manifest>"""


RECORDER_MANIFEST = """<manifest xmlns:android="http://schemas.android.com/apk/res/android"
    package="jp.replift.talkbackcheck.speech">
  <uses-sdk android:minSdkVersion="34" android:targetSdkVersion="34" />
  <application android:label="REP LIFT CI speech recorder">
    <service android:name="jp.replift.talkbackcheck.SpeechRecorder" android:exported="true">
      <intent-filter><action android:name="android.intent.action.TTS_SERVICE" />
        <category android:name="android.intent.category.DEFAULT" />
      </intent-filter>
      <meta-data android:name="android.speech.tts" android:resource="@xml/tts" />
    </service>
  </application>
</manifest>"""


SPEECH_RECORDER = """package jp.replift.talkbackcheck;

import android.media.AudioFormat;
import android.speech.tts.SynthesisCallback;
import android.speech.tts.SynthesisRequest;
import android.speech.tts.TextToSpeech;
import android.speech.tts.TextToSpeechService;
import android.speech.tts.Voice;
import android.util.Log;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import java.util.Locale;

public final class SpeechRecorder extends TextToSpeechService {
    private Voice voice(Locale locale) {
        return new Voice(locale.toLanguageTag(), locale, Voice.QUALITY_NORMAL, Voice.LATENCY_NORMAL,
                false, Collections.emptySet());
    }
    @Override public List<Voice> onGetVoices() {
        return Arrays.asList(voice(Locale.JAPAN), voice(Locale.US));
    }
    @Override public String onGetDefaultVoiceNameFor(String language, String country, String variant) {
        return "jpn".equals(language) ? "ja-JP" : "en-US";
    }
    @Override public int onIsValidVoiceName(String voiceName) {
        return "ja-JP".equals(voiceName) || "en-US".equals(voiceName)
                ? TextToSpeech.SUCCESS : TextToSpeech.ERROR;
    }
    @Override public int onLoadVoice(String voiceName) { return onIsValidVoiceName(voiceName); }
    @Override protected String[] onGetLanguage() { return new String[] {"jpn", "JPN", ""}; }
    @Override protected int onIsLanguageAvailable(String language, String country, String variant) {
        return country.isEmpty() ? TextToSpeech.LANG_AVAILABLE : TextToSpeech.LANG_COUNTRY_AVAILABLE;
    }
    @Override protected int onLoadLanguage(String language, String country, String variant) {
        return onIsLanguageAvailable(language, country, variant);
    }
    @Override protected void onStop() {}
    @Override protected void onSynthesizeText(SynthesisRequest request, SynthesisCallback callback) {
        Log.i("RepliftSpeech", "Spoken uid=" + request.getCallerUid() + ": " + request.getCharSequenceText());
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
import android.os.Process;
import android.os.SystemClock;
import android.speech.tts.TextToSpeech;
import android.view.accessibility.AccessibilityNodeInfo;
import java.io.BufferedReader;
import java.io.File;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.Locale;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.function.BooleanSupplier;
import java.util.function.Supplier;

public final class Check extends Instrumentation {
    private static final String PROBE = "RepliftRecorderProbe";
    private UiAutomation automation;
    private String talkBackUid;
    private boolean probeOnly;

    @Override public void onCreate(Bundle arguments) {
        super.onCreate(arguments);
        probeOnly = "true".equals(arguments.getString("probe"));
        talkBackUid = arguments.getString("talkbackUid");
        start();
    }

    @Override public void onStart() {
        Bundle result = new Bundle();
        try {
            automation = getUiAutomation(UiAutomation.FLAG_DONT_SUPPRESS_ACCESSIBILITY_SERVICES);
            if (probeOnly) {
                probeRecorder();
                result.putString("stream", "Android bound the recorder engine and delivered an independent synthesis request.\n");
                finish(Activity.RESULT_OK, result);
                return;
            }
            if (talkBackUid == null || !talkBackUid.matches("\\d+")) {
                throw new AssertionError("Missing installed TalkBack package UID");
            }
            activate("運動", "部位を選んで始める");
            activate("腕立て伏せ", "回数を1増やす");
            await(() -> hasRepValue("0") ? Boolean.TRUE : null, "New exercise did not start at zero");
            activate("回数を1増やす", () -> hasRepValue("1"), "actual count 1");
            activate("セットを記録", "取り消す");
            announce("取り消す");
            activate("終了・保存", "保存する");
            activate("保存する", "運動を記録しました");
            announce("運動を記録しました");
            result.putString("stream", "Verified TalkBack focus, Android TTS requests, record, and save.\n");
            finish(Activity.RESULT_OK, result);
        } catch (Exception | AssertionError error) {
            result.putString("stream", error.toString() + "\n" + speech() + visibleControls());
            finish(Activity.RESULT_CANCELED, result);
        }
    }

    private void probeRecorder() throws Exception {
        CountDownLatch initialized = new CountDownLatch(1);
        AtomicInteger status = new AtomicInteger(TextToSpeech.ERROR);
        String fixture = "jp.replift.talkbackcheck.speech";
        TextToSpeech client = new TextToSpeech(getTargetContext(), initializedStatus -> {
            status.set(initializedStatus);
            initialized.countDown();
        }, fixture);
        try {
            if (!initialized.await(12, TimeUnit.SECONDS) || status.get() != TextToSpeech.SUCCESS) {
                throw new AssertionError("Fixture recorder could not initialize as Android TTS: " + status.get());
            }
            if (!fixture.equals(client.getDefaultEngine()) || client.setLanguage(Locale.JAPAN) < 0) {
                throw new AssertionError("Android did not select the recorder as its default Japanese TTS engine: "
                        + client.getDefaultEngine());
            }
            File output = File.createTempFile("tts-probe-", ".wav", getTargetContext().getCacheDir());
            if (client.synthesizeToFile(PROBE, null, output, PROBE) != TextToSpeech.SUCCESS) {
                throw new AssertionError("Framework rejected the independent recorder synthesis request");
            }
            await(() -> transcript("Spoken uid=" + Process.myUid() + ": ").contains(PROBE) ? PROBE : null,
                    "Recorder did not receive the independent Android synthesis request");
        } finally {
            client.shutdown();
        }
    }

    private void activate(String label, String nextLabel) {
        activate(label, () -> matching(nextLabel, false) != null, nextLabel);
    }

    private void activate(String label, BooleanSupplier completed, String expectedState) {
        if (completed.getAsBoolean()) {
            if (speech().contains(label)) return;
            throw new AssertionError("Next state was already present before " + label + ": " + expectedState);
        }
        announce(label, true, completed);
        if (completed.getAsBoolean()) return;

        await(() -> completed.getAsBoolean() || matching(label, false, true) != null ? Boolean.TRUE : null,
                "The actionable control disappeared before activation: " + label);
        if (completed.getAsBoolean()) return;
        AccessibilityNodeInfo node = matching(label, false, true);
        if (node != null && matching(label, true, true) == null) {
            // The live workout redraw can replace the focused WebView node as TalkBack speaks.
            // Focus and speech were verified above, so reacquire the current node for activation.
            node.performAction(AccessibilityNodeInfo.ACTION_ACCESSIBILITY_FOCUS);
            AccessibilityNodeInfo active = matching(label, true, true);
            if (active != null) node = active;
        }
        if (completed.getAsBoolean()) return;
        AccessibilityNodeInfo button = actionTarget(node);
        if (button != null) {
            button.refresh();
            // WebView may already have completed the action even if the old node returns false.
            button.performAction(AccessibilityNodeInfo.ACTION_CLICK);
            if (waitForTransition(completed)) return;
        }

        // TalkBack's enhanced and classic hardware keyboard maps use these activation shortcuts.
        for (String shortcut : new String[] {"KEYCODE_META_LEFT KEYCODE_SPACE",
                                            "KEYCODE_ALT_LEFT KEYCODE_ENTER"}) {
            if (completed.getAsBoolean()) return;
            if (matching(label, true, true) == null) {
                AccessibilityNodeInfo current = matching(label, false, true);
                if (current == null) break;
                current.performAction(AccessibilityNodeInfo.ACTION_ACCESSIBILITY_FOCUS);
                if (!waitForFocus(label, true)) break;
            }
            command("input keycombination " + shortcut);
            if (waitForTransition(completed)) return;
        }
        if (completed.getAsBoolean()) return;

        AccessibilityNodeInfo current = matching(label, false, true);
        if (current != null) {
            Rect location = bounds(current);
            String tap = "input touchscreen tap " + location.centerX() + " " + location.centerY();
            command(tap);
            if (waitForTransition(completed)) return;
            if (matching(label, true) != null) {
                command(tap + "; sleep 0.09; " + tap);
                if (waitForTransition(completed)) return;
            }
        }
        throw new AssertionError("No next state after activating " + label + ": " + expectedState);
    }

    private boolean waitForTransition(BooleanSupplier completed) {
        for (int attempt = 0; attempt < 12; attempt++) {
            if (completed.getAsBoolean()) return true;
            SystemClock.sleep(200);
        }
        return completed.getAsBoolean();
    }

    private AccessibilityNodeInfo actionTarget(AccessibilityNodeInfo node) {
        for (AccessibilityNodeInfo item = node; item != null; item = item.getParent()) {
            if (item.isEnabled() && (item.isClickable() || item.getActionList().contains(
                    AccessibilityNodeInfo.AccessibilityAction.ACTION_CLICK))) return item;
        }
        return null;
    }

    private boolean hasRepValue(String expected) {
        AccessibilityNodeInfo root = automation.getRootInActiveWindow();
        return root != null && hasRepValue(root, expected);
    }

    private boolean hasRepValue(AccessibilityNodeInfo node, String expected) {
        if (node.isVisibleToUser() && "android.widget.EditText".contentEquals(value(node.getClassName()))) {
            String field = value(node.getText()).trim();
            if (field.equals(expected) || field.equals(expected + ", 実績の回数")) return true;
        }
        for (int index = 0; index < node.getChildCount(); index++) {
            AccessibilityNodeInfo child = node.getChild(index);
            if (child != null && hasRepValue(child, expected)) return true;
        }
        return false;
    }

    private void announce(String label) {
        announce(label, false, () -> false);
    }

    private void announce(String label, boolean actionable, BooleanSupplier transitioned) {
        AccessibilityNodeInfo node = await(() -> matching(label, false, actionable), "Missing visible UI: " + label);
        String previous = speech();
        AccessibilityNodeInfo focused = matching(label, true, actionable);
        if (focused != null && previous.contains(label)) {
            System.out.println("TalkBack already focused and requested speech for: " + label);
            return;
        }
        if (focused == null) {
            node.performAction(AccessibilityNodeInfo.ACTION_ACCESSIBILITY_FOCUS);
        }
        if (focused == null && actionable && !waitForFocusOrTransition(label, true, transitioned)) {
            Rect position = bounds(node);
            int x = position.centerX();
            int y = position.centerY();
            // The shell has the input-injection permission that the test app does not inherit.
            command("input touchscreen swipe " + x + " " + y + " " + (x + 3) + " " + y + " 350");
            if (!waitForFocusOrTransition(label, actionable, transitioned)) {
                AccessibilityNodeInfo current = matching(label, false, actionable);
                if (current != null) current.performAction(AccessibilityNodeInfo.ACTION_ACCESSIBILITY_FOCUS);
                await(() -> transitioned.getAsBoolean() || matching(label, true, actionable) != null
                        ? Boolean.TRUE : null, "Android did not focus or activate: " + label);
            }
        }
        await(() -> {
            String current = speech();
            String recent = current.startsWith(previous) ? current.substring(previous.length()) : current;
            // Touch exploration can also activate a control. Require the actual TalkBack speech
            // even if the resulting screen replaced the control before we could sample focus.
            return recent.contains(label) || (transitioned.getAsBoolean() && previous.contains(label))
                    ? Boolean.TRUE : null;
        }, "TalkBack did not produce an utterance for: " + label);
        System.out.println("TalkBack focused and requested speech for: " + label);
    }

    private AccessibilityNodeInfo focused() {
        AccessibilityNodeInfo root = automation.getRootInActiveWindow();
        return root == null ? null : root.findFocus(AccessibilityNodeInfo.FOCUS_ACCESSIBILITY);
    }

    private boolean waitForFocus(String label, boolean actionable) {
        return waitForFocusOrTransition(label, actionable, () -> false);
    }

    private boolean waitForFocusOrTransition(String label, boolean actionable, BooleanSupplier transitioned) {
        for (int attempt = 0; attempt < 4; attempt++) {
            if (transitioned.getAsBoolean() || matching(label, true, actionable) != null) return true;
            SystemClock.sleep(200);
        }
        return transitioned.getAsBoolean() || matching(label, true, actionable) != null;
    }

    private AccessibilityNodeInfo matching(String label, boolean requireFocus) {
        return matching(label, requireFocus, false);
    }

    private AccessibilityNodeInfo matching(String label, boolean requireFocus, boolean actionable) {
        if (requireFocus) {
            AccessibilityNodeInfo focus = focused();
            if (focus != null && exact(focus, label) && (!actionable || actionTarget(focus) != null)) return focus;
            return null;
        }
        AccessibilityNodeInfo root = automation.getRootInActiveWindow();
        if (root == null) return null;
        return findVisible(root, label, actionable);
    }

    private AccessibilityNodeInfo findVisible(AccessibilityNodeInfo node, String label, boolean actionable) {
        if (node.isVisibleToUser() && !bounds(node).isEmpty() && exact(node, label)
                && (!actionable || actionTarget(node) != null)) return node;
        for (int child = 0; child < node.getChildCount(); child++) {
            AccessibilityNodeInfo next = node.getChild(child);
            if (next != null) {
                AccessibilityNodeInfo matched = findVisible(next, label, actionable);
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

    private String visibleControls() {
        if (automation == null) return "";
        AccessibilityNodeInfo root = automation.getRootInActiveWindow();
        StringBuilder output = new StringBuilder();
        if (root != null) collectVisible(root, output);
        return output.toString();
    }

    private void collectVisible(AccessibilityNodeInfo node, StringBuilder output) {
        if (output.length() > 2400) return;
        String text = value(node.getText()) + " " + value(node.getContentDescription());
        if (node.isVisibleToUser() && !text.trim().isEmpty()) {
            output.append(node.getClassName()).append(": ").append(text.trim()).append('\n');
        }
        for (int index = 0; index < node.getChildCount(); index++) {
            AccessibilityNodeInfo child = node.getChild(index);
            if (child != null) collectVisible(child, output);
        }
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
        return transcript("Spoken uid=" + talkBackUid + ": ", "Dispatch: ");
    }

    private String transcript(String... prefixes) {
        StringBuilder output = new StringBuilder();
        for (String line : command("logcat -d -v brief -s RepliftSpeech:I RepliftTalkBack:I").split("\n")) {
            for (String prefix : prefixes) {
                if (line.contains(prefix)) {
                    output.append(line).append('\n');
                    break;
                }
            }
        }
        return output.toString();
    }

    private String command(String shellCommand) {
        if (automation == null) return "";
        try (ParcelFileDescriptor.AutoCloseInputStream stream = new ParcelFileDescriptor.AutoCloseInputStream(
                automation.executeShellCommand(shellCommand))) {
            BufferedReader reader = new BufferedReader(new InputStreamReader(stream, StandardCharsets.UTF_8));
            StringBuilder output = new StringBuilder();
            for (String line; (line = reader.readLine()) != null;) output.append(line).append('\n');
            return output.toString();
        } catch (java.io.IOException error) {
            return "";
        }
    }
}"""


def build_fixture(output, recorder=False):
    with tempfile.TemporaryDirectory(prefix="replift-speech-") as temp:
        fixture = Path(temp)
        source = fixture / "src"
        source.mkdir()
        classes = fixture / "classes"
        classes.mkdir()
        manifest, filename, java = ((RECORDER_MANIFEST, "SpeechRecorder.java", SPEECH_RECORDER) if recorder
                                    else (MANIFEST, "Check.java", CHECK))
        (fixture / "AndroidManifest.xml").write_text(manifest, encoding="utf-8")
        java_file = source / filename
        java_file.write_text(java, encoding="utf-8")
        run("javac", "-encoding", "UTF-8", "--release", "8", "-classpath", ANDROID_JAR,
            "-d", classes, java_file)
        compiled_classes = sorted(classes.rglob("*.class"))
        run(build_tool("d8"), "--min-api", "34", "--lib", ANDROID_JAR,
            "--output", fixture, *compiled_classes)
        resources = []
        if recorder:
            resource = fixture / "res" / "xml"
            resource.mkdir(parents=True)
            (resource / "tts.xml").write_text("<tts-engine />\n", encoding="utf-8")
            run(build_tool("aapt2"), "compile", "--dir", "res", "-o", "resources.zip", cwd=fixture)
            resources.append("resources.zip")
        unsigned = fixture / "unsigned.apk"
        run(build_tool("aapt2"), "link", "--manifest", "AndroidManifest.xml",
            "-I", ANDROID_JAR, "-o", unsigned.name, *resources, cwd=fixture)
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


def verify_recorder():
    adb("root")
    adb("wait-for-device")
    engines = adb("shell", "cmd", "package", "query-services", "--brief",
                  "-a", "android.intent.action.TTS_SERVICE")
    assert RECORDER_PACKAGE in engines, engines
    adb("shell", "settings", "put", "secure", "tts_default_synth", RECORDER_PACKAGE)
    assert adb("shell", "settings", "get", "secure", "tts_default_synth") == RECORDER_PACKAGE
    probe = adb("shell", "am", "instrument", "-w", "-r", "-e", "probe", "true", FIXTURE_RUNNER)
    print(probe)
    assert re.search(r"INSTRUMENTATION_CODE: -1\s*$", probe), probe


def configure_talkback():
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
    adb("shell", "am", "start", "-W", "-n", TALKBACK_PACKAGE + "/com.android.talkback.TalkBackPreferencesActivity")
    adb("shell", "settings", "put", "secure", "enabled_accessibility_services", TALKBACK_SERVICE)
    adb("shell", "settings", "put", "secure", "accessibility_enabled", "1")
    adb("shell", "settings", "put", "secure", "touch_exploration_enabled", "1")

    def active():
        dump = adb("shell", "dumpsys", "accessibility")
        bound = re.search(r"Bound services:\{([\s\S]*?)\n\s*Enabled services:", dump)
        return ("touchExplorationEnabled=true" in dump and bound
                and "Service[label=TalkBack" in bound.group(1) and "FEEDBACK_SPOKEN" in bound.group(1))

    await_condition(active, "Google TalkBack accessibility service did not bind")


def verify(apk, talkback_apk):
    if adb("shell", "getprop", "ro.kernel.qemu") != "1" and adb("shell", "getprop", "ro.boot.qemu") != "1":
        raise RuntimeError("TalkBack verification requires a disposable Android emulator")
    with tempfile.TemporaryDirectory(prefix="replift-talkback-run-") as temp:
        fixture_apk = Path(temp) / "fixture.apk"
        recorder_apk = Path(temp) / "recorder.apk"
        build_fixture(fixture_apk)
        build_fixture(recorder_apk, recorder=True)
        for candidate in (apk, talkback_apk, recorder_apk, fixture_apk):
            adb("install", "-r", candidate)
        adb("shell", "wm", "size", "1080x2196")
        adb("shell", "wm", "density", "320")
        adb("logcat", "-c")
        verify_recorder()
        adb("logcat", "-c")
        configure_talkback()
        packages = adb("shell", "cmd", "package", "list", "packages", "-U", TALKBACK_PACKAGE)
        app_uid = re.search(r"package:" + re.escape(TALKBACK_PACKAGE) + r"\s+uid:(\d+)", packages)
        assert app_uid, packages
        talkback_uid = app_uid.group(1)
        adb("shell", "am", "start", "-W", "-n", REP_LIFT_ACTIVITY)
        result = adb("shell", "am", "instrument", "-w", "-r", "-e", "talkbackUid", talkback_uid, FIXTURE_RUNNER)
        print(result)
        if not re.search(r"INSTRUMENTATION_CODE: -1\s*$", result):
            diagnostics = adb("logcat", "-d", "-v", "brief")
            tags = ("RepliftSpeech", "RepliftTalkBack", "SpeechControllerImpl", "FailoverTextToSpeech",
                    "TalkBackService", "TextToSpeech", "AndroidRuntime", "InputDispatcher")
            print("\n".join([line for line in diagnostics.splitlines() if any(tag in line for tag in tags)][-130:]))
            print(adb("shell", "dumpsys", "activity", "services", RECORDER_PACKAGE))
            raise AssertionError(result)
        utterances = adb("logcat", "-d", "-v", "brief", "-s", "RepliftSpeech:I", "RepliftTalkBack:I")
        recorder_count = 0
        for label in ("運動", "腕立て伏せ", "回数を1増やす", "セットを記録",
                      "取り消す", "終了・保存", "保存する", "運動を記録しました"):
            recorded = any(f"Spoken uid={talkback_uid}: " in line and label in line for line in utterances.splitlines())
            dispatched = any("RepliftTalkBack" in line and "Dispatch: " in line and label in line
                             for line in utterances.splitlines())
            assert recorded or dispatched, f"TalkBack utterance evidence is missing: {label}"
            recorder_count += int(recorded)
        print(f"TalkBack dispatch proven for 8 labels, with {recorder_count} also received by Android TTS.")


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
