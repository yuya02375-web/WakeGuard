#!/usr/bin/env python3
"""Verify the camera counter through the signed app on a private Android emulator."""

import argparse
from io import BytesIO
from pathlib import Path
import re
import subprocess
import time
from xml.etree import ElementTree

from PIL import Image, ImageChops

from verify_rep_lift_link import TRAINING, adb, label_matches, launch, read_node, shell, tap, tap_label, visible_nodes


CAMERA = "android.permission.CAMERA"
CAMERA_TITLE = "カメラ計測・セット 1 / 1"
CAMERA_REVIEW = "セットを確認"
MANUAL = "手動で入力"
REP_INPUT = "実績の回数"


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
    tap_workout_action("カメラで計測")
    if wait_for_title:
        read_node(CAMERA_TITLE, package=TRAINING)


def read_detected_count(confirmation=CAMERA_REVIEW):
    deadline = time.monotonic() + 70
    while time.monotonic() < deadline:
        try:
            nodes = visible_nodes()
        except (ElementTree.ParseError, subprocess.SubprocessError):
            time.sleep(0.5)
            continue
        confirm = next((node for node in nodes if node.get("text") == confirmation), None)
        if confirm is not None and confirm.get("enabled") == "true" and has_visible_bounds(confirm):
            for node in nodes:
                label = node.get("content-desc") or ""
                value = node.get("text") or ""
                if "回" in label and value.isdigit() and int(value) > 0:
                    return int(value), confirm
        time.sleep(0.5)
    raise AssertionError("No complete repetition was detected in the camera video fixture")


def entered_count(*, minimum=0):
    for _ in range(8):
        try:
            nodes = visible_nodes()
        except (ElementTree.ParseError, subprocess.SubprocessError):
            time.sleep(.5)
            continue
        for node in nodes:
            if node.get("package") != TRAINING:
                continue
            for value in (node.get("text") or "", node.get("content-desc") or ""):
                described_count = re.fullmatch(rf"(\d+),\s*{REP_INPUT}", value)
                if described_count and int(described_count.group(1)) >= minimum:
                    return int(described_count.group(1))
                if node.get("class") == "android.widget.EditText" and value.isdigit() and int(value) >= minimum:
                    return int(value)
        time.sleep(.5)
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
    print_filtered("Android crash", r"AndroidRuntime:", "logcat", "-b", "crash", "-d", "-s", "AndroidRuntime:E")
    try:
        image = subprocess.check_output(["adb", "exec-out", "screencap", "-p"], timeout=15)
        Path("replift-camera-failure.png").write_bytes(image)
        with Image.open(BytesIO(image)) as screen:
            width, height = screen.size
            camera_crop = (width // 12, height * 7 // 20, width * 11 // 12, height * 11 // 20)
            reference = screen.crop(camera_crop).convert("RGB")
        for sample in range(1, 7):
            time.sleep(4)
            next_frame = subprocess.check_output(["adb", "exec-out", "screencap", "-p"], timeout=15)
            with Image.open(BytesIO(next_frame)) as screen:
                delta = ImageChops.difference(reference, screen.crop(camera_crop).convert("RGB")).getbbox()
                print(f"Camera preview sample {sample}: changed area {delta}", flush=True)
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
    print_filtered("Pose analysis diagnostics", r"repcamera",
                   "logcat", "-d", "-s", "RepCamera:D", "*:S")


def capture_preview(name, version=340):
    image = subprocess.check_output(["adb", "exec-out", "screencap", "-p"], timeout=15)
    Path(f"replift-camera-{version}-{name}.png").write_bytes(image)


def begin_pushups():
    read_node("今日", package=TRAINING)
    tap_label("運動")
    tap_workout_action("腕立て伏せ")
    read_node(REP_INPUT, exact=False)


def scroll_to_workout_top():
    width, height = map(int, re.findall(r"\d+x\d+", shell("wm", "size"))[-1].split("x"))
    x = str(width // 2)
    shell("input", "swipe", x, str(height // 3), x, str(height * 3 // 4), "450")


def verify_continuous_camera():
    tap_workout_action("セットを追加")
    scroll_to_workout_top()
    tap_workout_action("カメラで続けて計測")
    read_node("カメラ計測・セット 1 / 2", package=TRAINING)
    first, confirm = read_detected_count("セットを記録")
    print(f"Detected {first} repetitions in camera set 1", flush=True)
    capture_preview("video")
    tap(confirm)
    read_node("カメラ計測・セット 2 / 2", package=TRAINING)
    read_node("休憩 あと", exact=False, package=TRAINING)
    tap_label("休憩を終了")
    print("Rest cleared with the original camera preview still open", flush=True)
    second, confirm = read_detected_count("セットを確認")
    print(f"Detected {second} repetitions in camera set 2", flush=True)
    tap(confirm)

    read_node("筋トレを保存", package=TRAINING)
    confirmed = []
    for slot, detected in enumerate((first, second), start=1):
        item = read_node(f"{slot}セット目 · ", exact=False, scroll=True)
        display = (item.get("text") or "") + " " + (item.get("content-desc") or "")
        value = int(re.search(r"セット目 · (\d+)回", display).group(1))
        assert value >= detected, (slot, detected, value)
        confirmed.append(value)
    first = confirmed[0]
    tap_workout_action("腕立て伏せの1セット目を修正")
    read_node("腕立て伏せのセットを修正")
    numeric = next(node for node in visible_nodes()
                   if node.get("class") == "android.widget.EditText" and has_visible_bounds(node))
    tap(numeric)
    shell("input", "keyevent", "KEYCODE_MOVE_END")
    for _ in str(first):
        shell("input", "keyevent", "KEYCODE_DEL")
    shell("input", "text", str(first + 1))
    shell("input", "keyevent", "KEYCODE_BACK")
    tap_workout_action("修正を保存")
    read_node(f"1セット目 · {first + 1}回", exact=False, scroll=True)
    tap_workout_action("保存する")
    read_node("運動を記録しました", package=TRAINING)
    read_node("2セット", exact=False, scroll=True)
    print("Verified two native camera sets with one launch, rest, a review correction and workout save", flush=True)


def open_exercise_detail(label):
    tap_label("種目を探す", scroll=True)
    read_node("種目を探す", package=TRAINING)
    tap_workout_action(label, exact=False)
    read_node("フォームのポイント", package=TRAINING, scroll=True)


def verify_lunge_and_bridge():
    tap_label("筋トレに戻る")
    open_exercise_detail("リバースランジ")
    tap_label("カメラで練習", scroll=True)
    read_node("カメラ判定の練習", package=TRAINING)
    read_node("左 0 · 右 0", package=TRAINING)
    tap_label("フォームのポイント")
    read_node("後ろに引いた側", exact=False, package=TRAINING)
    tap_label("閉じる")
    tap_label("この種目を記録", scroll=True)
    tap_label("この下書きを閉じて始める", scroll=True)
    read_node("左の回数", exact=False, package=TRAINING)
    tap_label("左の回数を1増やす")
    tap_label("右を操作")
    tap_label("右の回数を1増やす")
    tap_label("右の回数を1増やす")
    open_camera()
    read_node("リバースランジ", package=TRAINING)
    read_node("目標 左右各", exact=False, package=TRAINING)
    read_node("左 1 · 右 2", package=TRAINING)
    tap_label("左1回・右2回を使う")
    tap_label("セットを記録")
    read_node("左1回 · 右2回", exact=False, scroll=True, package=TRAINING)

    scroll_to_workout_top()
    tap_label("筋トレに戻る")
    open_exercise_detail("ヒップリフト")
    tap_label("カメラで練習", scroll=True)
    read_node("カメラ判定の練習", package=TRAINING)
    read_node("ヒップリフト", package=TRAINING)
    tap_label("フォームのポイント")
    read_node("肩と足を床につけたまま", exact=False, package=TRAINING)
    read_node("計測 0 回", package=TRAINING)
    tap_label("閉じる")
    print("Verified Android camera entry and practice for reverse lunges and hip lifts, and left/right handoff", flush=True)


def verify_camera(args):
    # Keep the release-check viewport consistent across camera fixtures.
    shell("wm", "density", "320")
    shell("settings", "put", "secure", "show_ime_with_hard_keyboard", "1")
    if args.fixture_reps:
        shell("setprop", "log.tag.RepCamera", "DEBUG")
    if args.rotation is not None:
        shell("settings", "put", "system", "accelerometer_rotation", "0")
        shell("settings", "put", "system", "user_rotation", str(args.rotation // 90))
    adb("install", "-r", args.apk)
    assert shell("pm", "clear", TRAINING) == "Success"
    if args.baseline_preview:
        shell("pm", "grant", TRAINING, CAMERA)
    launch(TRAINING)
    begin_pushups()
    if args.baseline_preview:
        open_camera()
        read_node("横から全身を映してください", package=TRAINING)
        read_node("計測 0 回", package=TRAINING)
        capture_preview("empty", 331)
        return
    if args.fixture_knee:
        tap_workout_action("種目を変更")
        tap_workout_action("膝つき腕立て伏せに変更")
        scroll_to_workout_top()
    read_node(REP_INPUT, exact=False, scroll=True)
    open_camera(wait_for_title=False)
    tap(read_node(("DON’T ALLOW", "DON'T ALLOW", "Don’t allow", "Don't allow", "許可しない")))
    read_node("カメラの利用が許可されていません", package=TRAINING)
    assert read_node(CAMERA_REVIEW, package=TRAINING).get("enabled") == "false"
    tap_label(MANUAL)
    read_node(REP_INPUT, exact=False, scroll=True)
    assert entered_count() == 0
    print("Verified Android camera permission denial returns to the current manual set", flush=True)

    shell("pm", "grant", TRAINING, CAMERA)
    if args.fixture_reps:
        # Exercise both sets in the emulator's first authorized camera stream.
        verify_continuous_camera()
        return
    open_camera()
    read_node("目安 ", exact=False, package=TRAINING)
    if args.fixture_knee:
        exercise = "膝つき腕立て伏せ"
        read_node(exercise, package=TRAINING)
        shown, _ = read_detected_count()
        capture_preview("knee")
        tap(read_node("数えた", exact=False, package=TRAINING))
        read_node(REP_INPUT, exact=False, scroll=True)
        actual = entered_count(minimum=shown)
        # An additional repetition can finish while the handoff control is tapped.
        assert actual >= shown, f"Camera displayed {shown}, but only {actual} returned"
        tap_label("回数を1増やす")
        assert entered_count(minimum=actual + 1) == actual + 1
        tap_label("セットを記録")
        read_node(f"1セット目 · {actual + 1}回", exact=False, scroll=True)
        print(f"Verified {actual} video-detected repetitions of {exercise} return to an editable manual set", flush=True)
    else:
        waiting = ("最初の姿勢をとってください", "計測中") if args.fixture_still else "横から全身を映してください"
        read_node(waiting, package=TRAINING)
        time.sleep(2)
        assert read_node(CAMERA_REVIEW, package=TRAINING).get("enabled") == "false"
        read_node("計測 0 回", package=TRAINING)
        if not args.fixture_still:
            capture_preview("empty")
        tap_label(MANUAL)
        read_node(REP_INPUT, exact=False, scroll=True)
        subject = "a detected still pose" if args.fixture_still else "no person"
        print(f"Verified live camera keeps zero with {subject} and returns to manual input", flush=True)
        if not args.fixture_still:
            tap_label("回数を1増やす")
            tap_label("回数を1増やす")
            open_camera()
            read_node("計測 2 回", package=TRAINING)
            tap_label("数えた2回を使う")
            assert entered_count(minimum=2) == 2
            verify_lunge_and_bridge()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("apk", help="Path to the signed REP LIFT APK")
    fixtures = parser.add_mutually_exclusive_group()
    fixtures.add_argument("--fixture-reps", action="store_true", help="The front camera plays a push-up video")
    fixtures.add_argument("--fixture-knee", action="store_true", help="The front camera plays a knee push-up video")
    fixtures.add_argument("--fixture-still", action="store_true", help="The front camera sees one static push-up pose")
    fixtures.add_argument("--baseline-preview", action="store_true", help="Capture the previous signed camera in the empty fixture")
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
