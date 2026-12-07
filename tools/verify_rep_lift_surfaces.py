#!/usr/bin/env python3
"""Verify the signed REP LIFT home widget and plan reminders on Android."""

from datetime import date, datetime, time as clock_time, timedelta
import json
import re
import subprocess
import sys
import time
from xml.etree import ElementTree

from verify_rep_lift_link import (
    TRAINING, adb, label_matches, launch, read_node, root_test_emulator, save_run, shell,
    tap_label, tap_settings_control, visible_nodes, write_test_preferences,
)


PREFS = "homeSurfaces"
PREFS_PATH = f"/data/user/0/{TRAINING}/shared_prefs/{PREFS}.xml"
REMIND = f"{TRAINING}.WORKOUT_REMINDER"
WIDGET = f"{TRAINING}.RepLiftHomeWidget"
RECEIVER = f"{TRAINING}/.WorkoutReminderReceiver"
NOTIFICATION = f"|{TRAINING}|7308|"


def native_preferences():
    return ElementTree.fromstring(shell("cat", PREFS_PATH))


def await_value(read, expected, description):
    deadline = time.monotonic() + 14
    value = None
    while time.monotonic() < deadline:
        try:
            value = read()
        except (ElementTree.ParseError, ValueError, subprocess.SubprocessError):
            pass
        if expected(value):
            return value
        time.sleep(0.5)
    raise AssertionError(f"{description}: {value!r}")


def native_summary():
    snapshot = native_preferences().find("string[@name='snapshot']")
    return json.loads(snapshot.text) if snapshot is not None and snapshot.text else {}


def phone_time():
    return datetime.fromisoformat(shell("date", "+%Y-%m-%dT%H:%M:%S%z"))


def reminder_alarms():
    header = re.compile(r"^\s*RTC_WAKEUP #\d+: Alarm\{[^\n]*\borigWhen (\d{13})\b[^\n]*\}$")
    lines = shell("dumpsys", "alarm").splitlines()
    return [
        int(match[1]) for line, tag in zip(lines, lines[1:])
        if (match := header.match(line)) and tag.lstrip().startswith("tag=") and REMIND in tag
    ]


def await_alarm(day, target, zone):
    instant = datetime.combine(date.fromisoformat(day), clock_time.fromisoformat(target), zone)
    epoch_ms = int(instant.timestamp() * 1000)
    await_value(reminder_alarms, lambda alarms: alarms == [epoch_ms], f"Missing reminder scheduled for {day} {target}")


def invoke_surface(suffix):
    shell("am", "start", "-W", "-f", "0x34000000", "-n", f"{TRAINING}/.MainActivity", "-a", f"{TRAINING}.{suffix}")


def verify_home():
    providers = shell("dumpsys", "appwidget")
    assert WIDGET in providers or f"{TRAINING}/.RepLiftHomeWidget" in providers, "REP LIFT widget is missing from Android's provider registry"
    tap_label("予定")
    tap_label("プランを作る", scroll=True)
    tap_label("部位・器具へ", scroll=True)
    tap_label("曜日・初週へ", scroll=True)
    tap_label("プランを確認する", scroll=True)
    tap_label("このプランを始める", scroll=True)
    summary = await_value(native_summary, lambda value: value and len(value.get("days", [])) >= 16,
                          "A full eight-week plan was not sent to Android's home surfaces")
    assert summary["day"] == phone_time().date().isoformat() and summary["day"] in summary["days"]
    assert summary["primary"] == "筋トレ" and summary["reminders"]["enabled"] is False, summary
    invoke_surface("OPEN_TODAY")
    read_node("始める", scroll=True, package=TRAINING)
    save_run(13)
    invoke_surface("OPEN_LAST_RUN")
    read_node("記録を修正", scroll=True, package=TRAINING)
    read_node("13:00", exact=False, scroll=True, package=TRAINING)
    shell("am", "force-stop", TRAINING)
    invoke_surface("OPEN_LAST_RUN")
    read_node("記録を修正", scroll=True, package=TRAINING)
    read_node("13:00", exact=False, scroll=True, package=TRAINING)
    print("Verified the registered Android widget and both widget destinations, including latest run from a cold start", flush=True)


def native_alarm_fixture(summary, planned_day, target, quiet_start, quiet_end):
    prefs = ElementTree.Element("map")
    fixture = {**summary, "days": [planned_day], "reminders": {
        "enabled": True, "time": target, "quietStart": quiet_start, "quietEnd": quiet_end,
    }}
    ElementTree.SubElement(prefs, "string", name="snapshot").text = json.dumps(fixture, ensure_ascii=False)
    write_test_preferences(TRAINING, PREFS, prefs)


def broadcast(action):
    result = shell("am", "broadcast", "--include-stopped-packages", "--user", "0", "-n", RECEIVER, "-a", action)
    assert "Broadcast completed" in result and "Permission Denial" not in result, result


def is_reminder_posted():
    return NOTIFICATION in shell("cmd", "notification", "list")


def verify_reminders():
    invoke_surface("OPEN_TODAY")
    read_node("始める", scroll=True, package=TRAINING)
    tap_label("設定")
    tap_label("画面と合図", scroll=True)
    tap_settings_control("予定がある日に知らせる")
    tap_settings_control("通知設定を保存")
    summary = await_value(native_summary, lambda value: value and value.get("reminders", {}).get("enabled") is True,
                          "Reminder settings did not reach the Android preferences")
    assert summary["reminders"] == {"enabled": True, "time": "18:00", "quietStart": "22:00", "quietEnd": "07:00"}
    now = phone_time()
    planned = next(day for day in summary["days"]
                   if datetime.combine(date.fromisoformat(day), clock_time(18), now.tzinfo) > now)
    await_alarm(planned, "18:00", now.tzinfo)

    # Keep the real schedule, but request a time inside the overnight quiet period.
    future_day = next(day for day in summary["days"] if day > now.date().isoformat())
    native_alarm_fixture(summary, future_day, "03:00", "22:00", "07:00")
    broadcast(f"{TRAINING}.VERIFY_RESCHEDULE")
    await_alarm(future_day, "07:00", now.tzinfo)

    # Deliver a test alarm inside quiet hours, then repeat with quiet hours turned off.
    now = phone_time()
    today = now.date().isoformat()
    quiet_start = (now - timedelta(minutes=10)).strftime("%H:%M")
    quiet_end = (now + timedelta(minutes=10)).strftime("%H:%M")
    native_alarm_fixture(summary, today, "18:00", quiet_start, quiet_end)
    broadcast(REMIND)
    assert not is_reminder_posted(), "Android showed a plan notification during quiet hours"
    native_alarm_fixture(summary, today, "18:00", "00:00", "00:00")
    broadcast(REMIND)
    await_value(is_reminder_posted, bool, "No Android plan notification outside quiet hours")
    delivered = native_preferences().find("string[@name='deliveredReminderDay']")
    assert delivered is not None and delivered.text == today, "Reminder delivery was not recorded for the scheduled day"
    print("Verified reminder settings, native AlarmManager time, overnight quiet-hour rescheduling and notification suppression", flush=True)


def verify_shortcuts():
    registered = shell("dumpsys", "shortcut")
    assert TRAINING in registered and "id=workout" in registered and "id=run" in registered, registered
    invoke_surface("OPEN_WORKOUT")
    tap_label("始める", scroll=True)
    read_node("実績の回数", exact=False, package=TRAINING)
    invoke_surface("OPEN_RUN")
    read_node("計測を始める", package=TRAINING)
    assert not any(label_matches(node, "一時停止", exact=True) for node in visible_nodes())
    shell("am", "force-stop", TRAINING)
    invoke_surface("OPEN_WORKOUT")
    read_node("実績の回数", exact=False, package=TRAINING)
    print("Verified registered Android shortcuts, idle run preparation, and cold opening of a durable workout", flush=True)


def main():
    root_test_emulator()
    apk = sys.argv[1] if len(sys.argv) > 1 else "android-release/REP-LIFT-3.0.0.apk"
    adb("install", "-r", apk)
    assert shell("pm", "clear", TRAINING) == "Success"
    shell("wm", "density", "320")
    shell("settings", "put", "secure", "show_ime_with_hard_keyboard", "1")
    shell("pm", "grant", TRAINING, "android.permission.POST_NOTIFICATIONS")
    launch(TRAINING)
    verify_home()
    verify_reminders()
    verify_shortcuts()


if __name__ == "__main__":
    main()
