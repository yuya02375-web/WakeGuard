#!/usr/bin/env python3
"""Exercise the signed upgrade and Android GPS on the private CI emulator."""

import base64
import json
import re
import shlex
import subprocess
import sys
import time
from xml.etree import ElementTree

from verify_rep_lift_link import (
    TRAINING, WAKE, adb, has_screen_bounds, label_matches, launch, read_node, save_run,
    scroll_to_settings_bottom, shell, tap, tap_label, tap_settings_control, visible_nodes,
)

BASELINE = "test-apks/REP-LIFT-1.2.0.apk"
RELEASE = "android-release/REP-LIFT-1.3.0.apk"
CHECKPOINT = f"/data/user/0/{TRAINING}/shared_prefs/gps_run.xml"
GOAL_SECONDS = 600
GOAL_NOTIFICATION_ID = 7331


def fill_first_value(number):
    for node in visible_nodes():
        if node.get("class") == "android.widget.EditText":
            tap(node)
            shell("input", "keyevent", "KEYCODE_MOVE_END")
            shell("input", "keyevent", "KEYCODE_DEL")
            shell("input", "text", str(number))
            shell("input", "keyevent", "KEYCODE_BACK")
            return
    raise AssertionError("The set editor is missing its numeric field")


def verify_upgrade():
    # The linking smoke ran on a private CI-only emulator before this script.
    adb("uninstall", TRAINING)
    adb("install", BASELINE)
    launch(TRAINING)
    save_run(10)
    launch(TRAINING)
    tap_label("設定")
    scroll_to_settings_bottom()
    tap_settings_control("WakeGuard と連携")
    read_node("連携中", scroll=True)
    tap_label("今日")
    read_node("今日のトレーニング")
    tap_label("筋トレを始める", scroll=True)
    read_node("実際の回数", exact=False, scroll=True)
    fill_first_value(7)
    tap_label("実績を記録", scroll=True)
    read_node("1セット目 · 7回", exact=False, scroll=True)

    adb("install", "-r", RELEASE)
    assert "versionName=1.3.0" in shell("dumpsys", "package", TRAINING)
    launch(TRAINING)
    tap(read_node(("筋トレを再開", "トレーニングを再開")))
    read_node("1セット目 · 7回", exact=False, scroll=True)
    width, height = map(int, re.findall(r"\d+x\d+", shell("wm", "size"))[-1].split("x"))
    for _ in range(2):
        shell("input", "swipe", str(width // 2), str(height // 3),
              str(width // 2), str(height * 3 // 4), "400")
    tap_label("終了・保存", scroll=True)
    tap_label("保存する", scroll=True)
    read_node("今回の結果", exact=False, scroll=True)
    read_node("7回", exact=False, scroll=True)
    tap_label("記録")
    read_node("10:00", exact=False, scroll=True)
    tap_label("設定")
    scroll_to_settings_bottom()
    read_node("連携中", scroll=True)
    assert f"package:{WAKE}" in shell("pm", "list", "packages", WAKE)
    print("Verified signed upgrade, prior run, unfinished workout, and saved link", flush=True)


def checkpoint():
    try:
        data = ElementTree.fromstring(shell("cat", CHECKPOINT))
        record = data.find("string[@name='checkpoint']")
        return json.loads(record.text) if record is not None and record.text else None
    except (ElementTree.ParseError, ValueError, OSError, subprocess.SubprocessError):
        return None


def await_checkpoint(predicate, description, seconds=16):
    deadline = time.monotonic() + seconds
    current = None
    while time.monotonic() < deadline:
        current = checkpoint()
        if current and predicate(current):
            return current
        time.sleep(1)
    raise AssertionError(f"{description}: {current!r}")


def advance_emulator_checkpoint(run_id):
    # Keep the signed app's time logic in control of the last 12 seconds and
    # the notification itself. Only advance the already stopped emulator run.
    assert any(shell("getprop", key) == "1" for key in ("ro.kernel.qemu", "ro.boot.qemu")), (
        "Only accelerate a private emulator run"
    )
    shell("am", "force-stop", TRAINING)
    assert not shell(f"pidof {TRAINING} || true"), "Stop REP LIFT before writing its test checkpoint"
    data = ElementTree.fromstring(shell("cat", CHECKPOINT))
    record = data.find("string[@name='checkpoint']")
    assert record is not None and record.text
    run = json.loads(record.text)
    target = (GOAL_SECONDS - 12) * 1000
    assert run["id"] == run_id and run["phase"] in ("running", "paused")
    assert run["goalSeconds"] == GOAL_SECONDS and not run["goalNotified"]
    assert 0 < run["elapsedMillis"] < target
    run["elapsedMillis"] = target
    record.text = json.dumps(run, separators=(",", ":"))
    encoded = base64.b64encode(ElementTree.tostring(data, encoding="utf-8", xml_declaration=True)).decode("ascii")
    shell(f"printf %s {shlex.quote(encoded)} | base64 -d > {shlex.quote(CHECKPOINT)}")
    assert checkpoint() == run, "The accelerated checkpoint did not round trip"
    return target


def goal_notification_key():
    marker = f"|{TRAINING}|{GOAL_NOTIFICATION_ID}|"
    return next((key for key in shell("cmd", "notification", "list").splitlines() if marker in key), None)


def await_goal_notification():
    deadline = time.monotonic() + 20
    while time.monotonic() < deadline:
        key = goal_notification_key()
        if key:
            details = shell("cmd", "notification", "get", shlex.quote(key))
            assert "ランの時間目標を達成" in details and "10分に到達しました" in details, details
            return
        time.sleep(0.5)
    raise AssertionError("No Android notification was delivered for the 10-minute goal")


def fix(step):
    test_location(35.6000 + step * .000275, 139.7000)


def test_location(latitude, longitude):
    test_provider("set-test-provider-location", "gps", "--location",
                  f"{latitude:.6f},{longitude:.6f}", "--accuracy", "5")


def test_provider(*args):
    # Root adbd is needed to read checkpoints. Android's mock-location AppOp
    # belongs to the ordinary shell package, so issue these commands as shell.
    return shell("su", "2000", "cmd", "location", "providers", *args)


def wake_screen():
    shell("input", "keyevent", "KEYCODE_WAKEUP")
    shell("wm", "dismiss-keyguard")


def assert_screen_off():
    assert re.search(r"mWakefulness=(?:Asleep|Dozing)|Display Power: state=OFF", shell("dumpsys", "power"))


def report_gps_state():
    try:
        display = {node.get("text") or node.get("content-desc") for node in visible_nodes()}
        print("GPS screen:", sorted(label for label in display if label), flush=True)
    except (ElementTree.ParseError, subprocess.SubprocessError):
        print("GPS screen unavailable", flush=True)
    print("Location enabled:", shell("cmd", "location", "is-location-enabled"), flush=True)
    print(shell("dumpsys", "activity", "services", TRAINING), flush=True)
    print(adb("logcat", "-d", "-t", "1500", "-s", "RepLiftRun:V", "AndroidRuntime:E"), flush=True)


def notification_action(action):
    shell("cmd", "statusbar", "expand-notifications")
    try:
        try:
            node = read_node(action, package="com.android.systemui")
        except AssertionError:
            nodes = visible_nodes()
            parents = {child: parent for parent in nodes for child in parent}
            title = next((node for node in nodes if label_matches(node, "REP LIFT · ラン計測中", True) or
                          label_matches(node, "REP LIFT · ラン一時停止中", True)), None)
            expand = None
            while title is not None and expand is None:
                expand = next((node for node in title.iter("node") if has_screen_bounds(node) and
                               (node.get("resource-id", "").endswith(":id/expand_button") or
                                label_matches(node, "Expand", True))), None)
                title = parents.get(title)
            if expand is None:
                raise
            tap(expand)
            node = read_node(action, package="com.android.systemui")
        assert node.get("package") == "com.android.systemui", f"Missing Android notification action {action}"
        tap(node)
    finally:
        shell("cmd", "statusbar", "collapse")


def verify_background_run():
    for permission in ("ACCESS_COARSE_LOCATION", "ACCESS_FINE_LOCATION", "POST_NOTIFICATIONS"):
        shell("pm", "grant", TRAINING, f"android.permission.{permission}")
    shell("cmd", "location", "set-location-enabled", "true")
    fix(0)
    launch(TRAINING)
    tap_label("ラン")
    read_node("画面をロックしても距離と時間を計測できます", exact=False, scroll=True)
    tap_label("屋外 GPS", scroll=True)
    tap_label("10分", scroll=True)
    tap_label("計測を始める", scroll=True)
    try:
        started = await_checkpoint(lambda value: value["phase"] == "running", "GPS never started")
    except AssertionError:
        report_gps_state()
        raise
    assert started["goalSeconds"] == GOAL_SECONDS and not started["goalNotified"]
    fix(0)
    time.sleep(3)

    shell("input", "keyevent", "KEYCODE_SLEEP")
    time.sleep(.6)
    assert_screen_off()
    try:
        for step in range(1, 6):
            fix(step)
            time.sleep(3.5)
        locked = await_checkpoint(
            lambda value: value["id"] == started["id"] and value["distanceMeters"] >= 55,
            "GPS distance did not advance with the display off",
        )
        assert locked["elapsedMillis"] > started["elapsedMillis"]
        test_location(36.0000, 141.0000)
        time.sleep(6)
        assert checkpoint()["distanceMeters"] - locked["distanceMeters"] < 100
    finally:
        wake_screen()

    notification_action("一時停止")
    paused = await_checkpoint(lambda value: value["phase"] == "paused", "Notification did not pause GPS")
    fix(6)
    time.sleep(5)
    assert checkpoint()["distanceMeters"] == paused["distanceMeters"]
    assert checkpoint()["elapsedMillis"] == paused["elapsedMillis"]
    assert paused["goalSeconds"] == GOAL_SECONDS and not paused["goalNotified"]
    notification_action("再開")
    resumed = await_checkpoint(lambda value: value["phase"] == "running", "Notification did not resume GPS")
    assert resumed["id"] == started["id"]

    accelerated_elapsed = advance_emulator_checkpoint(started["id"])
    launch(TRAINING)
    tap_label("ラン")
    read_node("前回の計測を復元しました", exact=False, scroll=True)
    recovery = await_checkpoint(lambda value: value["phase"] == "paused", "GPS checkpoint did not recover")
    assert recovery["id"] == started["id"]
    assert recovery["activityDay"] == started["activityDay"]
    assert recovery["distanceMeters"] >= locked["distanceMeters"]
    assert recovery["goalSeconds"] == GOAL_SECONDS and not recovery["goalNotified"]
    assert recovery["elapsedMillis"] == accelerated_elapsed
    assert goal_notification_key() is None, "A paused goal notified before it was reached"
    read_node("時間目標 10分", exact=False, scroll=True, package=TRAINING)
    resume_control = read_node("計測を再開", scroll=True, package=TRAINING)
    print("Recovered GPS resume control:", resume_control.get("bounds"), flush=True)
    tap(resume_control)
    shell("input", "keyevent", "KEYCODE_SLEEP")
    try:
        assert_screen_off()
        reached = await_checkpoint(
            lambda value: value["phase"] == "running" and value.get("goalNotified"),
            "Recovered GPS did not reach the running goal while locked",
            seconds=32,
        )
        assert reached["id"] == started["id"] and reached["elapsedMillis"] >= GOAL_SECONDS * 1000
        await_goal_notification()
        assert_screen_off()
    except AssertionError:
        wake_screen()
        report_gps_state()
        raise
    finally:
        wake_screen()

    # A second recovery removes the active OS notification. Resuming an
    # already-achieved goal may update the ongoing tracker, but must not re-alert.
    launch(TRAINING)
    tap_label("ラン")
    read_node("前回の計測を復元しました", exact=False, scroll=True)
    recovered_goal = await_checkpoint(lambda value: value["phase"] == "paused", "Achieved goal did not recover")
    assert recovered_goal["goalSeconds"] == GOAL_SECONDS and recovered_goal["goalNotified"]
    assert goal_notification_key() is None
    tap_label("計測を再開", scroll=True)
    await_checkpoint(lambda value: value["phase"] == "running" and value["elapsedMillis"] > reached["elapsedMillis"],
                     "Achieved goal could not resume after the notification was cleared")
    assert goal_notification_key() is None, "Recovered goal sent a duplicate Android notification"
    notification_action("終了")
    await_checkpoint(lambda value: value["phase"] == "finished", "Notification did not finish GPS")
    tap_label("記録を確認する", scroll=True)
    read_node("ランを保存", scroll=True, package=TRAINING)
    tap_label("保存する", scroll=True)
    read_node("今回の結果", scroll=True, package=TRAINING)
    read_node("10分の時間目標 · 達成", exact=False, scroll=True, package=TRAINING)
    deadline = time.monotonic() + 15
    while checkpoint() is not None:
        if time.monotonic() >= deadline:
            raise AssertionError("The saved GPS run was not acknowledged")
        time.sleep(.5)
    print("Verified screen-off GPS distance, notification actions, recovery, and saving", flush=True)
    print("Verified restored 10-minute GPS goal notified once while the display was locked and saved as achieved", flush=True)


def verify_location_denial():
    for name in ("ACCESS_FINE_LOCATION", "ACCESS_COARSE_LOCATION"):
        permission = f"android.permission.{name}"
        shell("pm", "revoke", TRAINING, permission)
        shell("pm", "clear-permission-flags", TRAINING, permission, "user-set", "user-fixed")
    launch(TRAINING)
    tap_label("ラン")
    tap_label("10分", scroll=True)
    tap_label("計測を始める", scroll=True)
    tap(read_node(("DON'T ALLOW", "DON’T ALLOW", "Don't allow", "Don’t allow", "許可しない")))
    read_node("時間を計測中", exact=False, scroll=True)
    read_node("一時停止", scroll=True)
    read_node("時間目標 10分", exact=False, scroll=True, package=TRAINING)
    read_node("あと", exact=False, scroll=True, package=TRAINING)
    assert checkpoint() is None
    tap_label("終了・保存", scroll=True)
    read_node("ランを保存", scroll=True)
    read_node("時間目標 10分", exact=False, scroll=True, package=TRAINING)
    print("Verified Android permission denial falls back to the run timer", flush=True)
    print("Verified Android permission denial preserves the selected 10-minute time goal", flush=True)


def main():
    if "--gps-only" in sys.argv:
        adb("root")
        adb("wait-for-device")
    assert "uid=0" in shell("id"), "This test requires the private rootable CI emulator"
    if "--gps-only" in sys.argv:
        adb("install", "-r", RELEASE)
        shell("cmd", "appops", "set", "com.android.shell", "android:mock_location", "allow")
        test_provider("add-test-provider", "gps", "--requiresSatellite")
        try:
            test_provider("set-test-provider-enabled", "gps", "true")
            verify_background_run()
            verify_location_denial()
        finally:
            test_provider("remove-test-provider", "gps")
            shell("cmd", "appops", "set", "com.android.shell", "android:mock_location", "default")
    else:
        verify_upgrade()


if __name__ == "__main__":
    main()
