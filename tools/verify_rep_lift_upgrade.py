#!/usr/bin/env python3
"""Exercise the signed upgrade and Android GPS on the private CI emulator."""

import base64
import json
import re
import shlex
import subprocess
import sys
import time
from pathlib import Path
from xml.etree import ElementTree

from verify_rep_lift_link import (
    TRAINING, WAKE, adb, has_screen_bounds, label_matches, launch, read_node, root_test_emulator,
    open_link_settings, save_run, shell, tap, tap_label, tap_settings_control, visible_nodes, write_test_preferences,
)

BASELINE = "test-apks/REP-LIFT-3.3.1.apk"
RELEASE = "android-release/REP-LIFT-3.11.0.apk"
CHECKPOINT = f"/data/user/0/{TRAINING}/shared_prefs/gps_run.xml"
GOAL_SECONDS = 600
GOAL_NOTIFICATION_ID = 7331
TRACKING_NOTIFICATION_ID = 7330


def fill_first_value(number, label=None):
    for node in visible_nodes():
        if node.get("class") == "android.widget.EditText" and has_screen_bounds(node) and (
                label is None or label_matches(node, label, False)):
            tap(node)
            shell("input", "keyevent", "KEYCODE_MOVE_END", *("KEYCODE_DEL",) * 5)
            shell("input", "text", str(number))
            shell("input", "keyevent", "KEYCODE_BACK")
            return
    raise AssertionError("The set editor is missing its numeric field")


def verify_upgrade():
    root_test_emulator()
    shell("wm", "density", "320")
    shell("settings", "put", "secure", "show_ime_with_hard_keyboard", "1")
    adb("install", "-r", "test-apks/WakeGuard-2.17.63-link.apk")
    adb("install", BASELINE)
    launch(TRAINING)
    save_run(10)
    prefs = ElementTree.Element("map")
    ElementTree.SubElement(prefs, "boolean", name="enabled", value="true")
    write_test_preferences(TRAINING, "wakeguard_link", prefs)
    launch(TRAINING)
    read_node("今日")
    read_node("連携中", scroll=True)
    tap_label("予定")
    tap_label("プランを作る", scroll=True)
    tap_label("部位・器具へ", scroll=True)
    tap_label("曜日・初週へ", scroll=True)
    tap_label("プランを確認する", scroll=True)
    tap_label("このプランを始める", scroll=True)
    tap_label("運動")
    tap_settings_control("腕立て伏せ")
    read_node("実績の回数", exact=False, scroll=True)
    fill_first_value(7)
    tap_label("セットを記録", scroll=True)
    read_node("1セット目 · 7回", exact=False, scroll=True)
    scroll_run_to_top()
    tap_label("筋トレに戻る", scroll=True)

    shell("cmd", "appops", "set", "com.android.shell", "android:mock_location", "allow")
    test_provider("add-test-provider", "gps", "--requiresSatellite")
    try:
        test_provider("set-test-provider-enabled", "gps", "true")
        paused = pause_baseline_run()

        adb("install", "-r", RELEASE)
        assert "versionName=3.11.0" in shell("dumpsys", "package", TRAINING)
        launch(TRAINING)
        tap_label("筋トレを再開")
        read_node("1セット目 · 7回", exact=False, scroll=True)
        width, height = map(int, re.findall(r"\d+x\d+", shell("wm", "size"))[-1].split("x"))
        for _ in range(2):
            shell("input", "swipe", str(width // 2), str(height // 3),
                  str(width // 2), str(height * 3 // 4), "400")
        tap_label("終了・保存", scroll=True)
        tap_label("保存する", scroll=True)
        read_node("運動を記録しました", exact=False, scroll=True)
        read_node("7回", exact=False, scroll=True)
        tap_label("予定")
        read_node("8週間", exact=False, scroll=True)
        tap_label("進捗")
        tap_label("履歴")
        read_node("10:00", exact=False, scroll=True)
        open_link_settings()
        read_node("連携中", scroll=True)
        assert f"package:{WAKE}" in shell("pm", "list", "packages", WAKE)
        print("Verified signed upgrade, prior run, unfinished workout, and saved link", flush=True)

        verify_upgraded_run(paused)
    finally:
        test_provider("remove-test-provider", "gps")
        shell("cmd", "appops", "set", "com.android.shell", "android:mock_location", "default")


def pause_baseline_run():
    for permission in ("ACCESS_COARSE_LOCATION", "ACCESS_FINE_LOCATION", "POST_NOTIFICATIONS"):
        shell("pm", "grant", TRAINING, f"android.permission.{permission}")
    shell("cmd", "location", "set-location-enabled", "true")
    fix(0)
    open_run_screen()
    tap_label("屋外 GPS", scroll=True)
    tap_label("10分", scroll=True)
    tap_run_start()
    old = await_checkpoint(lambda entry: entry["phase"] == "running" and entry.get("trackGps"),
                           "The baseline app did not start a GPS run")
    for step in range(3):
        fix(step)
        time.sleep(3.5)
    await_checkpoint(lambda entry: entry["distanceMeters"] >= 20, "The baseline GPS run did not record distance")
    tap_label("ラップ")
    await_checkpoint(lambda entry: bool(entry.get("manualLaps")), "The baseline GPS run did not record its lap")
    tap_label("一時停止")
    paused = await_checkpoint(lambda entry: entry["phase"] == "paused", "The baseline GPS run did not pause")
    assert paused["id"] == old["id"] and paused["goalSeconds"] == GOAL_SECONDS, paused
    assert paused["elapsedMillis"] > 0 and paused["distanceMeters"] >= 20 and paused.get("runEvidence"), paused
    return paused


def verify_upgraded_run(paused):
    open_run_screen()
    read_node("時間目標 10分", exact=False, scroll=True, package=TRAINING)
    resume = read_node("計測を再開", scroll=True, package=TRAINING)
    persisted = checkpoint()
    for key in ("id", "phase", "activityDay", "goalSeconds", "elapsedMillis", "distanceMeters", "manualLaps"):
        assert persisted.get(key) == paused[key], persisted
    tap(resume)
    resumed = await_checkpoint(lambda entry: entry["phase"] == "running" and entry["elapsedMillis"] > paused["elapsedMillis"],
                               "The upgraded app did not resume the baseline GPS run")
    assert resumed["id"] == paused["id"], resumed
    tap_label("終了・保存", scroll=True)
    read_node("ランを保存", scroll=True, package=TRAINING)
    tap_label("保存する", scroll=True)
    read_node("10分の時間目標 ·", exact=False, scroll=True, package=TRAINING)
    read_node("手動ラップ 1件", exact=False, scroll=True, package=TRAINING)
    await_checkpoint_clear()
    print("Verified the signed upgrade restores and saves the same paused baseline GPS run, distance and manual lap", flush=True)


def read_compact_menu_control(label, *, exact=True):
    """Find a control in the long, independently scrolling Today menu dialog."""
    width, height = map(int, re.findall(r"\d+x\d+", shell("wm", "size"))[-1].split("x"))
    center = str(width // 2)
    top, bottom = str(height * 2 // 9), str(height * 7 // 9)
    for _ in range(4):
        shell("input", "swipe", center, top, center, bottom, "350")
    for _ in range(12):
        try:
            nodes = visible_nodes()
        except (subprocess.SubprocessError, ElementTree.ParseError):
            time.sleep(0.4)
            continue
        node = next((item for item in nodes if item.get("package") == TRAINING and has_screen_bounds(item)
                     and label_matches(item, label, exact)), None)
        if node is not None:
            return node
        shell("input", "swipe", center, bottom, center, top, "420")
    raise AssertionError(f"Missing visible Today menu control: {label}")


def verify_mobile_actions():
    adb("install", "-r", RELEASE)
    adb("install", "-r", "test-apks/replift-rest-test.apk")
    shell("wm", "size", "640x1136")
    shell("wm", "density", "320")
    shell("settings", "put", "secure", "show_ime_with_hard_keyboard", "1")
    shell("settings", "put", "secure", "lock_screen_show_notifications", "1")
    shell("pm", "grant", TRAINING, "android.permission.POST_NOTIFICATIONS")
    try:
        shell("cmd", "uimode", "night", "no")
        launch(TRAINING)
        for label in ("器具なしの全身メニュー", "始める", "内容を変える"):
            node = read_node(label, package=TRAINING)
            assert has_screen_bounds(node), f"{label!r} is not visible on the compact Today screen: {node.attrib}"
        for label in ("スクワット", "膝つき腕立て伏せ", "ヒップリフト"):
            read_node(label, scroll=True, package=TRAINING)
        scroll_run_to_top()
        tap_label("始める")
        tap_settings_control("進め方を変更")
        read_node("セット・周回の休憩 秒", exact=False, scroll=True)
        fill_first_value(180, "セット・周回の休憩 秒")
        time.sleep(0.8)
        tap_settings_control("設定を適用")
        scroll_run_to_top()
        read_node("実績の回数")
        read_node("セットを記録")
        tap_label("回数を1増やす")
        tap_label("セットを記録")
        verify_workout_rest_notice()
        shell("pm", "revoke", TRAINING, "android.permission.POST_NOTIFICATIONS")
        launch(TRAINING)
        tap_label("筋トレを再開")
        assert f"|{TRAINING}|7365|" not in shell("dumpsys", "notification", "--noredact")
        result = shell("am", "instrument", "-w", "-r", "-e", "finish_in_app", "true",
                       "jp.replift.verification/.TapRestNotification")
        assert "rest_ended_in_app=true" in result, result
        tap_label("終了・保存", scroll=True)
        tap_label("保存する", scroll=True)
        read_node("運動を記録しました", exact=False, scroll=True)
        tap_label("今日")
        tap_settings_control("内容を変える")
        tap(read_compact_menu_control("10分"))
        tap(read_compact_menu_control("部位・器具・今日の調子"))
        tap_label("胸", scroll=True)
        tap_label("ダンベル", scroll=True)
        read_compact_menu_control("今の条件でできるメニュー")
        tap(read_compact_menu_control("今日のメニューに反映"))
        read_node("結果を見る", package=TRAINING)
        read_node("次の筋トレ", scroll=True, package=TRAINING)
        read_node("ダンベルフロアプレス", exact=False, scroll=True, package=TRAINING)
        read_node("内容を変える", scroll=True)
        tap_label("運動")
        tap_settings_control("腕立て伏せ")
        assert has_screen_bounds(read_node("セットを記録"))
        assert has_screen_bounds(read_node("回数を1増やす"))
        field = next((node for node in visible_nodes() if node.get("class") == "android.widget.EditText"), None)
        assert field is not None, "Missing accessible rep input"
        left, top, right, bottom = map(int, re.findall(r"\d+", field.get("bounds", "")))
        assert right - left >= 96 and bottom - top >= 96, f"Rep input is smaller than 48dp: {field.attrib}"
        tap(field)
        for _ in range(6):
            ime = shell("dumpsys", "input_method")
            if re.search(r"\bm(?:InputShown|IsInputViewShown)=true\b", ime):
                break
            time.sleep(0.5)
        else:
            raise AssertionError("Android did not display the keyboard for the rep input")
        assert has_screen_bounds(read_node("実績の回数", exact=False, package=TRAINING))
        assert has_screen_bounds(read_node("セットを記録"))
        with Path("replift-340-keyboard.png").open("wb") as screenshot:
            subprocess.run(["adb", "exec-out", "screencap", "-p"], stdout=screenshot, check=True, timeout=15)
        shell("input", "keyevent", "KEYCODE_BACK")
        tap_label("回数を1増やす")
        tap_label("セットを記録")
        read_node("取り消す", scroll=True, package=TRAINING)
        tap(read_node("終了・保存", scroll=True, package=TRAINING))
        tap_label("保存する", scroll=True)
        read_node("運動を記録しました", exact=False, scroll=True)
        tap_label("予定")
        tap_label("プランを作る", scroll=True)
        tap_label("部位・器具へ", scroll=True)
        tap_label("曜日・初週へ", scroll=True)
        tap_label("プランを確認する", scroll=True)
        tap_label("このプランを始める", scroll=True)
        tap_label("次の週")
        verify_compact_week()
        shell("cmd", "uimode", "night", "yes")
        launch(TRAINING)
        tap_label("予定")
        tap_label("次の週")
        verify_compact_week()
        shell("settings", "put", "system", "font_scale", "1.5")
        launch(TRAINING)
        tap_label("運動")
        tap_settings_control("プランク")
        read_node(("運動の経過時間", "00:00"), exact=False, scroll=True)
        assert has_screen_bounds(read_node("セットを記録"))
    finally:
        shell("cmd", "uimode", "night", "auto")
        shell("settings", "put", "system", "font_scale", "1.0")
        shell("wm", "size", "reset")
        shell("wm", "density", "reset")
    print("Verified compact Android screen, keyboard, accessibility labels and large text", flush=True)


def verify_workout_rest_notice():
    deadline = time.monotonic() + 6
    marker = f"|{TRAINING}|7365|"
    while time.monotonic() < deadline:
        if marker in shell("dumpsys", "notification", "--noredact"):
            break
        time.sleep(0.3)
    else:
        raise AssertionError("Saved workout rest did not create its native notification")
    shell("input", "keyevent", "KEYCODE_HOME")
    shell("input", "keyevent", "KEYCODE_SLEEP")
    assert_screen_off()
    notices = shell("dumpsys", "notification", "--noredact")
    assert marker in notices, "Workout rest notification disappeared with the display locked"
    assert "セット間の休憩" in notices, "The native rest countdown has no title"
    wake_screen()
    time.sleep(1)
    shell("cmd", "statusbar", "expand-notifications")
    try:
        result = shell("am", "instrument", "-w", "-r", "jp.replift.verification/.TapRestNotification")
        if "rest_notification_opened=true" not in result:
            focus = shell("dumpsys", "window", "windows")
            print("Window during rest notification check:",
                  [line.strip() for line in focus.splitlines() if "mCurrentFocus" in line or "mFocusedApp" in line],
                  flush=True)
            print("Rest notification still active:", marker in shell("dumpsys", "notification", "--noredact"), flush=True)
            with Path("replift-rest-notification-failure.png").open("wb") as screenshot:
                subprocess.run(["adb", "exec-out", "screencap", "-p"], stdout=screenshot, check=True, timeout=15)
            raise AssertionError(result)
    finally:
        shell("cmd", "statusbar", "collapse")
    print("Verified saved workout rest countdown and return to the same set from the Android notification", flush=True)


def verify_stretch_entry():
    adb("install", "-r", RELEASE)
    shell("wm", "density", "320")
    try:
        launch(TRAINING)
        tap_label("運動")
        read_node("体をほぐす", scroll=True, package=TRAINING)
        tap_settings_control("朝の準備運動を始める")
        read_node("その場で足踏み", scroll=True, package=TRAINING)
        read_node(("30秒", "30 秒", "00:30"), exact=False, package=TRAINING)
        timer = read_node("タイマー開始", package=TRAINING)
        assert has_screen_bounds(timer), f"Stretch timer is not visible: {timer.attrib}"
        with Path("replift-340-stretch.png").open("wb") as screenshot:
            subprocess.run(["adb", "exec-out", "screencap", "-p"], stdout=screenshot, check=True, timeout=15)
    finally:
        shell("wm", "density", "reset")
    print("Verified the morning routine opens at its 30-second marching timer", flush=True)


def verify_compact_week():
    read_node("次の週")
    width = int(re.findall(r"(\d+)x\d+", shell("wm", "size"))[-1])
    day_label = re.compile(r"^\d+月\d+日[（(][月火水木金土日][)）]\s+(筋トレ|ラン|休み)(?:\s|$)")
    for _ in range(5):
        nodes = [node for node in visible_nodes() if has_screen_bounds(node)]
        days = set()
        for node in nodes:
            if not any(day_label.match(value) for value in (node.get("text", ""), node.get("content-desc", ""))):
                continue
            left, top, right, bottom = map(int, re.findall(r"-?\d+", node.get("bounds")))
            if 0 <= left < right <= width and right - left >= 94 and bottom - top >= 94:
                days.add((left, top, right, bottom))
        if len(days) == 7:
            return
        time.sleep(0.5)
    raise AssertionError(f"Expected seven visible date controls: {[(node.get('class'), node.get('text'), node.get('content-desc'), node.get('bounds')) for node in nodes]}")


def verify_split_workout():
    adb("install", "-r", RELEASE)
    shell("wm", "density", "320")
    launch(TRAINING)
    tap_label("予定")
    tap_label("プランを作る", scroll=True)
    tap_label("部位・器具へ", scroll=True)
    tap_label("曜日・初週へ", scroll=True)
    tap_label("プランを確認する", scroll=True)
    tap_label("このプランを始める", scroll=True)
    launch(TRAINING)
    tap_settings_control("短縮版で始める")
    tap_label("回数を1増やす")
    tap_label("セットを記録")
    tap_label("終了・保存", scroll=True)
    tap_label("保存する", scroll=True)
    read_node("運動を記録しました", exact=False, scroll=True)
    read_node("セットを再開", exact=False, scroll=True, package=TRAINING)
    previous_airplane = shell("settings", "get", "global", "airplane_mode_on") == "1"
    wifi_enabled = shell("settings", "get", "global", "wifi_on") in {"1", "2"}
    mobile_enabled = shell("settings", "get", "global", "mobile_data") == "1"
    shell("cmd", "connectivity", "airplane-mode", "enable")
    try:
        shell("svc", "wifi", "disable")
        shell("svc", "data", "disable")
        disconnect = subprocess.Popen(["adb", "wait-for-disconnect"])
        try:
            adb("reboot")
            assert disconnect.wait(timeout=45) == 0, "ADB did not observe the reboot disconnect"
        finally:
            if disconnect.poll() is None:
                disconnect.terminate()
                disconnect.wait(timeout=10)
        subprocess.run(["adb", "wait-for-device"], check=True, timeout=105)
        deadline = time.monotonic() + 90
        while time.monotonic() < deadline:
            try:
                if shell("getprop", "sys.boot_completed") == "1":
                    break
            except subprocess.CalledProcessError:
                pass
            time.sleep(2)
        else:
            raise AssertionError("Android did not finish rebooting")
        wake_screen()
        assert shell("settings", "get", "global", "airplane_mode_on") == "1"
        assert shell("settings", "get", "global", "wifi_on") == "0"
        connectivity = shell("dumpsys", "connectivity")
        assert re.search(r"(?m)^\s*Active default network:\s*none\s*$", connectivity), "Android has an active network after offline reboot"
        launch(TRAINING)
        read_node("本番 1／", exact=False, package=TRAINING)
        tap_settings_control("残りを再開")
        read_node("セットを記録")
    finally:
        if not previous_airplane:
            shell("cmd", "connectivity", "airplane-mode", "disable")
        if wifi_enabled:
            shell("svc", "wifi", "enable")
        if mobile_enabled:
            shell("svc", "data", "enable")
    print("Verified a partial workout stays attached to the original plan through an offline Android reboot", flush=True)
    print("Verified the saved result offers direct access to the remaining planned sets", flush=True)
    print("Verified Android preserved a partial plan and restarted its remaining sets after a cold launch", flush=True)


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


def await_checkpoint_clear():
    deadline = time.monotonic() + 15
    while checkpoint() is not None:
        if time.monotonic() >= deadline:
            raise AssertionError("The saved GPS run was not acknowledged")
        time.sleep(.5)


def edit_emulator_checkpoint(run_id, edit):
    # Keep the signed app in control of all threshold crossing and notifications.
    assert any(shell("getprop", key) == "1" for key in ("ro.kernel.qemu", "ro.boot.qemu")), (
        "Only edit a private emulator run"
    )
    shell("am", "force-stop", TRAINING)
    assert not shell(f"pidof {TRAINING} || true"), "Stop REP LIFT before writing its test checkpoint"
    data = ElementTree.fromstring(shell("cat", CHECKPOINT))
    record = data.find("string[@name='checkpoint']")
    assert record is not None and record.text
    run = json.loads(record.text)
    assert run["id"] == run_id and run["phase"] in ("running", "paused")
    edit(run)
    record.text = json.dumps(run, separators=(",", ":"))
    encoded = base64.b64encode(ElementTree.tostring(data, encoding="utf-8", xml_declaration=True)).decode("ascii")
    shell(f"printf %s {shlex.quote(encoded)} | base64 -d > {shlex.quote(CHECKPOINT)}")
    assert checkpoint() == run, "The emulator checkpoint did not round trip"
    return run


def advance_emulator_checkpoint(run_id):
    target = (GOAL_SECONDS - 12) * 1000

    def edit(run):
        assert run["goalSeconds"] == GOAL_SECONDS and not run["goalNotified"]
        assert 0 < run["elapsedMillis"] < target
        run["elapsedMillis"] = target

    return edit_emulator_checkpoint(run_id, edit)["elapsedMillis"]


def notification_key(notification_id):
    marker = f"|{TRAINING}|{notification_id}|"
    return next((key for key in shell("cmd", "notification", "list").splitlines() if marker in key), None)


def goal_notification_key():
    return notification_key(GOAL_NOTIFICATION_ID)


def await_goal_notification(title="ランの時間目標を達成", detail="10分に到達しました"):
    deadline = time.monotonic() + 20
    while time.monotonic() < deadline:
        key = goal_notification_key()
        if key:
            details = shell("cmd", "notification", "get", shlex.quote(key))
            assert title in details and detail in details, details
            return
        time.sleep(0.5)
    raise AssertionError(f"No Android notification was delivered for {title}")


def await_interval_notification(current, following, seconds=32, *, paused_remaining=None):
    title = "REP LIFT · ラン計測中" if paused_remaining is None else "REP LIFT · ラン一時停止中"
    duration = (r"\d+:\d+" if paused_remaining is None else
                f"{paused_remaining // 60}:{paused_remaining % 60:02d}")
    wanted = re.compile(rf"今 {current} {duration} · 次 {following}")
    deadline = time.monotonic() + seconds
    details = ""
    while time.monotonic() < deadline:
        key = notification_key(TRACKING_NOTIFICATION_ID)
        if key:
            details = shell("cmd", "notification", "get", shlex.quote(key))
            match = wanted.search(details)
            if title in details and match:
                return match.group(0)
        time.sleep(.5)
    raise AssertionError(f"Missing guided step {wanted.pattern!r} under {title!r}: {details}")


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


def run_notification_action_or_expand(action):
    nodes = visible_nodes()
    parents = {child: parent for parent in nodes for child in parent}

    def system_control(node):
        return node.get("package") == "com.android.systemui" and has_screen_bounds(node)

    titles = ("REP LIFT · ラン計測中", "REP LIFT · ラン一時停止中")
    for title in nodes:
        if not system_control(title) or not any(label_matches(title, label, False) for label in titles):
            continue
        row = title
        expand = None
        while row is not None and not row.get("resource-id", "").endswith(":id/notification_stack_scroller"):
            controls = [node for node in row.iter("node") if system_control(node)]
            button = next((node for node in controls if label_matches(node, action, True) and
                           (node.get("clickable") == "true" or node.get("class", "").endswith("Button"))), None)
            if button is not None:
                return button, False
            if expand is None:
                expand = next((node for node in controls if label_matches(node, "Expand", True) or
                               (node.get("resource-id", "").endswith(":id/expand_button") and
                                not label_matches(node, "Collapse", False))), None)
            row = parents.get(row)
        if expand is not None:
            return expand, True
    return None, False


def notification_action(action, phase):
    last_error = None
    for _ in range(2):
        shell("cmd", "statusbar", "expand-notifications")
        try:
            expanded = False
            for _ in range(6):
                try:
                    control, is_expand = run_notification_action_or_expand(action)
                except (ElementTree.ParseError, subprocess.SubprocessError):
                    control, is_expand = None, False
                if control is not None and not is_expand:
                    print(f"Tapping REP LIFT notification action {action}: {control.get('bounds')}", flush=True)
                    tap(control)
                    return await_checkpoint(lambda value: value["phase"] == phase,
                                            f"Notification {action} did not reach {phase}", seconds=6)
                if control is not None and not expanded:
                    tap(control)
                    expanded = True
                time.sleep(.35)
            raise AssertionError(f"Missing {action} inside the REP LIFT Android notification")
        except AssertionError as error:
            last_error = error
        finally:
            shell("cmd", "statusbar", "collapse")
    report_gps_state()
    raise last_error


def verify_background_run():
    for permission in ("ACCESS_COARSE_LOCATION", "ACCESS_FINE_LOCATION", "POST_NOTIFICATIONS"):
        shell("pm", "grant", TRAINING, f"android.permission.{permission}")
    shell("cmd", "location", "set-location-enabled", "true")
    fix(0)
    launch(TRAINING)
    open_run_screen()
    read_node("GPSで距離を、画面を閉じている間も計測します。", scroll=True, package=TRAINING)
    tap_label("屋外 GPS", scroll=True)
    tap_settings_control("今回の経路を端末に保存する")
    select_ten_minute_run_goal()
    tap_run_start()
    try:
        started = await_checkpoint(lambda value: value["phase"] == "running", "GPS never started")
    except AssertionError:
        report_gps_state()
        raise
    assert started["goalSeconds"] == GOAL_SECONDS and not started["goalNotified"]
    assert started["saveRoute"] is True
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
        assert len(locked.get("route", [])) >= 2, locked
        assert locked["runEvidence"]["segments"][-1][3] > 0 and "elapsedMillis" in locked["runEvidence"], locked
        test_location(36.0000, 141.0000)
        time.sleep(6)
        assert checkpoint()["distanceMeters"] - locked["distanceMeters"] < 100
    finally:
        wake_screen()

    tap_label("ラップ")
    await_checkpoint(lambda value: bool(value.get("manualLaps")), "Manual lap was not recorded")
    paused = notification_action("一時停止", "paused")
    fix(6)
    time.sleep(5)
    assert checkpoint()["distanceMeters"] == paused["distanceMeters"]
    assert checkpoint()["elapsedMillis"] == paused["elapsedMillis"]
    assert paused["goalSeconds"] == GOAL_SECONDS and not paused["goalNotified"]
    resumed = notification_action("再開", "running")
    assert resumed["id"] == started["id"]
    assert resumed["manualPausedMillis"] > 0, resumed

    accelerated_elapsed = advance_emulator_checkpoint(started["id"])
    launch(TRAINING)
    open_run_screen()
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
    open_run_screen()
    read_node("前回の計測を復元しました", exact=False, scroll=True)
    recovered_goal = await_checkpoint(lambda value: value["phase"] == "paused", "Achieved goal did not recover")
    assert recovered_goal["goalSeconds"] == GOAL_SECONDS and recovered_goal["goalNotified"]
    assert goal_notification_key() is None
    tap_label("計測を再開", scroll=True)
    await_checkpoint(lambda value: value["phase"] == "running" and value["elapsedMillis"] > reached["elapsedMillis"],
                     "Achieved goal could not resume after the notification was cleared")
    assert goal_notification_key() is None, "Recovered goal sent a duplicate Android notification"
    notification_action("終了", "finished")
    tap_label("記録を確認する", scroll=True)
    read_node("ランを保存", scroll=True, package=TRAINING)
    tap_label("保存する", scroll=True)
    read_node(("運動を記録しました", "自己ベスト更新！"), scroll=True, package=TRAINING)
    read_node("10分の時間目標 · 達成", exact=False, scroll=True, package=TRAINING)
    read_node("手動ラップ 1件", exact=False, scroll=True, package=TRAINING)
    tap_settings_control("経路だけ削除")
    read_node("ランの経路を削除しますか？", package=TRAINING)
    tap(read_node("削除する", package=TRAINING))
    read_node("経路を削除しました。", package=TRAINING)
    scroll_run_to_top()
    read_node("10分の時間目標 · 達成", exact=False, scroll=True, package=TRAINING)
    await_checkpoint_clear()
    print("Verified screen-off GPS distance, notification actions, recovery, and saving", flush=True)
    print("Verified restored 10-minute GPS goal notified once while the display was locked and saved as achieved", flush=True)
    print("Verified an opt-in saved route and a manual lap survived GPS recovery, then removed only the route", flush=True)


def open_run_screen():
    tap_label("運動")
    tap_label("ラン")


def scroll_run_to_top():
    width, height = map(int, re.findall(r"\d+x\d+", shell("wm", "size"))[-1].split("x"))
    for _ in range(3):
        shell("input", "swipe", str(width // 2), str(height // 3), str(width // 2), str(height * 3 // 4), "250")


def select_ten_minute_run_goal():
    tap_settings_control("10分")
    scroll_run_to_top()
    read_node("屋外 GPS · 10分", package=TRAINING)


def tap_run_start():
    scroll_run_to_top()
    tap_settings_control("計測を始める")


def verify_location_denial():
    for name in ("ACCESS_FINE_LOCATION", "ACCESS_COARSE_LOCATION"):
        permission = f"android.permission.{name}"
        shell("pm", "revoke", TRAINING, permission)
        shell("pm", "clear-permission-flags", TRAINING, permission, "user-set", "user-fixed")
    launch(TRAINING)
    open_run_screen()
    select_ten_minute_run_goal()
    tap_run_start()
    tap(read_node(("DON'T ALLOW", "DON’T ALLOW", "Don't allow", "Don’t allow", "許可しない")))
    read_node("時間を計測中", exact=False, scroll=True)
    read_node("一時停止", scroll=True)
    read_node("時間目標 10分", exact=False, scroll=True, package=TRAINING)
    read_node("残り時間", scroll=True, package=TRAINING)
    denied = await_checkpoint(lambda value: value.get("phase") == "running", "Denied GPS did not start a native timer")
    assert not denied["trackGps"] and denied["goalSeconds"] == GOAL_SECONDS and not denied["saveRoute"], denied
    tap_label("終了・保存", scroll=True)
    read_node("ランを保存", scroll=True)
    read_node("時間目標 10分", exact=False, scroll=True, package=TRAINING)
    tap_label("保存する", scroll=True)
    read_node("10分の時間目標 ·", exact=False, scroll=True, package=TRAINING)
    await_checkpoint_clear()
    print("Verified Android permission denial falls back to the run timer", flush=True)
    print("Verified Android permission denial preserves the selected 10-minute time goal", flush=True)


def verify_background_intervals():
    launch(TRAINING)
    open_run_screen()
    tap_settings_control("区間を組む")
    tap_settings_control("区間 1の秒数", exact=False)
    assert "mInputShown=true" in shell("dumpsys", "input_method"), "Android keyboard did not open for interval duration"
    shell("input", "keyevent", "KEYCODE_MOVE_END", *("KEYCODE_DEL",) * 5)
    shell("input", "text", "24")
    shell("input", "keyevent", "KEYCODE_BACK")
    tap_run_start()
    started = await_checkpoint(lambda value: value["phase"] == "running", "Interval GPS never started")
    assert started["intervalPlan"] == {"steps": [{"type": "run", "seconds": 24}, {"type": "walk", "seconds": 60}], "rounds": 4}
    await_interval_notification("走る", "歩く", seconds=10)
    shell("input", "keyevent", "KEYCODE_SLEEP")
    try:
        assert_screen_off()
        await_interval_notification("歩く", "走る")
        assert_screen_off()
    finally:
        wake_screen()
    tap_label("一時停止", scroll=True)
    paused = await_checkpoint(lambda value: value["phase"] == "paused", "Guided run did not pause")
    elapsed_seconds = paused["elapsedMillis"] // 1000
    remaining = 24 + 60 - elapsed_seconds
    assert 0 < remaining <= 60, paused
    await_interval_notification("歩く", "走る", seconds=10, paused_remaining=remaining)
    time.sleep(6)
    assert checkpoint()["elapsedMillis"] == paused["elapsedMillis"]
    await_interval_notification("歩く", "走る", seconds=5, paused_remaining=remaining)
    tap_label("終了・保存", scroll=True)
    tap_label("保存する", scroll=True)
    read_node("区間練習 · 1/8区間完了", exact=False, scroll=True, package=TRAINING)
    await_checkpoint_clear()
    print("Verified custom guided steps change in the screen-off Android notification, pause, and save", flush=True)


def verify_distance_goal():
    launch(TRAINING)
    open_run_screen()
    tap_settings_control("3 km")
    tap_run_start()
    started = await_checkpoint(lambda value: value["phase"] == "running", "Distance goal GPS never started")
    assert started["goalMeters"] == 3000 and not started["goalNotified"]

    def edit(run):
        run.update(elapsedMillis=1100000, distanceMeters=2990, lapDistanceMeters=990,
                   lapStartedAtActiveMillis=700000, lapSeconds=[350, 350], paceCue="1km",
                   paceCueVibration=True, lastPaceCueBucket=2)
        run.pop("runEvidence", None)

    edit_emulator_checkpoint(started["id"], edit)
    launch(TRAINING)
    open_run_screen()
    tap_label("計測を再開", scroll=True)
    await_checkpoint(lambda value: value["phase"] == "running", "Distance goal GPS never resumed")
    try:
        shell("input", "keyevent", "KEYCODE_SLEEP")
        assert_screen_off()
        fix(0)
        time.sleep(3.5)
        fix(1)
        time.sleep(3.5)
        fix(2)
        reached = await_checkpoint(lambda value: value["distanceMeters"] >= 3000 and value["goalNotified"]
                                   and value.get("lastPaceCueBucket") == 3,
                                   "Android location fixes did not cross the 3 km goal")
        assert reached["id"] == started["id"]
        assert reached["runEvidence"]["legacyLapCount"] == 2, reached
        await_goal_notification("ランの距離目標を達成", "3 kmに到達しました")
        assert_screen_off()
    finally:
        wake_screen()
    tap_label("終了・保存", scroll=True)
    tap_label("保存する", scroll=True)
    read_node("3 kmの距離目標 · 達成", exact=False, scroll=True, package=TRAINING)
    await_checkpoint_clear()
    print("Verified the signed app reached the 3 km goal from GPS fixes while locked and saved it", flush=True)


def verify_interval_denial():
    # The last test denied this permission on the same install. Reset Android's
    # prompt flags while retaining its saved run and other history.
    for name in ("ACCESS_FINE_LOCATION", "ACCESS_COARSE_LOCATION"):
        shell("pm", "clear-permission-flags", TRAINING, f"android.permission.{name}", "user-set", "user-fixed")
    launch(TRAINING)
    open_run_screen()
    tap_settings_control("ウォーク＆ラン")
    tap_run_start()
    tap(read_node(("DON'T ALLOW", "DON’T ALLOW", "Don't allow", "Don’t allow", "許可しない")))
    read_node("時間を計測中", exact=False, scroll=True)
    read_node("1 / 16 区間", scroll=True, package=TRAINING)
    read_node("次は歩く 60秒", scroll=True, package=TRAINING)
    denied = await_checkpoint(lambda value: value.get("phase") == "running", "Denied GPS did not start interval timer")
    assert not denied["trackGps"] and denied["intervalPlan"]["rounds"] == 8, denied
    tap_label("終了・保存", scroll=True)
    tap_label("保存する", scroll=True)
    read_node("/16区間完了", exact=False, scroll=True, package=TRAINING)
    await_checkpoint_clear()
    print("Verified denying Android location retains the walk/run timer and its saved interval count", flush=True)


def main():
    if "--stretch-only" in sys.argv:
        verify_stretch_entry()
        return
    if "--split-workout" in sys.argv:
        verify_split_workout()
        return
    if "--ui-only" in sys.argv:
        verify_mobile_actions()
        return
    if "--gps-only" in sys.argv:
        root_test_emulator()
    if "--gps-only" in sys.argv:
        adb("install", "-r", RELEASE)
        shell("cmd", "appops", "set", "com.android.shell", "android:mock_location", "allow")
        test_provider("add-test-provider", "gps", "--requiresSatellite")
        try:
            test_provider("set-test-provider-enabled", "gps", "true")
            verify_background_run()
            verify_background_intervals()
            verify_distance_goal()
            verify_location_denial()
            verify_interval_denial()
        finally:
            test_provider("remove-test-provider", "gps")
            shell("cmd", "appops", "set", "com.android.shell", "android:mock_location", "default")
    else:
        verify_upgrade()


if __name__ == "__main__":
    main()
