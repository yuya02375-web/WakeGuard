#!/usr/bin/env python3
"""Verify the camera counter through the signed app on a private Android emulator."""

import argparse
import subprocess
import time
from xml.etree import ElementTree

from verify_rep_lift_link import TRAINING, adb, launch, read_node, shell, tap, tap_label, visible_nodes


CAMERA = "android.permission.CAMERA"
CAMERA_TITLE = "カメラで回数を測る"
CONFIRM = "この回数を使う"


def open_camera(*, wait_for_title=True):
    tap_label("カメラで数える", scroll=True)
    if wait_for_title:
        read_node(CAMERA_TITLE, package=TRAINING)


def read_detected_count():
    deadline = time.monotonic() + 45
    while time.monotonic() < deadline:
        try:
            nodes = visible_nodes()
        except (ElementTree.ParseError, subprocess.SubprocessError):
            time.sleep(0.5)
            continue
        confirm = next((node for node in nodes if node.get("text") == CONFIRM), None)
        if confirm is not None and confirm.get("enabled") == "true":
            for node in nodes:
                label = node.get("content-desc") or ""
                value = node.get("text") or ""
                if "回" in label and value.isdigit() and int(value) > 0:
                    return int(value), confirm
        time.sleep(0.5)
    raise AssertionError("No complete repetition was detected in the camera video fixture")


def entered_count():
    for node in visible_nodes():
        value = node.get("text") or ""
        if node.get("class") == "android.widget.EditText" and value.isdigit():
            return int(value)
    raise AssertionError("The workout set did not receive a numeric rep count")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("apk", help="Path to the signed REP LIFT APK")
    parser.add_argument("--fixture-reps", action="store_true", help="The emulator's front camera plays a push-up fixture")
    args = parser.parse_args()

    # This test resets the app. A physical phone may have real workout history.
    assert any(shell("getprop", key) == "1" for key in ("ro.kernel.qemu", "ro.boot.qemu")), (
        "Run the camera test on a disposable emulator"
    )
    adb("install", "-r", args.apk)
    assert shell("pm", "clear", TRAINING) == "Success"
    launch(TRAINING)
    read_node("今日のトレーニング")
    tap(read_node("腕立て伏せ", exact=False, scroll=True))
    open_camera(wait_for_title=False)
    tap(read_node(("DON’T ALLOW", "DON'T ALLOW", "Don’t allow", "Don't allow", "許可しない")))
    read_node("カメラの利用が許可されていません", package=TRAINING)
    assert read_node(CONFIRM, package=TRAINING).get("enabled") == "false"
    tap_label("手動で入力")
    read_node("実際の回数", exact=False, scroll=True)
    print("Verified Android camera permission denial returns to the current manual set", flush=True)

    shell("pm", "grant", TRAINING, CAMERA)
    open_camera()
    if args.fixture_reps:
        shown, confirm = read_detected_count()
        tap(confirm)
        read_node("実績を記録", scroll=True)
        actual = entered_count()
        # An additional rep can arrive between reading the screen and pressing confirm.
        assert actual >= shown, f"Camera displayed {shown}, but only {actual} returned"
        tap_label("実績を記録", scroll=True)
        read_node(f"{actual}回", exact=False, scroll=True)
        print(f"Verified {actual} camera repetitions were returned and recorded in the workout set", flush=True)
    else:
        read_node("横から全身を映してください", package=TRAINING)
        time.sleep(2)
        assert read_node(CONFIRM, package=TRAINING).get("enabled") == "false"
        read_node("計測 0 回", package=TRAINING)
        tap_label("手動で入力")
        read_node("実際の回数", exact=False, scroll=True)
        print("Verified live camera keeps zero with no person and returns to manual input", flush=True)


if __name__ == "__main__":
    main()
