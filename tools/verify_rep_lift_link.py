#!/usr/bin/env python3
"""Smoke-check two separately signed APKs on the Android emulator."""

from io import BytesIO
import re
import subprocess
import time
from datetime import date, timedelta
from pathlib import Path
from xml.etree import ElementTree
from PIL import Image, ImageChops

TRAINING = "jp.replift.training"
WAKE = "jp.wakeguard.alarm"
REP_LIFT_APK = "android-release/REP-LIFT-3.11.0.apk"
WAKEGUARD_APK = "test-apks/WakeGuard-2.17.63-link.apk"
LEGACY_WAKEGUARD_APK = "test-apks/WakeGuard-2.17.55-link.apk"
WAKE_PROVIDER = f"{WAKE}/.RepLiftProgressProvider"
SCATTERED_WAKE_DAYS = [*range(1, 9), *range(44, 65), *range(70, 112, 2)]


def adb(*args):
    return subprocess.check_output(["adb", *args], text=True, timeout=45).strip()


def shell(*args):
    return adb("shell", *args)


def root_test_emulator():
    for _ in range(7):
        try:
            adb("wait-for-device")
            if not any(shell("getprop", prop) == "1" for prop in ("ro.kernel.qemu", "ro.boot.qemu")):
                raise AssertionError("Run the verifier on the private disposable emulator")
            if shell("id", "-u") == "0":
                return
            adb("root")
            adb("wait-for-device")
            if shell("id", "-u") == "0":
                return
        except subprocess.SubprocessError:
            pass
        time.sleep(0.8)
    raise AssertionError("The private test emulator did not become root-ready")


def launch(package):
    shell("am", "force-stop", package)
    shell("am", "start", "-W", "-n", f"{package}/.MainActivity")


def visible_nodes():
    output = shell("uiautomator", "dump", "/sdcard/replift-ui.xml")
    if "dumped to:" not in output:
        raise ElementTree.ParseError("Android accessibility hierarchy was not available")
    xml = shell("cat", "/sdcard/replift-ui.xml")
    return list(ElementTree.fromstring(xml).iter("node"))


def label_matches(node, label, exact):
    return any(
        value == label if exact else label in value
        for value in (node.get("text") or "", node.get("content-desc") or "")
    )


def has_screen_bounds(node):
    bounds = tuple(map(int, re.findall(r"-?\d+", node.get("bounds", ""))))
    return len(bounds) == 4 and bounds[2] > bounds[0] and bounds[3] > bounds[1]


def read_node(label, *, exact=True, scroll=False, package=None):
    labels = (label,) if isinstance(label, str) else label
    last = []
    for attempt in range(8 if scroll else 6):
        try:
            nodes = visible_nodes()
        except (subprocess.SubprocessError, ElementTree.ParseError):
            time.sleep(0.6)
            continue
        last = nodes
        for node in nodes:
            if (not scroll or has_screen_bounds(node)) and (package is None or node.get("package") == package) and any(
                    label_matches(node, wanted, exact) for wanted in labels):
                return node
        if scroll and attempt in (1, 3, 5):
            size = re.findall(r"\d+x\d+", shell("wm", "size"))[-1].split("x")
            width, height = map(int, size)
            shell("input", "swipe", str(width // 2), str(height * 6 // 8),
                  str(width // 2), str(height * 3 // 8), "400")
        time.sleep(0.6)
    labels = sorted({node.get("text") or node.get("content-desc") or "" for node in last})
    raise AssertionError(f"Missing UI label {label!r}. Visible labels: {labels}")


def verify_portrait_motion(node, name):
    bounds = tuple(map(int, re.findall(r"\d+", node.attrib["bounds"])))
    assert bounds[2] > bounds[0] and bounds[3] > bounds[1]
    frames = []
    for _ in range(10):
        raw = subprocess.check_output(["adb", "exec-out", "screencap", "-p"], timeout=15)
        with Image.open(BytesIO(raw)) as screen:
            frames.append(screen.crop(bounds).convert("RGB"))
        time.sleep(0.11)
    first, *rest = frames
    differences = [ImageChops.difference(first, frame).getbbox() for frame in rest]
    assert any(diff and (diff[2] - diff[0]) * (diff[3] - diff[1]) >= 24 for diff in differences), name
    first.save(f"{name}.gif", save_all=True, append_images=rest, duration=180, loop=0)
    print(f"Verified changing sprite pixels in {name}", flush=True)


def tap(node):
    x1, y1, x2, y2 = map(int, re.findall(r"\d+", node.attrib["bounds"]))
    assert x2 > x1 and y2 > y1, f"Invisible control: {node.attrib}"
    shell("input", "tap", str((x1 + x2) // 2), str((y1 + y2) // 2))


def tap_label(label, *, scroll=False):
    tap(read_node(label, scroll=scroll))


def tap_settings_control(label, *, exact=True):
    """Only tap settings content inside the actual WebView scrollport."""
    width, height = map(int, re.findall(r"\d+x\d+", shell("wm", "size"))[-1].split("x"))
    nodes = []
    for _ in range(9):
        try:
            nodes = visible_nodes()
        except (subprocess.SubprocessError, ElementTree.ParseError):
            time.sleep(0.4)
            continue
        nav = next((node for node in nodes if node.get("package") == TRAINING and
                    label_matches(node, "メイン", True) and has_screen_bounds(node)), None)
        safe_bottom = min(height * 4 // 5, int(re.findall(r"-?\d+", nav.get("bounds"))[1]) - 6) if nav is not None else height * 4 // 5
        matches = [node for node in nodes if node.get("package") == TRAINING and
                   label_matches(node, label, exact) and has_screen_bounds(node)]
        direction = -1
        if matches:
            x1, y1, x2, y2 = map(int, re.findall(r"-?\d+", matches[0].get("bounds")))
            top = max(y1, height // 8)
            bottom = min(y2, safe_bottom)
            if bottom - top > 14:
                x, y = (x1 + x2) // 2, (top + bottom) // 2
                print(f"Tapping {label} inside settings at {x}, {y}", flush=True)
                shell("input", "tap", str(x), str(y))
                return
            if y2 <= height // 8:
                direction = 1
        shell("input", "swipe", str(width // 2), str(height // 2), str(width // 2),
              str(height // 2 + direction * height // 8), "440")
        time.sleep(0.25)
    matching_bounds = [node.get("bounds") for node in nodes if label_matches(node, label, exact)]
    labels = [node.get("text") for node in nodes if has_screen_bounds(node) and node.get("text")]
    raise AssertionError(f"No tappable settings control found for {label!r}; bounds={matching_bounds}, visible={labels}")


def scroll_to_settings_bottom():
    size = re.findall(r"\d+x\d+", shell("wm", "size"))[-1].split("x")
    width, height = map(int, size)
    for _ in range(3):
        shell("input", "swipe", str(width // 2), str(height * 3 // 4),
              str(width // 2), str(height // 3), "400")
    time.sleep(0.5)


def save_run(minutes):
    tap_label("運動")
    tap_label("ラン")
    read_node("手入力で記録")
    tap_label("手入力で記録")
    read_node("ランを手入力")
    fields = [n for n in visible_nodes() if n.get("class") == "android.widget.EditText"]
    if not fields:
        raise AssertionError("Manual run form has no editable duration")
    tap(fields[0])
    shell("input", "keyevent", "KEYCODE_MOVE_END")
    shell("input", "keyevent", "KEYCODE_DEL")
    shell("input", "text", str(minutes))
    shell("input", "keyevent", "KEYCODE_BACK")
    tap_label("保存する")
    read_node(f"{minutes}:00", exact=False)


def seed_wake_history(offsets):
    # Synthetic wakeups on the private CI emulator.
    root_test_emulator()
    assert "uid=0" in shell("id")
    today = date.fromisoformat(shell("date", "+%Y-%m-%d"))
    prefs = ElementTree.Element("map")
    dates = ElementTree.SubElement(prefs, "set", name="success_days")
    for offset in offsets:
        ElementTree.SubElement(dates, "string").text = (today - timedelta(days=offset)).isoformat()
    ElementTree.SubElement(prefs, "int", name="total_wakeups", value=str(len(offsets)))
    write_test_preferences(WAKE, "wake_guard", prefs)
    return today


def write_test_preferences(package, name, prefs):
    """Seed known preference values in a disposable CI emulator."""
    file = Path(f"{name}-verify-fixture.xml")
    ElementTree.ElementTree(prefs).write(file, encoding="utf-8", xml_declaration=True)
    try:
        app_dir = f"/data/user/0/{package}"
        prefs_dir = f"{app_dir}/shared_prefs"
        prefs_file = f"{prefs_dir}/{name}.xml"
        owner = shell("stat", "-c", "%u:%g", app_dir)
        shell("am", "force-stop", package)
        shell("mkdir", "-p", prefs_dir)
        shell("chown", owner, prefs_dir)
        shell("chmod", "770", prefs_dir)
        adb("push", str(file), prefs_file)
        shell("chown", owner, prefs_file)
        shell("chmod", "660", prefs_file)
        shell("restorecon", "-RF", prefs_dir)
    finally:
        file.unlink(missing_ok=True)


def launch_link_settings():
    launch(TRAINING)
    open_link_settings()


def open_link_settings():
    tap_label("設定")
    tap_label("WakeGuard連携", scroll=True)
    read_node("WakeGuard連携", scroll=True)


def date_in_japanese(day):
    return f"{day.month}月{day.day}日"


def read_shared_count(label, count):
    node = read_node(label, exact=False, scroll=True)
    text = " ".join(node.get(key) or "" for key in ("text", "content-desc"))
    if not re.search(rf"(?<!\d){count}\s*日", text):
        read_node((str(count), f"{count}日", f"{count} 日"), scroll=True)


def wait_owned_day(day, present):
    filename = f"/data/user/0/{WAKE}/shared_prefs/wakeguard_streak_growth_v1.xml"
    deadline = time.monotonic() + 8
    while time.monotonic() < deadline:
        prefs = ElementTree.fromstring(shell("cat", filename))
        values = [int(node.get("value")) for node in prefs.findall("long")
                  if node.get("name", "").startswith("rep_lift_owned_day:") and node.get("name").endswith(":" + day.isoformat())]
        if values and any(value > 0 for value in values) == present:
            return
        time.sleep(0.3)
    raise AssertionError(f"WakeGuard did not commit the expected owned state for {day}")


def verify_wakeguard_update():
    today = seed_wake_history(range(1, 51))
    launch_link_settings()
    tap_settings_control("WakeGuard と連携")
    read_node("連携中", scroll=True)
    read_node("保存した筋トレ・ランはまだありません。", exact=False)
    tap_settings_control("WakeGuardとの共有ストリーク")
    read_shared_count("共有の現在", 50)
    tap_settings_control("共有の現在", exact=False)
    read_node(("共有の現在の日別内訳", "共有の現在（暦日）の日別内訳"), scroll=True)
    read_node("起床成功", exact=True, scroll=True)
    print("Verified new REP LIFT handles legacy WakeGuard with 50 shared wake days", flush=True)

    adb("install", "-r", WAKEGUARD_APK)
    launch_link_settings()
    read_node("連携中", scroll=True)
    read_node("保存した筋トレ・ランはまだありません。", exact=False)
    tap_settings_control("WakeGuardとの共有ストリーク")
    read_shared_count("共有の現在", 50)
    tap_settings_control("共有の現在", exact=False)
    read_node(("共有の現在の日別内訳", "共有の現在（暦日）の日別内訳"), scroll=True)
    read_node("起床成功", exact=True, scroll=True)
    read_node(date_in_japanese(today - timedelta(days=31)), exact=False, scroll=True)
    tap_settings_control("古い日")
    read_node(date_in_japanese(today - timedelta(days=50)), exact=False, scroll=True)
    read_node("新しい日", scroll=True)
    with Path("rep-lift-streak-breakdown.png").open("wb") as screenshot:
        subprocess.run(["adb", "exec-out", "screencap", "-p"], stdout=screenshot, check=True, timeout=15)
    print("Verified update preserves consent and paginates the actual provider's 50 wake days", flush=True)

    prior_year_end = date(today.year - 1, 1, 2)
    boundary_offsets = [(today - prior_year_end).days + offset for offset in range(52)]
    seed_wake_history([*range(1, 51), *boundary_offsets])
    launch_link_settings()
    read_node("連携中", scroll=True)
    tap_settings_control("WakeGuardとの共有ストリーク")
    read_shared_count("共有の最長", 52)
    tap_settings_control("共有の最長", exact=False)
    read_node(("共有の最長の日別内訳", "共有の最長（暦日）の日別内訳"), scroll=True)
    read_node(f"{prior_year_end.year - 1}年12月31日", exact=False, scroll=True)
    read_node(f"{prior_year_end.year}年1月1日", exact=False, scroll=True)
    print("Verified the longest period's day sources survive New Year", flush=True)


def main():
    shell("wm", "density", "320")
    shell("settings", "put", "secure", "show_ime_with_hard_keyboard", "1")
    for key in ("window_animation_scale", "transition_animation_scale", "animator_duration_scale"):
        shell("settings", "put", "global", key, "1")
    adb("install", "-r", REP_LIFT_APK)
    launch(TRAINING)
    tap_label("運動")
    tap_label("ラン")
    read_node("手入力で記録")

    adb("install", "-r", LEGACY_WAKEGUARD_APK)
    # Installing WakeGuard after REP LIFT covers connecting a previously standalone installation.
    for permission in ("POST_NOTIFICATIONS", "ACTIVITY_RECOGNITION"):
        shell("pm", "grant", WAKE, f"android.permission.{permission}")
    assert f"package:{WAKE}" in shell("pm", "list", "packages", WAKE)
    assert f"package:{TRAINING}" in shell("pm", "list", "packages", TRAINING)
    verify_wakeguard_update()

    seed_wake_history(SCATTERED_WAKE_DAYS)
    launch_link_settings()
    read_node("連携中", scroll=True)
    read_node("REP LIFTの運動ストリーク", exact=False)
    read_node("保存した筋トレ・ランはまだありません。", exact=False)
    read_node(("0", "0日", "0 日"))
    read_node("ドラゴンの成長", exact=False, scroll=True)
    read_node("Lv. 51", exact=False)
    verify_portrait_motion(read_node("成長段階のドラゴン", scroll=True), "rep-lift-original-dragon")
    nodes = visible_nodes()
    assert not any(label_matches(node, "共有の現在", False) for node in nodes)
    assert not any(label_matches(node, "ブランドアートを見る", False) for node in nodes)
    with Path("rep-lift-linked-zero-workouts.png").open("wb") as screenshot:
        subprocess.run(["adb", "exec-out", "screencap", "-p"], stdout=screenshot, check=True, timeout=15)
    print("Verified exercise 0 with a closed shared summary and a Lv. 51 dragon", flush=True)
    tap_settings_control("WakeGuardとの共有ストリーク")
    read_shared_count("共有の現在", 8)
    read_shared_count("共有の最長", 21)

    # The shared summary must also be visible in WakeGuard before the first workout.
    launch(WAKE)
    verify_portrait_motion(read_node(", Lv.51", exact=False), "wakeguard-original-dragon")
    read_node(("共通活動日（暦日）", "Shared activity days (calendar days)", "共通ストリーク", "Shared streak"), exact=False, scroll=True)
    read_node(("現在の連続 8日", "Current 8 days"), exact=False, scroll=True)

    launch_link_settings()
    read_node("連携中", scroll=True)
    tap_settings_control("WakeGuardとの共有ストリーク")
    shell("pm", "disable", WAKE_PROVIDER)
    try:
        save_run(10)
        saved_day = date.fromisoformat(shell("date", "+%Y-%m-%d"))
        open_link_settings()
        tap_settings_control("日付ごとの共有状況", exact=False)
        read_node("共有待ち", exact=True, scroll=True)
        read_node("この日を再試行", exact=True, scroll=True)
    finally:
        shell("pm", "enable", WAKE_PROVIDER)
    tap_settings_control("この日を再試行")
    wait_owned_day(saved_day, True)
    print("Verified a failed provider delivery stays pending and can be retried after recovery", flush=True)

    save_run(11)
    launch(TRAINING)
    day_ja = date_in_japanese(saved_day)
    day_en = f"{saved_day.strftime('%b')} {saved_day.day}"
    open_link_settings()
    read_node("この端末で運動した日", exact=False, scroll=True)
    read_node(("1", "1日", "1 日"))
    read_node("Lv. 52", exact=False, scroll=True)
    tap_settings_control("WakeGuardとの共有ストリーク")
    tap_settings_control("日付ごとの共有状況", exact=False)
    read_node("反映済み", exact=True, scroll=True)
    wait_owned_day(saved_day, True)
    tap_settings_control("共有の現在", exact=False)
    read_node("REP LIFTから共有された運動", exact=True, scroll=True)

    # The already shared workout and a wake on the same date must keep the count at 9.
    seed_wake_history([0, *SCATTERED_WAKE_DAYS])
    launch_link_settings()
    read_node("連携中", scroll=True)
    tap_settings_control("WakeGuardとの共有ストリーク")
    read_shared_count("共有の現在", 9)
    tap_settings_control("共有の現在", exact=False)
    read_node("両方", exact=True, scroll=True)
    print("Verified wake + exercise on the same date counts once and displays both sources", flush=True)

    # Removing one of two activities must keep the shared day. Removing the last activity retracts
    # only its verified exercise source. The independently recorded wake is still present.
    tap_label("進捗")
    tap_settings_control("履歴")
    read_node("運動の履歴", scroll=True)
    for remains in (True, False):
        tap_settings_control("ランニング", exact=False)
        tap_settings_control("記録を削除")
        tap_settings_control("記録を削除する")
        wait_owned_day(saved_day, remains)
        read_node("直前の記録変更を取り消す", scroll=True)
    launch_link_settings()
    tap_settings_control("WakeGuardとの共有ストリーク")
    read_shared_count("共有の現在", 9)
    tap_settings_control("共有の現在", exact=False)
    read_node("起床成功", exact=True, scroll=True)
    assert not any(label_matches(node, "両方", True) for node in visible_nodes())
    read_node("Lv. 52", exact=False, scroll=True)
    print("Verified last-record retraction keeps the same day's wake and the earned dragon level", flush=True)

    launch(WAKE)
    read_node(("現在の連続 9日", "Current 9 days"), exact=False, scroll=True)
    read_node(("過去最長 21日", "Best 21 days"), exact=False, scroll=True)
    read_node((day_ja, day_en), exact=False, scroll=True)
    assert not any(label_matches(node, label, False)
                   for node in visible_nodes()
                   for label in ("ブランドアートを見る", "View brand artwork"))


if __name__ == "__main__":
    main()
