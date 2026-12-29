package jp.replift.verification;

import android.accessibilityservice.AccessibilityServiceInfo;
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
import android.view.accessibility.AccessibilityWindowInfo;
import java.io.IOException;
import java.text.Normalizer;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;

/** Clicks the live rest notification in System UI on the verification emulator. */
public final class TapRestNotification extends Instrumentation {
    private static final String SYSTEM_UI = "com.android.systemui";
    private static final String TRAINING = "jp.replift.training";
    private static final String TITLE = "セット間の休憩";
    private static final String SAVED_SET = "スクワット 1回 を記録";
    private static final String END_REST = "休憩を終了";
    private boolean finishInApp;
    private String checkboxLabel;

    @Override public void onCreate(Bundle arguments) {
        super.onCreate(arguments);
        finishInApp = arguments != null && "true".equals(arguments.getString("finish_in_app"));
        checkboxLabel = arguments == null ? null : arguments.getString("checkbox_label");
        start();
    }

    @Override public void onStart() {
        Bundle result = new Bundle();
        String status = checkboxLabel != null ? "checkbox_selected" : finishInApp ? "rest_ended_in_app" : "rest_notification_opened";
        try {
            UiAutomation automation = getUiAutomation(UiAutomation.FLAG_DONT_SUPPRESS_ACCESSIBILITY_SERVICES);
            AccessibilityServiceInfo info = automation.getServiceInfo();
            if (info != null) {
                info.flags |= AccessibilityServiceInfo.FLAG_RETRIEVE_INTERACTIVE_WINDOWS |
                        AccessibilityServiceInfo.FLAG_INCLUDE_NOT_IMPORTANT_VIEWS |
                        AccessibilityServiceInfo.FLAG_REPORT_VIEW_IDS;
                automation.setServiceInfo(info);
            }

            String problem = checkboxLabel != null ? selectCheckbox(automation, checkboxLabel) :
                    finishInApp ? verifyInAppRest(automation) : verifyNotification(automation);
            if (problem == null) {
                result.putString(status, "true");
                finish(Activity.RESULT_OK, result);
                return;
            }
            result.putString("reason", problem);
            result.putString("screen", screenSnapshot(automation));
        } catch (RuntimeException error) {
            result.putString("reason", error.toString());
        }
        result.putString(status, "false");
        finish(Activity.RESULT_CANCELED, result);
    }

    private static String selectCheckbox(UiAutomation automation, String label) {
        long deadline = SystemClock.uptimeMillis() + 5_000;
        boolean clicked = false;
        do {
            AccessibilityNodeInfo root = trainingScreen(automation);
            if (root != null) {
                ArrayDeque<AccessibilityNodeInfo> nodes = new ArrayDeque<>();
                nodes.add(root);
                while (!nodes.isEmpty()) {
                    AccessibilityNodeInfo node = nodes.removeFirst();
                    if (node.isVisibleToUser() && node.isCheckable()
                            && (hasText(node.getText(), label, true) || hasText(node.getContentDescription(), label, true))) {
                        if (node.isChecked()) return null;
                        if (!clicked) clicked = node.performAction(AccessibilityNodeInfo.ACTION_CLICK);
                        break;
                    }
                    addChildren(nodes, node);
                }
            }
            SystemClock.sleep(150);
        } while (SystemClock.uptimeMillis() < deadline);
        return "Checkbox was not selected: " + label + (clicked ? " (action accepted)" : " (action unavailable)");
    }

    private static String verifyNotification(UiAutomation automation) {
        if (!tapRestNotification(automation)) return "The visible System UI rest notification was not found";
        if (!awaitRestScreen(automation)) return "The notification did not return to the saved squat and active rest timer";
        return null;
    }

    private static String verifyInAppRest(UiAutomation automation) {
        long deadline = SystemClock.uptimeMillis() + 12_000;
        boolean ended = false;
        do {
            AccessibilityNodeInfo root = trainingScreen(automation);
            if (root != null && ended && findVisible(root, "実績の回数", false) != null) return null;
            if (root != null && !ended && findVisible(root, SAVED_SET, false) != null) {
                AccessibilityNodeInfo endControl = findVisible(root, END_REST, true);
                if (endControl != null) ended = tapNode(automation, endControl);
            }
            SystemClock.sleep(150);
        } while (SystemClock.uptimeMillis() < deadline);
        return ended ? "The repetition counter did not return after ending rest" :
                "The saved squat and its in-app rest control were not visible";
    }

    private static boolean tapRestNotification(UiAutomation automation) {
        long deadline = SystemClock.uptimeMillis() + 8_000;
        boolean requestedShade = false;
        do {
            AccessibilityNodeInfo active = automation.getRootInActiveWindow();
            List<AccessibilityNodeInfo> roots = windowRoots(automation, active);
            for (AccessibilityNodeInfo root : roots) {
                AccessibilityNodeInfo title = findVisible(root, TITLE, true, SYSTEM_UI);
                if (title == null) title = findVisible(root, TITLE, false, SYSTEM_UI);
                if (title != null && tapNode(automation, title)) return true;
            }
            if (!requestedShade && active != null && isLauncher(active.getPackageName())) {
                requestedShade = true;
                expandShade(automation);
            }
            SystemClock.sleep(150);
        } while (SystemClock.uptimeMillis() < deadline);
        return false;
    }

    private static List<AccessibilityNodeInfo> windowRoots(UiAutomation automation, AccessibilityNodeInfo active) {
        List<AccessibilityNodeInfo> roots = new ArrayList<>();
        if (active != null) roots.add(active);
        for (AccessibilityWindowInfo window : automation.getWindows()) {
            AccessibilityNodeInfo root = window.getRoot();
            if (root != null && !roots.contains(root)) roots.add(root);
        }
        return roots;
    }

    private static boolean isLauncher(CharSequence packageName) {
        return matches("com.android.launcher3", packageName) || matches("com.google.android.apps.nexuslauncher", packageName);
    }

    private static void expandShade(UiAutomation automation) {
        ParcelFileDescriptor result = automation.executeShellCommand("cmd statusbar expand-notifications");
        if (result == null) return;
        try (ParcelFileDescriptor.AutoCloseInputStream stream = new ParcelFileDescriptor.AutoCloseInputStream(result)) {
            stream.read();
        } catch (IOException ignored) {
            // Window discovery below reports whether the shade could be reached.
        }
    }

    private static boolean matches(String expected, CharSequence actual) {
        return actual != null && expected.contentEquals(actual);
    }

    private static boolean awaitRestScreen(UiAutomation automation) {
        long deadline = SystemClock.uptimeMillis() + 12_000;
        do {
            AccessibilityNodeInfo root = trainingScreen(automation);
            if (root != null && findVisible(root, SAVED_SET, false) != null &&
                    (findVisible(root, TITLE, true) != null || findVisible(root, END_REST, true) != null)) return true;
            SystemClock.sleep(150);
        } while (SystemClock.uptimeMillis() < deadline);
        return false;
    }

    private static AccessibilityNodeInfo trainingScreen(UiAutomation automation) {
        AccessibilityNodeInfo root = automation.getRootInActiveWindow();
        return root != null && matches(TRAINING, root.getPackageName()) ? root : null;
    }

    private static AccessibilityNodeInfo findVisible(AccessibilityNodeInfo root, String expected, boolean exact) {
        return findVisible(root, expected, exact, null);
    }

    private static AccessibilityNodeInfo findVisible(AccessibilityNodeInfo root, String expected, boolean exact,
            String packageName) {
        ArrayDeque<AccessibilityNodeInfo> nodes = new ArrayDeque<>();
        nodes.add(root);
        while (!nodes.isEmpty()) {
            AccessibilityNodeInfo node = nodes.removeFirst();
            if (node.isVisibleToUser() && (packageName == null || matches(packageName, node.getPackageName())) &&
                    (hasText(node.getText(), expected, exact) ||
                    hasText(node.getContentDescription(), expected, exact))) return node;
            addChildren(nodes, node);
        }
        return null;
    }

    private static String screenSnapshot(UiAutomation automation) {
        AccessibilityNodeInfo active = automation.getRootInActiveWindow();
        List<AccessibilityNodeInfo> roots = windowRoots(automation, active);
        List<String> packages = new ArrayList<>();
        LinkedHashSet<String> labels = new LinkedHashSet<>();
        for (AccessibilityNodeInfo root : roots) {
            packages.add(root.getPackageName() + "@" + root.getWindowId());
            ArrayDeque<AccessibilityNodeInfo> nodes = new ArrayDeque<>();
            nodes.add(root);
            int visited = 0;
            while (!nodes.isEmpty() && visited++ < 180 && labels.size() < 32) {
                AccessibilityNodeInfo node = nodes.removeFirst();
                if (node.isVisibleToUser()) {
                    addLabel(labels, node.getText());
                    addLabel(labels, node.getContentDescription());
                }
                addChildren(nodes, node);
            }
        }
        return "active=" + (active == null ? "none" : active.getPackageName()) +
                "; windows=" + packages + "; labels=" + labels;
    }

    private static void addChildren(ArrayDeque<AccessibilityNodeInfo> nodes, AccessibilityNodeInfo node) {
        int count = node.getChildCount();
        for (int i = 0; i < count; i++) {
            AccessibilityNodeInfo child = node.getChild(i);
            if (child != null) nodes.addLast(child);
        }
    }

    private static void addLabel(LinkedHashSet<String> labels, CharSequence actual) {
        if (actual == null) return;
        String text = normalized(actual).replaceAll("\\s+", " ").trim();
        if (!text.isEmpty()) labels.add(text.length() <= 80 ? text : text.substring(0, 80));
    }

    private static boolean hasText(CharSequence actual, String expected, boolean exact) {
        if (actual == null) return false;
        String text = normalized(actual);
        return exact ? expected.equals(text) : text.contains(expected);
    }

    private static String normalized(CharSequence actual) {
        return Normalizer.normalize(actual, Normalizer.Form.NFC);
    }

    private static boolean tapNode(UiAutomation automation, AccessibilityNodeInfo node) {
        Rect bounds = new Rect();
        node.getBoundsInScreen(bounds);
        if (!bounds.isEmpty() && tap(automation, bounds.centerX(), bounds.centerY())) return true;
        CharSequence packageName = node.getPackageName();
        if (packageName == null) return false;
        String owner = packageName.toString();
        for (AccessibilityNodeInfo parent = node; parent != null &&
                matches(owner, parent.getPackageName()); parent = parent.getParent()) {
            if (parent.isClickable() && parent.performAction(AccessibilityNodeInfo.ACTION_CLICK)) return true;
        }
        return false;
    }

    private static boolean tap(UiAutomation automation, int x, int y) {
        long time = SystemClock.uptimeMillis();
        MotionEvent down = MotionEvent.obtain(time, time, MotionEvent.ACTION_DOWN, x, y, 0);
        MotionEvent up = MotionEvent.obtain(time, time, MotionEvent.ACTION_UP, x, y, 0);
        try {
            down.setSource(InputDevice.SOURCE_TOUCHSCREEN);
            up.setSource(InputDevice.SOURCE_TOUCHSCREEN);
            return automation.injectInputEvent(down, true) && automation.injectInputEvent(up, true);
        } finally {
            down.recycle();
            up.recycle();
        }
    }
}
