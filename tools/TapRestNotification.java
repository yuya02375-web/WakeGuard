package jp.replift.verification;

import android.accessibilityservice.AccessibilityServiceInfo;
import android.app.Activity;
import android.app.Instrumentation;
import android.app.UiAutomation;
import android.graphics.Rect;
import android.os.Bundle;
import android.os.SystemClock;
import android.view.InputDevice;
import android.view.MotionEvent;
import android.view.accessibility.AccessibilityNodeInfo;
import android.view.accessibility.AccessibilityWindowInfo;
import java.util.ArrayDeque;

/** Clicks the live rest notification in System UI on the verification emulator. */
public final class TapRestNotification extends Instrumentation {
    private static final String SYSTEM_UI = "com.android.systemui";
    private static final String TRAINING = "jp.replift.training";
    private static final String TITLE = "セット間の休憩";
    private static final String SAVED_SET = "スクワット 1回 を記録";
    private static final String END_REST = "休憩を終了";
    private boolean finishInApp;

    @Override public void onCreate(Bundle arguments) {
        super.onCreate(arguments);
        finishInApp = arguments != null && "true".equals(arguments.getString("finish_in_app"));
        start();
    }

    @Override public void onStart() {
        Bundle result = new Bundle();
        String status = finishInApp ? "rest_ended_in_app" : "rest_notification_opened";
        try {
            UiAutomation automation = getUiAutomation(UiAutomation.FLAG_DONT_SUPPRESS_ACCESSIBILITY_SERVICES);
            AccessibilityServiceInfo info = automation.getServiceInfo();
            if (info != null) {
                info.flags |= AccessibilityServiceInfo.FLAG_RETRIEVE_INTERACTIVE_WINDOWS;
                automation.setServiceInfo(info);
            }

            String problem = finishInApp ? verifyInAppRest(automation) : verifyNotification(automation);
            if (problem == null) {
                result.putString(status, "true");
                finish(Activity.RESULT_OK, result);
                return;
            }
            result.putString("reason", problem);
        } catch (RuntimeException error) {
            result.putString("reason", error.toString());
        }
        result.putString(status, "false");
        finish(Activity.RESULT_CANCELED, result);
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
            if (root != null && findVisible(root, SAVED_SET, false) != null) {
                if (ended && findVisible(root, "実績の回数", false) != null) return null;
                AccessibilityNodeInfo endControl = findVisible(root, END_REST, true);
                if (!ended && endControl != null) ended = tapNode(automation, endControl);
            }
            SystemClock.sleep(150);
        } while (SystemClock.uptimeMillis() < deadline);
        return ended ? "The repetition counter did not return after ending rest" :
                "The saved squat and its in-app rest control were not visible";
    }

    private static boolean tapRestNotification(UiAutomation automation) {
        long deadline = SystemClock.uptimeMillis() + 8_000;
        do {
            if (findAndTap(automation, automation.getRootInActiveWindow())) return true;
            for (AccessibilityWindowInfo window : automation.getWindows()) {
                if (window.getType() == AccessibilityWindowInfo.TYPE_SYSTEM &&
                        findAndTap(automation, window.getRoot())) return true;
            }
            SystemClock.sleep(150);
        } while (SystemClock.uptimeMillis() < deadline);
        return false;
    }

    private static boolean findAndTap(UiAutomation automation, AccessibilityNodeInfo root) {
        if (root == null || !matches(SYSTEM_UI, root.getPackageName())) return false;
        for (AccessibilityNodeInfo node : root.findAccessibilityNodeInfosByText(TITLE)) {
            if (node.isVisibleToUser() && matches(SYSTEM_UI, node.getPackageName()) &&
                    (matches(TITLE, node.getText()) || matches(TITLE, node.getContentDescription()))) {
                if (tapNode(automation, node)) return true;
            }
        }
        return false;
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
        ArrayDeque<AccessibilityNodeInfo> nodes = new ArrayDeque<>();
        nodes.add(root);
        while (!nodes.isEmpty()) {
            AccessibilityNodeInfo node = nodes.removeFirst();
            if (node.isVisibleToUser() && (hasText(node.getText(), expected, exact) ||
                    hasText(node.getContentDescription(), expected, exact))) return node;
            for (int i = 0; i < node.getChildCount(); i++) {
                AccessibilityNodeInfo child = node.getChild(i);
                if (child != null) nodes.addLast(child);
            }
        }
        return null;
    }

    private static boolean hasText(CharSequence actual, String expected, boolean exact) {
        return actual != null && (exact ? expected.contentEquals(actual) : actual.toString().contains(expected));
    }

    private static boolean tapNode(UiAutomation automation, AccessibilityNodeInfo node) {
        Rect bounds = new Rect();
        node.getBoundsInScreen(bounds);
        if (!bounds.isEmpty() && tap(automation, bounds.centerX(), bounds.centerY())) return true;
        CharSequence packageName = node.getPackageName();
        for (AccessibilityNodeInfo parent = node; parent != null &&
                hasText(parent.getPackageName(), packageName.toString(), true); parent = parent.getParent()) {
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
