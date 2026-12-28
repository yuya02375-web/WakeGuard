import XCTest

final class TrainingSmokeTests: XCTestCase {
    @MainActor
    func testWorkoutCanBeSavedAndRestored() {
        let app = XCUIApplication()
        app.launch()
        let web = app.webViews.firstMatch
        XCTAssertTrue(web.staticTexts["今日のメニュー"].waitForExistence(timeout: 20))
        let start = web.buttons["始める"].firstMatch
        XCTAssertTrue(start.exists)
        start.tap()
        let increment = web.buttons["回数を1増やす"].firstMatch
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
        XCTAssertTrue(web.staticTexts.containing(NSPredicate(format: "label CONTAINS %@", "運動を記録しました")).firstMatch.waitForExistence(timeout: 10))
        app.terminate()
        app.launch()
        XCTAssertTrue(web.staticTexts["今日の運動を記録済み"].waitForExistence(timeout: 15))
    }
}
