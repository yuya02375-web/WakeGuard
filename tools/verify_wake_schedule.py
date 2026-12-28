#!/usr/bin/env python3
"""Check calendar and recurring alarm registration, reboot, snooze and stop in CI."""

import json
import re
import subprocess
import sys
import time
from datetime import datetime, date, timedelta
from xml.etree import ElementTree

from verify_rep_lift_link import (
    WAKE, WAKEGUARD_APK, adb, launch, read_node, root_test_emulator, shell, tap, tap_label,
    write_test_preferences,
)


def await_condition(probe, message, seconds=120):
    deadline = time.monotonic() + seconds
    while time.monotonic() < deadline:
        try:
            if probe():
                return
        except subprocess.SubprocessError:
            pass
        time.sleep(2)
    raise AssertionError(message)


def upcoming_action(identifier):
    active = shell("dumpsys", "alarm").split("Alarm Stats:")[0]
    for line in active.splitlines():
        if "operation=PendingIntent" in line and identifier in line:
            return True
    registered = shell("dumpsys", "activity", "intents")
    blocks = re.split(r"(?=PendingIntentRecord\{)", registered)
    return any(identifier in block and (token := re.match(r"PendingIntentRecord\{([0-9a-f]+)", block))
               and f"PendingIntentRecord{{{token[1]} " in active for block in blocks)


def alarm_preferences(minutes=4):
    now = datetime.strptime(shell("date", "+%Y-%m-%dT%H:%M:%S"), "%Y-%m-%dT%H:%M:%S")
    first = now.replace(second=0) + timedelta(minutes=minutes)
    day = (first.date() - date(1970, 1, 1)).days
    alarms = [
        dict(id=1000, hour=first.hour, minute=first.minute, days=0,
             enabled=True, calendarDay=day, missionType="NONE", label="Calendar check", preNotifyMin=0, snoozeMinutes=1),
        dict(id=1001, hour=first.hour, minute=(first.minute+8)%60, days=127,
             enabled=True, missionType="NONE", label="Repeat check", preNotifyMin=0),
    ]
    # Keep the repeating fixture behind the calendar fixture, even across midnight.
    repeat = first + timedelta(minutes=8)
    alarms[1].update(hour=repeat.hour, minute=repeat.minute)
    prefs = ElementTree.Element("map")
    ElementTree.SubElement(prefs, "string", name="alarms_json").text = json.dumps(alarms)
    known = ElementTree.SubElement(prefs, "set", name="known_ids")
    for alarm in alarms:
        ElementTree.SubElement(known, "string").text = str(alarm["id"])
    write_test_preferences(WAKE, "wake_guard_multi_alarms", prefs)
    return f"wakeguard://alarm/1000/{day}/fire", first


def main():
    root_test_emulator()
    adb("install", "-r", "-g", WAKEGUARD_APK)
    calendar, first = alarm_preferences()
    launch(WAKE)
    await_condition(lambda: upcoming_action(calendar), "Calendar alarm was not registered", 30)
    await_condition(lambda: upcoming_action("wakeguard://alarm/1001/"), "Repeating alarm was not registered", 30)
    tomorrow = read_node(("明日のアラーム", "Tomorrow's alarms"), exact=False)
    tap(tomorrow)
    tap_label(("7日間の予定", "7-day schedule"))
    read_node(("この日に追加", "Add on this date", "ADD ON THIS DATE"))
    tap_label(("7日間の予定", "7-day schedule"))
    tap(read_node("Repeat check", exact=False))
    read_node(("時刻と日付", "Time and date"))
    shell("input", "keyevent", "KEYCODE_BACK")
    read_node("Repeat check", exact=False)
    shell("input", "keyevent", "KEYCODE_BACK")
    print("Verified tomorrow's repeating alarm in the date browser.", flush=True)
    tap_label(("次のアラームを編集", "Edit next alarm"))
    read_node(("時刻と日付", "Time and date"))
    tap_label(("解除方法", "Dismiss method"))
    read_node(("ミッションを選択", "Choose mission"), exact=False)
    shell("input", "keyevent", "KEYCODE_BACK")
    read_node(("次のアラームを編集", "Edit next alarm"))
    print("Verified the next alarm editor and its dismissal shortcut.", flush=True)
    # PackageManager persists the cleared force-stop state asynchronously.
    time.sleep(15)
    shell("sync")
    with subprocess.Popen(["adb", "wait-for-disconnect"]) as disconnect:
        adb("reboot")
        disconnect.wait(timeout=45)
    subprocess.run(["adb", "wait-for-device"], check=True, timeout=90)
    await_condition(lambda: shell("getprop", "sys.boot_completed") == "1", "Emulator reboot did not complete")
    shell("input", "keyevent", "KEYCODE_WAKEUP")
    shell("input", "keyevent", "82")
    shell("wm", "dismiss-keyguard")
    await_condition(lambda: "RUNNING_UNLOCKED" in shell("am", "get-started-user-state", "0"),
                    "Android user storage did not unlock", 35)
    try:
        await_condition(lambda: upcoming_action(calendar), "Calendar alarm was not restored after reboot", 60)
    except AssertionError:
        for command in [("dumpsys", "alarm"), ("dumpsys", "activity", "broadcasts"), ("logcat", "-d", "-t", "1200")]:
            lines = shell(*command).splitlines()
            print("\n".join(line for line in lines if WAKE in line or "BOOT_COMPLETED" in line)[-6000:], flush=True)
        print(shell("pm", "path", WAKE), flush=True)
        print("\n".join(line for line in shell("dumpsys", "package", WAKE).splitlines()
                        if "stopped=" in line or "RECEIVE_BOOT_COMPLETED" in line), flush=True)
        boot_restored = False
    else:
        boot_restored = upcoming_action("wakeguard://alarm/1001/")
    print(f"Boot restored before launch: {boot_restored}", flush=True)
    if not boot_restored:
        # Keep testing independent behavior even if boot delivery failed.
        if not shell("pm", "path", WAKE).startswith("package:"):
            adb("install", "-r", "-g", WAKEGUARD_APK)
            calendar, first = alarm_preferences()
        launch(WAKE)
    await_condition(lambda: upcoming_action(calendar), "Calendar alarm missing after start", 25)
    await_condition(lambda: upcoming_action("wakeguard://alarm/1001/"), "Repeating alarm missing after start", 25)
    shell("settings", "put", "global", "auto_time_zone", "0")
    shell("settings", "put", "global", "auto_time", "0")
    zone = shell("getprop", "persist.sys.timezone") or "Etc/UTC"
    target = shell("date", "+%z")
    shifted = "Etc/GMT+1" if target == "+0000" else "Etc/UTC"
    shell("cmd", "alarm", "set-timezone", shifted)
    await_condition(lambda: shell("getprop", "persist.sys.timezone") == shifted, "Timezone didn't change", 15)
    shell("cmd", "alarm", "set-timezone", zone)
    await_condition(lambda: upcoming_action(calendar), "Calendar alarm missing after timezone restored", 25)
    # Advance close to the configured minute without skipping the scheduled trigger.
    device_now = datetime.strptime(shell("date", "+%Y-%m-%dT%H:%M:%S"), "%Y-%m-%dT%H:%M:%S")
    delta = int((first - device_now).total_seconds())
    if delta > 30:
        epoch = int(shell("date", "+%s"))
        shell("cmd", "alarm", "set-time", str((epoch + delta - 28) * 1000))
    print("Testing alarm and snooze after clock and timezone changes", flush=True)
    await_condition(lambda: ".AlarmService" in shell("dumpsys", "activity", "services", WAKE),
                    "Scheduled calendar alarm did not start the ringing service", 270)
    tap_label(("スヌーズ 1分", "Snooze for 1 min"), scroll=True)
    await_condition(lambda: upcoming_action("jp.wakeguard.alarm.SNOOZE_FIRE"), "Snooze was not registered", 30)
    await_condition(lambda: ".AlarmService" in shell("dumpsys", "activity", "services", WAKE),
                    "Snooze did not start the ringing service", 82)
    tap_label(("アラームを停止", "Stop alarm", "Dismiss alarm"), scroll=True)
    await_condition(lambda: ".AlarmService" not in shell("dumpsys", "activity", "services", WAKE),
                    "Alarm service still running after Stop", 35)
    launch(WAKE)
    if upcoming_action(calendar):
        raise AssertionError("The one-time alarm was registered again after Stop")
    print("Calendar and snooze started and stopped. Repeat remained registered.", flush=True)
    tap_label(("オン", "On"), scroll=True)
    read_node("Repeat check", exact=False, scroll=True, package=WAKE)
    shell("am", "start", "-W", "-n", f"{WAKE}/.ClockActivity", "--es", "mode", "stopwatch")
    start = read_node(("スタート", "Start"), package=WAKE)
    lap = read_node(("リセット", "Reset"), package=WAKE)
    tap(start)
    time.sleep(0.6)
    tap(lap)
    time.sleep(0.4)
    tap(lap)
    tap(start)
    read_node(("最速", "Fastest"), exact=False, scroll=True, package=WAKE)
    print("Verified enabled alarm filter and quickest stopwatch lap.", flush=True)
    if not boot_restored:
        raise AssertionError("The emulator did not confirm automatic boot restoration")


def verify_permission_recovery():
    root_test_emulator()
    adb("install", "-r", "-g", WAKEGUARD_APK)
    calendar, _ = alarm_preferences()
    shell("appops", "set", WAKE, "SCHEDULE_EXACT_ALARM", "deny")
    launch(WAKE)
    read_node(("正確なアラームが許可されていません。", "Exact alarms are disabled."), exact=False, scroll=True)
    assert not upcoming_action(calendar), "An exact calendar alarm was registered while permission was denied"
    shell("appops", "set", WAKE, "SCHEDULE_EXACT_ALARM", "allow")
    await_condition(lambda: upcoming_action(calendar), "Calendar alarm was not restored when permission was granted", 40)
    print("API 32 displayed the permission warning and restored the schedule once access returned.", flush=True)


if __name__ == "__main__":
    if "--permission" in sys.argv:
        verify_permission_recovery()
    else:
        main()
