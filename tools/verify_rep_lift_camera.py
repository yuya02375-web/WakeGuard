#!/usr/bin/env python3
"""Verify the camera counter through the signed app on a private Android emulator."""

import argparse
from pathlib import Path
import re
import subprocess
import time
from xml.etree import ElementTree

from verify_rep_lift_link import TRAINING, adb, label_matches, launch, read_node, shell, tap, tap_label, visible_nodes


CAMERA = "android.permission.CAMERA"
CAMERA_TITLE = "カメラで回数を測る"
CONFIRM = "この回数を使う"


def has_visible_bounds(node):
    coords = tuple(map(int, re.findall(r"-?\d+", node.get("bounds", ""))))
    return len(coords) == 4 and coords[2] > coords[0] and coords[3] > coords[1]


def tap_workout_action(label, *, exact=True):
    width, height = map(int, re.findall(r"\d+x\d+", shell("wm", "size"))[-1].split("x"))
    for attempt in range(16):
        try:
            nodes = visible_nodes()
        except (ElementTree.ParseError, subprocess.SubprocessError):
            time.sleep(0.6)
            continue
        matches = [node for node in nodes if node.get("package") == TRAINING
                   and label_matches(node, label, exact) and (node.get("clickable") == "true" or not exact)
                   and has_visible_bounds(node)]
        if matches:
            node = matches[0]
            x1, y1, x2, y2 = map(int, re.findall(r"-?\d+", node.get("bounds")))
            center = (y1 + y2) // 2
            if height // 8 < center < height * 4 // 5:
                print(f"Tapping {label} at {(x1 + x2) // 2}, {center}", flush=True)
                tap(node)
                return
            direction = -1 if center > height * 4 // 5 else 1
        else:
            direction = -1
        if attempt % 2 == 1:
            x = str(width // 2)
            shell("input", "swipe", x, str(height // 2), x, str(height // 2 + direction * height // 9), "440")
        time.sleep(0.6)
    raise AssertionError(f"No visible clickable workout action matched {label!r}")


def open_camera(*, wait_for_title=True):
    tap_workout_action("カメラで数える")
    if wait_for_title:
        read_node(CAMERA_TITLE, package=TRAINING)


def read_detected_count():
    deadline = time.monotonic() + 70
    while time.monotonic() < deadline:
        try:
            nodes = visible_nodes()
        except (ElementTree.ParseError, subprocess.SubprocessError):
            time.sleep(0.5)
            continue
        confirm = next((node for node in nodes if node.get("text") == CONFIRM), None)
        if confirm is not None and confirm.get("enabled") == "true" and has_visible_bounds(confirm):
            for node in nodes:
                label = node.get("content-desc") or ""
                value = node.get("text") or ""
                if "回" in label and value.isdigit() and int(value) > 0:
                    return int(value), confirm
        time.sleep(0.5)
    raise AssertionError("No complete repetition was detected in the camera video fixture")


def entered_count():
    for node in visible_nodes():
        for value in (node.get("text") or "", node.get("content-desc") or ""):
            described_count = re.fullmatch(r"(\d+),\s*実際の回数", value)
            if described_count:
                return int(described_count.group(1))
            if node.get("class") == "android.widget.EditText" and value.isdigit():
                return int(value)
    raise AssertionError("The workout set did not receive a numeric rep count")


def print_filtered(title, pattern, *command):
    try:
        source = adb(*command)
    except subprocess.SubprocessError as failure:
        print(f"Could not collect {title}: {failure}", flush=True)
        return
    lines = [line for line in source.splitlines() if re.search(pattern, line, re.IGNORECASE)]
    print(f"{title}:\n" + "\n".join(lines[-100:]), flush=True)


def capture_diagnostics():
    try:
        image = subprocess.check_output(["adb", "exec-out", "screencap", "-p"], timeout=15)
        Path("replift-camera-failure.png").write_bytes(image)
        for node in visible_nodes():
            label = node.get("text") or node.get("content-desc") or ""
            if label:
                print(f"Visible {node.get('package')} {node.get('bounds')}: {label}", flush=True)
    except (ElementTree.ParseError, OSError, subprocess.SubprocessError) as failure:
        print(f"Could not collect the screen: {failure}", flush=True)
    print_filtered("Camera device", r"facing|orientation|camera id|active camera|client package|replift",
                   "shell", "dumpsys", "media.camera")
    print_filtered("Display rotation", r"mRotation=|rotation=|mCurrentAppOrientation|mCurrentFocus",
                   "shell", "dumpsys", "window", "displays")
    print_filtered("Camera logs", r"repcamera|camerax|cameraservice|camera2cameraimpl|mlkit|jank|fatal exception",
                   "logcat", "-d", "-t", "1200")


def verify_camera(args):
    # Keep the release-check viewport consistent across camera fixtures.
    shell("wm", "density", "320")
    if args.rotation is not None:
        shell("settings", "put", "system", "accelerometer_rotation", "0")
        shell("settings", "put", "system", "user_rotation", str(args.rotation // 90))
    adb("install", "-r", args.apk)
    assert shell("pm", "clear", TRAINING) == "Success"
    launch(TRAINING)
    read_node("今日のトレーニング")
    if args.fixture_knee:
        tap_workout_action("膝つき腕立て伏せ", exact=False)
        read_node("この種目を記録")
        tap_workout_action("この種目を記録")
    elif args.fixture_reps or args.fixture_still:
        tap_workout_action("腕立て伏せ 上半身")
    else:
        tap_workout_action("筋トレを始める")
    read_node("実際の回数", exact=False, scroll=True)
    open_camera(wait_for_title=False)
    tap(read_node(("DON’T ALLOW", "DON'T ALLOW", "Don’t allow", "Don't allow", "許可しない")))
    read_node("カメラの利用が許可されていません", package=TRAINING)
    assert read_node(CONFIRM, package=TRAINING).get("enabled") == "false"
    tap_label("手動で入力")
    read_node("実際の回数", exact=False, scroll=True)
    print("Verified Android camera permission denial returns to the current manual set", flush=True)

    shell("pm", "grant", TRAINING, CAMERA)
    open_camera()
    read_node("目安 ", exact=False, package=TRAINING)
    if args.fixture_reps or args.fixture_knee:
        exercise = "膝つき腕立て伏せ" if args.fixture_knee else "腕立て伏せ"
        read_node(exercise, package=TRAINING)
        shown, confirm = read_detected_count()
        tap(confirm)
        read_node("実績を記録", scroll=True)
        actual = entered_count()
        # An additional rep can arrive between reading the screen and pressing confirm.
        assert actual >= shown, f"Camera displayed {shown}, but only {actual} returned"
        print(f"Verified {actual} camera repetitions prefilled the Android workout set", flush=True)
        tap_workout_action("実績を記録")
        read_node(f"1セット目 · {actual}回", exact=False, scroll=True)
        print(f"Verified {actual} camera repetitions of {exercise} were returned and recorded in the workout set", flush=True)
    else:
        waiting = ("最初の姿勢をとってください", "計測中") if args.fixture_still else "横から全身を映してください"
        read_node(waiting, package=TRAINING)
        time.sleep(2)
        assert read_node(CONFIRM, package=TRAINING).get("enabled") == "false"
        read_node("計測 0 回", package=TRAINING)
        tap_label("手動で入力")
        read_node("実際の回数", exact=False, scroll=True)
        subject = "a detected still pose" if args.fixture_still else "no person"
        print(f"Verified live camera keeps zero with {subject} and returns to manual input", flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("apk", help="Path to the signed REP LIFT APK")
    fixtures = parser.add_mutually_exclusive_group()
    fixtures.add_argument("--fixture-reps", action="store_true", help="The front camera plays a push-up video")
    fixtures.add_argument("--fixture-knee", action="store_true", help="The front camera plays a knee push-up video")
    fixtures.add_argument("--fixture-still", action="store_true", help="The front camera sees one static push-up pose")
    parser.add_argument("--rotation", type=int, choices=(0, 90, 180, 270), help="Force a display rotation for the camera fixture")
    args = parser.parse_args()

    # This test resets the app. A physical phone may have real workout history.
    assert any(shell("getprop", key) == "1" for key in ("ro.kernel.qemu", "ro.boot.qemu")), (
        "Run the camera test on a disposable emulator"
    )
    try:
        verify_camera(args)
    except Exception:
        capture_diagnostics()
        raise


if __name__ == "__main__":
    main()
