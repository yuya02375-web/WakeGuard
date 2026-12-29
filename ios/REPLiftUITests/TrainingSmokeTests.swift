import CoreLocation
import XCTest

final class TrainingSmokeTests: XCTestCase {
    @MainActor
    private func navigate(_ link: XCUIElement, until destination: XCUIElement,
                          file: StaticString = #filePath, line: UInt = #line) {
        for _ in 0..<3 {
            if destination.exists { return }
            if link.waitForExistence(timeout: 5), link.isHittable { link.tap() }
            if destination.waitForExistence(timeout: 5) { return }
        }
        XCTFail("Destination did not appear after navigation", file: file, line: line)
    }

    @MainActor
    func testWorkoutCanBeSavedAndRestored() {
        let app = XCUIApplication()
        app.launch()
        let web = app.webViews.firstMatch
        let exercise = web.links["運動"].firstMatch
        XCTAssertTrue(exercise.waitForExistence(timeout: 20))
        let squat = web.buttons["スクワット"].firstMatch
        navigate(exercise, until: squat)
        squat.tap()
        let increment = web.buttons["回数を1増やす"].firstMatch
        XCTAssertTrue(increment.waitForExistence(timeout: 8))
        let camera = web.buttons["カメラで計測"].firstMatch
        XCTAssertTrue(camera.exists)
        if !camera.isHittable { web.swipeUp() }
        camera.tap()
        let manual = app.buttons["手動入力に戻る"]
        XCTAssertTrue(manual.waitForExistence(timeout: 12))
        manual.tap()
        XCTAssertTrue(increment.waitForExistence(timeout: 8))
        increment.tap()
        web.buttons["セットを記録"].firstMatch.tap()
        let finish = web.buttons["終了・保存"].firstMatch
        XCTAssertTrue(finish.waitForExistence(timeout: 8))
        finish.tap()
        let save = web.buttons["保存する"].firstMatch
        XCTAssertTrue(save.waitForExistence(timeout: 8))
        if !save.isHittable { web.swipeUp() }
        save.tap()
        let result = web.staticTexts.containing(NSPredicate(format: "label MATCHES %@", "運動を記録しました|自己ベスト更新！")).firstMatch
        XCTAssertTrue(result.waitForExistence(timeout: 10))
        app.terminate()
        app.launch()
        let progress = web.links["進捗"].firstMatch
        XCTAssertTrue(progress.waitForExistence(timeout: 15))
        // WebKit can expose aria-pressed controls as toggles instead of buttons.
        let history = web.descendants(matching: .any).matching(
            NSPredicate(format: "label == %@", "履歴")
        ).firstMatch
        navigate(progress, until: history)
        guard history.exists else {
            print(web.debugDescription)
            return
        }
        history.tap()
        let savedWorkout = web.descendants(matching: .any).matching(
            NSPredicate(format: "label CONTAINS %@", "スクワット")
        ).firstMatch
        XCTAssertTrue(savedWorkout.waitForExistence(timeout: 10))
    }
    @MainActor
    func testOutdoorRunReceivesSimulatedLocationsWhileBackgrounded() {
        let app = XCUIApplication()
        app.launch()
        let web = app.webViews.firstMatch
        let exercise = web.links["運動"].firstMatch
        XCTAssertTrue(exercise.waitForExistence(timeout: 20))
        let run = web.links["ラン"].firstMatch
        navigate(exercise, until: run)
        let begin = web.buttons["計測を始める"].firstMatch
        navigate(run, until: begin)
        begin.tap()
        let pause = web.buttons["一時停止"].firstMatch
        XCTAssertTrue(pause.waitForExistence(timeout: 12))

        let device = XCUIDevice.shared
        defer { device.location = nil }
        device.location = XCUILocation(location: CLLocation(latitude: 35.6800, longitude: 139.7600))
        sleep(3)
        device.press(.home)
        sleep(3)
        for index in 1...4 {
            device.location = XCUILocation(location: CLLocation(latitude: 35.6800 + Double(index) * 0.00015, longitude: 139.7600))
            sleep(3)
        }
        app.activate()
        let distance = web.staticTexts.containing(NSPredicate(format: "label MATCHES %@", "0\\.0[3-9]|0\\.[1-9][0-9]")).firstMatch
        XCTAssertTrue(distance.waitForExistence(timeout: 12))
        pause.tap()
        XCTAssertTrue(web.buttons["計測を再開"].waitForExistence(timeout: 8))
        web.buttons["終了・保存"].firstMatch.tap()
        XCTAssertTrue(web.buttons["保存する"].firstMatch.waitForExistence(timeout: 10))
        let save = web.buttons["保存する"].firstMatch
        if !save.isHittable { web.swipeUp() }
        save.tap()
        XCTAssertTrue(web.staticTexts.containing(NSPredicate(format: "label MATCHES %@", "運動を記録しました|自己ベスト更新！")).firstMatch.waitForExistence(timeout: 10))
    }

    @MainActor
    func testZShareWakeAndWorkoutDaysAcrossBothApps() {
        let training = XCUIApplication()
        training.launch()
        let web = training.webViews.firstMatch
        let settings = web.links["設定"].firstMatch
        XCTAssertTrue(settings.waitForExistence(timeout: 20))
        settings.tap()
        let link = web.links["WakeGuard連携"].firstMatch
        for _ in 0..<4 where !link.isHittable { web.swipeUp() }
        XCTAssertTrue(link.exists)
        link.tap()
        let allow = web.buttons["共有する"].firstMatch
        XCTAssertTrue(allow.waitForExistence(timeout: 10))
        allow.tap()
        XCTAssertTrue(web.staticTexts.containing(NSPredicate(format: "label CONTAINS %@", "IGNIDO Wakeのストリーク画面")).firstMatch.waitForExistence(timeout: 10))

        let wake = XCUIApplication(bundleIdentifier: "jp.ignido.wake")
        wake.launchArguments += ["-AppleLanguages", "(ja)", "-ignido.app.language", "ja"]
        wake.launch()
        let tab = wake.tabBars.buttons["flame"]
        XCTAssertTrue(tab.waitForExistence(timeout: 20))
        tab.tap()
        let wakeAllow = wake.buttons["共有する"]
        for _ in 0..<4 where !wakeAllow.isHittable { wake.swipeUp() }
        XCTAssertTrue(wakeAllow.exists)
        wakeAllow.tap()
        let record = wake.buttons["今日の起床を記録"]
        for _ in 0..<5 where !record.isHittable { wake.swipeUp() }
        XCTAssertTrue(record.exists)
        record.tap()
        let wakeStats = wake.staticTexts["起床 1日 ・ 運動 1日"]
        for _ in 0..<5 where !wakeStats.isHittable { wake.swipeDown() }
        XCTAssertTrue(wakeStats.waitForExistence(timeout: 10))

        training.activate()
        let refresh = web.buttons["最新の記録を確認"]
        if refresh.exists && !web.staticTexts["起床 1日 ・ 運動 1日"].exists { refresh.tap() }
        XCTAssertTrue(web.staticTexts["起床 1日 ・ 運動 1日"].waitForExistence(timeout: 12))
        XCTAssertTrue(web.staticTexts.containing(NSPredicate(format: "label CONTAINS %@", "Lv. 2")).firstMatch.exists)
        web.buttons["共有を解除"].tap()
        XCTAssertTrue(allow.waitForExistence(timeout: 10))
        wake.activate()
        XCTAssertTrue(wake.staticTexts.containing(NSPredicate(format: "label CONTAINS %@", "REP LIFTの設定でも共有")).firstMatch.waitForExistence(timeout: 10))
    }
}
