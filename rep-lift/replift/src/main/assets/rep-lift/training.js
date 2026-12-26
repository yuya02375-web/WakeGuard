(() => {
  "use strict";

  const defaults = Object.freeze({
    equipment: "body",
    level: "beginner",
    goal: "habit",
    days: 2,
    minutes: 20,
    manualDays: false,
  });

  const labels = Object.freeze({
    equipment: { body: "自重のみ", dumbbell: "ダンベルあり", gym: "ジム" },
    level: { beginner: "初心者", regular: "経験あり", advanced: "上級者" },
    goal: { strength: "筋力・筋肉をつける", habit: "運動を習慣にする", endurance: "持久力をつける" },
    readiness: { light: "軽め", normal: "いつも通り", strong: "調子がいい" },
  });

  function exercise(id, name, group, equipment, unit, base, description, cues, load = false) {
    return Object.freeze({ id, name, group, equipment, unit, base, description, cues: Object.freeze(cues), load });
  }

  const originalExercises = {
    pushup: exercise("pushup", "腕立て伏せ", "胸・腕", "body", "reps", 6,
      "胸と腕で床を押す自重トレーニングです。",
      ["頭からかかとまでを一直線にする。", "肘を真横に開きすぎず、胸をゆっくり下ろす。"]),
    kneePushup: exercise("kneePushup", "膝つき腕立て伏せ", "胸・腕", "body", "reps", 8,
      "膝をついて腕立て伏せの動きを練習します。",
      ["肩から膝までを一直線に保つ。", "胸を床に近づけ、手のひら全体で押し戻す。"]),
    squat: exercise("squat", "スクワット", "脚・お尻", "body", "reps", 10,
      "太ももとお尻を使って、しゃがむ動きを練習します。",
      ["足裏全体で床を踏み、膝をつま先と同じ方向に向ける。", "動きをコントロールできる深さから始める。"]),
    crunch: exercise("crunch", "クランチ", "体幹", "body", "reps", 8,
      "肩甲骨を少し持ち上げて、お腹に力を入れます。",
      ["膝を曲げて仰向けになる。", "息を吐きながら、お腹を縮めて肩を持ち上げる。"]),
    bridge: exercise("bridge", "ヒップリフト", "お尻・もも裏", "body", "reps", 10,
      "仰向けの姿勢からお尻を持ち上げます。",
      ["両足を床につけ、膝を曲げる。", "腰を反らせすぎず、お尻に力を入れて持ち上げる。"]),
    birdDog: exercise("birdDog", "バードドッグ", "体幹・背中", "body", "reps", 8,
      "四つんばいで、体幹の安定を練習します。左右交互に行い、両側の合計を記録します。",
      ["手は肩の下、膝は股関節の下に置く。", "腰をひねらず、対角の手と脚を伸ばす。"]),
    proneY: exercise("proneY", "うつ伏せYレイズ", "肩・背中", "body", "reps", 8,
      "うつ伏せで両腕を斜め前に上げ、肩甲骨を動かします。",
      ["両腕でY字を作り、親指を上に向ける。", "首を伸ばしたまま両手を少し浮かせ、ゆっくり戻す。"]),
    reverseLunge: exercise("reverseLunge", "リバースランジ", "脚・お尻", "body", "reps", 8,
      "片足ずつ後ろへ踏み出します。左右交互に行い、両側の合計を記録します。",
      ["上体を起こし、前足の足裏全体で床を踏む。", "前足の膝をつま先と同じ方向に向ける。"]),
    plank: exercise("plank", "プランク", "体幹", "body", "sec", 15,
      "前腕とつま先で体を支えます。",
      ["肘を肩の下に置く。", "呼吸を続け、腰を反らさず姿勢を保つ。"]),
    calfRaise: exercise("calfRaise", "カーフレイズ", "ふくらはぎ", "body", "reps", 12,
      "足首をゆっくり伸ばして、かかとを上げ下ろしします。",
      ["必要なら壁に手を添えて、体を安定させる。", "足の親指の付け根を床から離さず、反動をつけない。"]),
    hamstringWalkout: exercise("hamstringWalkout", "ハムストリング・ウォークアウト", "もも裏・お尻", "body", "reps", 5,
      "ヒップリフトの姿勢から、かかとを小さく歩かせます。往復を1回と数えます。",
      ["お尻を少し浮かせ、かかとを一歩ずつ遠ざける。", "腰を反らせず、かかとを元の位置に戻す。"]),
    benchPushup: exercise("benchPushup", "ベンチ腕立て伏せ", "胸・腕", "body", "reps", 7,
      "動かないベンチに手を置き、上体を支えて押します。",
      ["平らな床に固定されたベンチを使う。", "肩から脚までを一直線にして、胸をベンチに近づける。"]),
    benchPress: exercise("benchPress", "ダンベルベンチプレス", "胸・腕", "dumbbell", "reps", 8,
      "ベンチに仰向けになり、ダンベルを胸の上に押し上げます。片手分の重さを記録します。",
      ["肩甲骨をベンチにつけ、足裏を床につける。", "手首を反らしすぎず、左右の重りを同じ速さで動かす。"], true),
    lateralRaise: exercise("lateralRaise", "ダンベルサイドレイズ", "肩", "dumbbell", "reps", 10,
      "腕を横に広げて肩を使います。片手分の重さを記録します。",
      ["軽く肘を曲げたまま、肩の高さを目安に上げる。", "肩をすくめず、重りをゆっくり戻す。"], true),
    dumbbellCurl: exercise("dumbbellCurl", "ダンベルカール", "腕", "dumbbell", "reps", 10,
      "肘を曲げ、ダンベルを持ち上げます。片手分の重さを記録します。",
      ["肘を体の脇に置く。", "体を反らさず、下ろす動きもコントロールする。"], true),
    closePushup: exercise("closePushup", "ナロー腕立て伏せ", "腕・胸", "body", "reps", 5,
      "手幅を肩幅より少し狭め、腕の裏側を使います。",
      ["手の上に肩を乗せ、肘を斜め後ろへ曲げる。", "難しい場合は膝を床につき、無理のない深さで行う。"]),
    reverseSnowAngel: exercise("reverseSnowAngel", "リバーススノーエンジェル", "背中・肩", "body", "reps", 8,
      "うつ伏せで腕を腰の方から頭の方へ伸ばし、肩甲骨を動かします。",
      ["首を伸ばし、視線は床へ向ける。", "腰を反らせず、腕を無理のない範囲でゆっくり動かす。"]),
    dumbbellSquat: exercise("dumbbellSquat", "ゴブレットスクワット", "脚・お尻", "dumbbell", "reps", 8,
      "ダンベルを胸の前に抱えてしゃがみます。ダンベル1個分の重さを記録します。",
      ["ダンベルを体の近くに保つ。", "足裏全体を床につけたまま、ゆっくりしゃがむ。"], true),
    dumbbellRow: exercise("dumbbellRow", "ワンハンドダンベルロー", "背中・腕", "dumbbell", "reps", 8,
      "片手で重りを引きます。左右同じ回数を行い、片側の回数と重さを記録します。",
      ["空いている手を安定した台か太ももに置く。", "上体の向きを保ち、肘を腰に向けて引く。"], true),
    floorPress: exercise("floorPress", "ダンベルフロアプレス", "胸・腕", "dumbbell", "reps", 8,
      "床に仰向けになって重りを押します。ダンベル片手分の重さを記録します。",
      ["膝を立て、重りの真下に肘を置く。", "上腕を床にそっとつけてから押し戻す。"], true),
    dumbbellHinge: exercise("dumbbellHinge", "ダンベルルーマニアンデッドリフト", "お尻・もも裏", "dumbbell", "reps", 8,
      "股関節を曲げ伸ばしします。ダンベル片手分の重さを記録します。",
      ["膝を軽く曲げたまま、お尻を後ろへ引く。", "背中の姿勢を保ち、重りを脚の近くで動かす。"], true),
    legPress: exercise("legPress", "レッグプレス", "脚・お尻", "gym", "reps", 8,
      "マシンで脚を伸ばし、プレートを押します。",
      ["背中と骨盤をシートにつける。", "膝とつま先を同じ方向に向けて、ゆっくり戻す。"], true),
    latPulldown: exercise("latPulldown", "ラットプルダウン", "背中・腕", "gym", "reps", 8,
      "マシンのバーを胸の上部に引きます。",
      ["足を床につけ、バーを手のひらで握る。", "体を大きく揺らさず、肘を下げて引く。"], true),
    chestPress: exercise("chestPress", "マシンチェストプレス", "胸・腕", "gym", "reps", 8,
      "座った姿勢でハンドルを前に押します。",
      ["グリップが胸の高さになるように調整する。", "肩をすくめず、ゆっくり押してゆっくり戻す。"], true),
    legCurl: exercise("legCurl", "レッグカール", "もも裏", "gym", "reps", 8,
      "マシンに合わせた姿勢で膝を曲げ、もも裏を使います。",
      ["膝をマシンの回転軸に合わせる。", "胴体を安定させ、戻す動作もゆっくり行う。"], true),
  };

  const regionNames = Object.freeze({
    chest: "胸", back: "背中", shoulders: "肩", arms: "腕", core: "腹", glutes: "尻",
    quads: "太もも前", hamstrings: "太もも裏", calves: "ふくらはぎ",
  });
  const deviceNames = Object.freeze({
    dumbbell: "ダンベル", bench: "ベンチ", legPress: "レッグプレス", latPulldown: "ラットプルダウン",
    chestPress: "チェストプレス", legCurl: "レッグカール", barbell: "バーベル", rack: "ラック",
    kettlebell: "ケトルベル", band: "ゴムバンド", pullUpBar: "懸垂バー", cable: "ケーブルマシン",
    legExtension: "レッグエクステンション", seatedRow: "シーテッドローマシン",
  });
  const familiarDetails = {
    pushup: ["chest", [], "pushup"], kneePushup: ["chest", [], "kneePushup", "beginner"],
    squat: ["quads", [], "squat", "beginner"], crunch: ["core", [], "crunch", "beginner"],
    bridge: ["glutes", [], "bridge", "beginner"], birdDog: ["core", [], "birdDog", "beginner", true],
    proneY: ["shoulders", [], "prone", "beginner"], reverseLunge: ["glutes", [], "lunge", "regular", true],
    plank: ["core", [], "plank", "beginner"], calfRaise: ["calves", [], "calf", "beginner"],
    hamstringWalkout: ["hamstrings", [], "walkout"], benchPushup: ["chest", ["bench"], "inclinePushup", "beginner"],
    benchPress: ["chest", ["dumbbell", "bench"], "benchPress"], lateralRaise: ["shoulders", ["dumbbell"], "lateralRaise", "beginner"],
    dumbbellCurl: ["arms", ["dumbbell"], "curl", "beginner"], closePushup: ["arms", [], "pushup"],
    reverseSnowAngel: ["back", [], "prone", "beginner"], dumbbellSquat: ["quads", ["dumbbell"], "squat"],
    dumbbellRow: ["back", ["dumbbell"], "row", "regular", true], floorPress: ["chest", ["dumbbell"], "floorPress", "beginner"],
    dumbbellHinge: ["hamstrings", ["dumbbell"], "hinge"], legPress: ["quads", ["legPress"], "legPress", "beginner"],
    latPulldown: ["back", ["latPulldown"], "pulldown", "beginner"], chestPress: ["chest", ["chestPress"], "seatedPress", "beginner"],
    legCurl: ["hamstrings", ["legCurl"], "legCurl", "beginner"],
  };

  const additionalExercises = [
    ["wallPushup", "壁腕立て伏せ", "chest", [], "wallPushup", "beginner", false, "壁に両手をつき、足を少し後ろへ引く。", "体を一直線にして肘を曲げ、胸を壁へ近づけて押し戻す。"],
    ["declinePushup", "足上げ腕立て伏せ", "chest", ["bench"], "declinePushup", "advanced", false, "安定したベンチにつま先を置き、手を肩の下に置く。", "腰の高さを保って胸を床へ近づけ、押し戻す。"],
    ["bandChestPress", "バンドチェストプレス", "chest", ["band"], "seatedPress", "regular", false, "バンドを背中に回し、両端を胸の横で握る。", "手を正面へ押し出し、肩をすくめず胸の横へ戻す。"],
    ["barbellBenchPress", "バーベルベンチプレス", "chest", ["barbell", "bench", "rack"], "benchPress", "advanced", true, "セーフティを設定し、足裏と肩甲骨を支点にする。", "胸の上へ下ろしてから、手首と肘を重ねて押し戻す。"],
    ["cableFly", "ケーブルフライ", "chest", ["cable"], "fly", "regular", true, "グリップを左右に持ち、片足を半歩出して安定させる。", "肘の角度を保ち、抱えるように両手を正面で寄せる。"],
    ["pullUp", "懸垂", "back", ["pullUpBar"], "pullup", "advanced", false, "バーを肩幅より少し広く順手で握る。", "肘を体の横へ引き、反動を抑えて元の高さへ戻す。"],
    ["chinUp", "逆手懸垂", "back", ["pullUpBar"], "pullup", "advanced", false, "バーを肩幅ほどの逆手で握る。", "胸をバーへ近づけ、体を振らずに下ろす。"],
    ["bandPullApart", "バンドプルアパート", "back", ["band"], "lateralRaise", "beginner", false, "バンドを胸の高さで両手に持つ。", "肩甲骨を寄せながら左右へ広げ、腕をゆっくり戻す。"],
    ["bandRow", "バンドロー", "back", ["band"], "seatedRow", "beginner", false, "床に座り、足裏に回したバンドの両端を持つ。", "背中を起こして肘を体の脇へ引き、元へ戻す。"],
    ["seatedMachineRow", "マシンシーテッドロー", "back", ["seatedRow"], "seatedRow", "beginner", true, "足元と座席を調整し、ハンドルを両手で持つ。", "胸の高さを保ち、肘を後ろへ引いてから腕を伸ばす。"],
    ["barbellRow", "バーベルベントオーバーロー", "back", ["barbell"], "row", "advanced", true, "膝を軽く曲げ、股関節から上体を前傾する。", "バーをへその方へ引き、上体の角度を保って戻す。"],
    ["pikePushup", "パイクプッシュアップ", "shoulders", [], "pike", "advanced", false, "手と足を床に置き、お尻を高く上げる。", "肘を曲げて頭を両手の少し前へ近づけ、押し戻す。"],
    ["dumbbellShoulderPress", "ダンベルショルダープレス", "shoulders", ["dumbbell"], "overhead", "regular", true, "足裏を床につけ、ダンベルを肩の横に構える。", "腰の位置を保って頭上へ押し、肩の高さまで下ろす。"],
    ["barbellOverheadPress", "バーベルオーバーヘッドプレス", "shoulders", ["barbell", "rack"], "overhead", "advanced", true, "バーを肩の前で構え、足を腰幅に置く。", "体の軸を保ち、バーを頭上へ押して肩の前へ戻す。"],
    ["bandFacePull", "バンドフェイスプル", "shoulders", ["band"], "facePull", "regular", false, "目の高さにしっかり固定したバンドを両手で持つ。", "肘を外へ開いて手を耳の横へ引き、ゆっくり戻す。"],
    ["rearDeltFly", "ダンベルリアレイズ", "shoulders", ["dumbbell"], "rearFly", "regular", true, "股関節から上体を傾け、両手を肩の下に置く。", "肘を軽く曲げたまま腕を左右へ広げ、静かに下ろす。"],
    ["hammerCurl", "ダンベルハンマーカール", "arms", ["dumbbell"], "curl", "beginner", true, "手のひらを向かい合わせ、ダンベルを体の横に持つ。", "手首の向きを保って肘を曲げ、ゆっくり伸ばす。"],
    ["overheadExtension", "ダンベルトライセプスエクステンション", "arms", ["dumbbell"], "extension", "regular", true, "片方のダンベルを両手で支え、頭上で構える。", "肘を曲げて頭の後ろへ下ろし、上腕を保ったまま伸ばす。"],
    ["bandPushdown", "バンドプレスダウン", "arms", ["band"], "pushdown", "beginner", false, "頭より高い安定した位置にバンドを固定する。", "肘を体の横につけ、腕を下へ伸ばして戻す。"],
    ["deadBug", "デッドバグ", "core", [], "deadBug", "beginner", false, "仰向けで膝と股関節を曲げ、両手を上へ伸ばす。", "腰の位置を保ち、対角の手と脚を伸ばして戻す。", "reps", true],
    ["sidePlank", "サイドプランク", "core", [], "sidePlank", "regular", false, "横向きで肘を肩の下に置き、脚をそろえる。", "腰を上げ、頭から足までの線を保つ。", "sec", true],
    ["hollowHold", "ホローホールド", "core", [], "hollow", "regular", false, "仰向けになり、脚を軽く曲げて腹に力を入れる。", "肩と脚を浮かせ、腰が反り始める手前で保持する。", "sec"],
    ["mountainClimber", "マウンテンクライマー", "core", [], "mountain", "regular", false, "両手とつま先で体を支え、肩を手の上に置く。", "腰の高さを保ち、片膝ずつ胸へ引き寄せて戻す。", "reps", true],
    ["pallofPress", "パロフプレス", "core", ["band"], "pallof", "regular", false, "横方向から引かれるバンドを胸の前で両手で持つ。", "胴を回さずに両手を正面へ押し、胸へ戻す。", "reps", true],
    ["singleLegBridge", "片脚ヒップリフト", "glutes", [], "singleBridge", "regular", false, "仰向けで片足を床に置き、反対の足を浮かせる。", "骨盤を水平に保ち、お尻を上げてからゆっくり下ろす。", "reps", true],
    ["barbellHipThrust", "バーベルヒップスラスト", "glutes", ["barbell", "bench"], "hipThrust", "advanced", true, "肩甲骨を安定したベンチに当て、バーを股関節に載せる。", "足裏で床を押し、体幹と太ももがそろう高さへ上げて戻す。"],
    ["kettlebellSwing", "ケトルベルスイング", "glutes", ["kettlebell"], "swing", "advanced", true, "両足を広げ、ケトルベルを前の床に置く。", "股関節を後ろに引いてから伸ばす動きで、胸の高さまで導く。"],
    ["splitSquat", "スプリットスクワット", "quads", [], "lunge", "beginner", false, "前後に足を開き、両足の位置を保つ。", "真下へしゃがみ、前足で床を押して元へ戻る。", "reps", true],
    ["wallSit", "ウォールシット", "quads", [], "wallSit", "beginner", false, "背中を壁に預け、両足を少し前に出す。", "膝を曲げて下がり、足裏を床につけた高さを保つ。", "sec"],
    ["barbellBackSquat", "バーベルバックスクワット", "quads", ["barbell", "rack"], "squat", "advanced", true, "ラックの高さとセーフティを調整し、バーを肩の後ろへ載せる。", "足裏全体で踏み、膝とつま先の向きをそろえてしゃがむ。"],
    ["machineLegExtension", "マシンレッグエクステンション", "quads", ["legExtension"], "legExtension", "beginner", true, "膝を回転軸に合わせ、足首近くにパッドを置く。", "膝を伸ばしてパッドを上げ、反動を使わず下ろす。"],
    ["barbellRdl", "バーベルルーマニアンデッドリフト", "hamstrings", ["barbell"], "hinge", "advanced", true, "バーを腿の前に持ち、膝を軽く曲げる。", "お尻を後ろへ引きながらバーを脚に沿わせ、立ち直る。"],
    ["singleLegRdl", "片脚ダンベルルーマニアンデッドリフト", "hamstrings", ["dumbbell"], "singleHinge", "advanced", true, "片足に重心を置き、ダンベルを体の近くに持つ。", "浮かせた脚を後ろへ伸ばし、股関節から前傾して戻る。", "reps", true],
    ["singleLegCalfRaise", "片脚カーフレイズ", "calves", [], "singleCalf", "regular", false, "壁に手を添え、片足を床から浮かせる。", "支える足のかかとを上げ、足首をゆっくり戻す。", "reps", true],
    ["seatedCalfRaise", "座位ダンベルカーフレイズ", "calves", ["dumbbell", "bench"], "seatedCalf", "beginner", true, "ベンチに座り、ダンベルを膝に近い腿の上で支える。", "足の付け根を床につけ、かかとだけを上げ下ろしする。"],
  ];

  const mobilityExercises = [
    ["marchInPlace", "その場で足踏み", "quads", 30, "立ったまま左右交互に足を上げ、体をゆっくり動かし始めます。",
      ["足を腰幅に置き、片足ずつ小さく持ち上げる。", "足をそっと下ろし、腕も自然に振る。必要なら安定した場所に手を添える。"]],
    ["shoulderRoll", "肩回し", "shoulders", 20, "腕を下ろしたまま、肩をゆっくり前後に回します。",
      ["あごを軽く引き、腕の力を抜いて肩で小さな円を描く。", "約半分の時間で回す向きを変え、無理のない範囲で動かす。"]],
    ["standingChestStretch", "胸を開くストレッチ", "chest", 20, "立った姿勢で胸の前を軽く伸ばします。",
      ["ひじを軽く曲げ、両腕を体の横から少し後ろへ引く。", "腰を反らさず、胸の前に軽い伸びを感じる位置で呼吸を続ける。"]],
    ["standingSideReach", "体側（肋骨まわり）のストレッチ", "core", 30, "立ったまま、わき腹から肋骨の横を伸ばします。",
      ["足を腰幅に置き、片腕を斜め上に伸ばしながら上体を反対側へ少し傾ける。", "体をひねらずに呼吸を続け、約半分の時間で反対側に替える。"], true],
    ["crossBodyShoulderStretch", "肩のクロスストレッチ", "shoulders", 30, "腕を胸の前に横切らせ、肩の後ろ側を伸ばします。",
      ["片腕を胸の前に伸ばし、反対の腕で上腕をやさしく支える。", "肩をすくめず、約半分の時間で反対側に替える。"], true],
    ["standingCalfStretch", "ふくらはぎのストレッチ", "calves", 30, "足を前後に開き、後ろの脚のふくらはぎを伸ばします。",
      ["両足のつま先を前へ向け、後ろのかかとを床に置いたまま前の膝を軽く曲げる。", "必要なら壁に手を添え、約半分の時間で前後の脚を替える。"], true],
    ["supineKneeStretch", "ひざ抱えストレッチ", "glutes", 30, "あお向けで片脚を抱え、お尻まわりを伸ばします。",
      ["片脚を曲げて両手でももの裏を支え、胸の方へゆっくり近づける。", "頭と肩を楽にしたまま呼吸し、約半分の時間で反対側に替える。"], true],
    ["catCow", "キャット＆カウ", "back", 30, "四つんばいで背中を丸めたり、胸を前へ向けたりして背骨を動かします。",
      ["手首を肩の下、膝を股関節の下に置く。", "息を吐いて背中を丸め、吸いながら胸を前へ向ける。腰を反らしすぎない。"]],
    ["thoracicRotation", "四つんばい胸ひらき", "back", 40, "胸まわりを左右にゆっくり回します。腰を大きくひねらず、呼吸を続けます。",
      ["四つんばいで片手を後頭部に添え、肘を床へ向ける。", "胸を開くように肘を上へ向け、約半分の時間で反対側に替える。"], true],
    ["standingHamstringStretch", "もも裏ストレッチ", "hamstrings", 40, "立った姿勢で、もも裏を左右交互に伸ばします。",
      ["片脚を前に出してかかとを床につけ、膝は軽くゆるめる。", "背中を丸めず股関節から少し前へ倒れ、約半分の時間で反対側に替える。"], true],
    ["standingHipFlexorStretch", "股関節前側ストレッチ", "glutes", 40, "脚を前後に開き、後ろ脚のつけ根を左右交互に伸ばします。",
      ["壁や椅子に手を添え、片脚を後ろへ引いて前後に足を開く。", "骨盤を立てたまま少し前へ重心を移し、約半分の時間で反対側に替える。"], true],
  ];

  const catalog = Object.create(null);
  for (const [id, exercise] of Object.entries(originalExercises)) {
    const [region, devices, diagram, difficulty = "regular", unilateral = false] = familiarDetails[id];
    catalog[id] = Object.freeze({ ...exercise, region, devices: Object.freeze(devices), diagram, difficulty, unilateral });
  }
  const equipmentCategory = devices => !devices.length || devices.every(id => ["bench", "band"].includes(id)) ? "body"
    : devices.every(id => ["dumbbell", "bench", "kettlebell", "band"].includes(id)) ? "dumbbell" : "gym";
  for (const [id, name, region, devices, diagram, difficulty, load, start, move, unit = "reps", unilateral = false] of additionalExercises) {
    const exercise = exerciseDefinition(id, name, region, devices, diagram, difficulty, load, [start, move], unit, unilateral);
    catalog[id] = exercise;
  }
  for (const [id, name, region, base, description, cues, switchAtHalf = false] of mobilityExercises) {
    catalog[id] = Object.freeze({ ...exerciseDefinition(id, name, region, [], null, "beginner", false, cues, "sec", false),
      base, description, mobility: true, ...(switchAtHalf ? { switchAtHalf } : {}) });
  }

  function exerciseDefinition(id, name, region, devices, diagram, difficulty, load, cues, unit, unilateral, custom = false) {
    return Object.freeze({
      id, name, region, group: regionNames[region], equipment: equipmentCategory(devices), devices: Object.freeze(devices),
      diagram, difficulty, load, cues: Object.freeze(cues), unit, unilateral, custom, base: unit === "sec" ? 20 : 8, description: cues[0] ?? "",
    });
  }

  // Each frame gives the head center and the body paths in an 80 × 78 drawing area.
  const movementFrames = {
    pushup: [
      [61, 40, "M57 46 31 52 13 64 7 70 M56 47 58 57 58 70"],
      [63, 55, "M57 59 32 61 13 65 7 70 M58 60 48 63 58 70"],
    ],
    kneePushup: [
      [61, 37, "M56 44 35 53 22 69 7 61 M56 45 58 57 58 70"],
      [63, 54, "M56 59 36 63 22 69 7 61 M56 60 48 62 58 70"],
    ],
    squat: [
      [39, 12, "M37 20 36 43 37 57 36 70 43 70 M37 23 43 33 53 33"],
      [37, 26, "M33 34 26 52 49 54 41 70 49 70 M33 35 45 37 60 36"],
    ],
    crunch: [
      [16, 60, "M24 63 42 67 55 51 65 70 72 70 M26 63 36 59 43 57"],
      [21, 49, "M27 55 42 67 55 51 65 70 72 70 M29 56 41 55 47 53"],
    ],
    bridge: [
      [14, 61, "M22 64 40 67 54 50 65 70 73 70 M24 65 44 70 50 70"],
      [14, 61, "M22 63 39 50 53 43 65 70 73 70 M24 64 44 70 50 70"],
    ],
    birdDog: [
      [58, 37, "M52 43 28 44 27 66 12 68 M53 45 53 57 54 70"],
      [57, 36, "M51 43 28 43 16 44 5 47 M52 43 67 43 77 41 M50 46 51 70 M28 45 28 65 14 67"],
    ],
    prone: [
      [51, 63, "M44 65 24 65 9 68 M45 65 57 68 71 68"],
      [51, 62, "M44 64 24 65 9 68 M45 64 56 57 71 48"],
    ],
    proneSweep: [
      [51, 63, "M44 65 24 65 9 68 M45 65 36 60 26 61"],
      [51, 62, "M44 64 24 65 9 68 M45 64 58 56 71 51"],
    ],
    lunge: [
      [43, 14, "M42 22 40 43 38 54 33 70 41 70 M40 43 48 54 53 70 60 70 M42 23 48 34 48 42"],
      [43, 27, "M42 34 40 52 52 52 55 70 63 70 M40 52 25 65 12 63 10 70 M42 35 51 43 49 51"],
    ],
    plank: [
      [61, 39, "M55 46 32 47 21 67 8 64 M55 46 55 69 71 69"],
      [61, 42, "M54 47 30 54 12 61 8 69 M55 47 55 69 71 69"],
    ],
    calf: [
      [39, 13, "M39 21 37 43 37 58 36 70 47 70 M39 24 45 34 62 34"],
      [39, 8, "M39 16 37 38 37 52 38 64 47 70 M39 19 45 29 62 34"],
    ],
    walkout: [
      [14, 61, "M22 63 39 50 54 45 61 65 69 66 M24 64 45 70 50 70"],
      [14, 61, "M22 63 39 55 57 55 71 65 77 66 M24 64 45 70 50 70"],
    ],
    inclinePushup: [
      [62, 26, "M56 32 33 45 14 62 9 70 M56 33 59 44 64 48"],
      [64, 38, "M57 43 33 50 14 64 9 70 M57 43 50 47 64 48"],
    ],
    declinePushup: [
      [58, 32, "M52 39 27 43 9 44 M52 41 57 54 59 70"],
      [64, 52, "M57 56 31 48 9 44 M57 56 48 61 59 70"],
    ],
    benchPress: [
      [12, 45, "M19 48 40 48 52 54 52 70 60 70 M25 47 28 58 39 53"],
      [12, 45, "M19 48 40 48 52 54 52 70 60 70 M25 46 29 31 29 17"],
    ],
    floorPress: [
      [14, 60, "M21 63 43 66 53 51 65 70 72 70 M26 63 34 69 39 55"],
      [14, 60, "M21 63 43 66 53 51 65 70 72 70 M26 63 30 47 30 33"],
    ],
    lateralRaise: [
      [40, 11, "M40 19 40 44 M40 24 28 26 24 40 19 49 M40 24 52 26 56 40 61 49 M40 44 32 57 30 70 M40 44 48 57 50 70"],
      [40, 11, "M40 19 40 44 M40 24 28 26 15 28 5 29 M40 24 52 26 65 28 75 29 M40 44 32 57 30 70 M40 44 48 57 50 70"],
    ],
    curl: [
      [39, 11, "M38 19 37 43 38 57 38 70 45 70 M38 23 42 37 44 50"],
      [39, 11, "M38 19 37 43 38 57 38 70 45 70 M38 23 42 37 48 24"],
    ],
    row: [
      [53, 24, "M47 29 28 43 37 57 38 70 45 70 M28 44 22 58 21 70 28 70 M45 31 46 44 47 56"],
      [53, 24, "M47 29 28 43 37 57 38 70 45 70 M28 44 22 58 21 70 28 70 M45 31 35 32 41 43"],
    ],
    hinge: [
      [40, 12, "M39 20 37 43 40 56 38 70 46 70 M39 24 42 37 45 49"],
      [60, 32, "M53 36 29 41 40 56 38 70 46 70 M53 38 49 50 46 62"],
    ],
    legPress: [
      [19, 41, "M24 49 38 62 49 44 65 49 69 41 M28 52 37 53 41 60"],
      [19, 41, "M24 49 38 62 55 52 70 40 74 33 M28 52 37 53 41 60"],
    ],
    pulldown: [
      [40, 22, "M40 30 40 52 49 56 49 70 57 70 M40 33 27 20 26 8 M40 33 53 20 54 8"],
      [40, 22, "M40 30 40 52 49 56 49 70 57 70 M40 33 25 36 26 25 M40 33 55 36 54 25"],
    ],
    seatedPress: [
      [28, 20, "M27 28 27 50 48 53 49 70 57 70 M27 32 33 44 41 33"],
      [28, 20, "M27 28 27 50 48 53 49 70 57 70 M27 32 41 34 61 34"],
    ],
    pallof: [
      [31, 16, "M30 24 29 46 27 70 35 70 M30 28 36 40 42 31"],
      [31, 16, "M30 24 29 46 27 70 35 70 M30 28 45 31 63 31"],
    ],
    legCurl: [
      [17, 40, "M24 45 44 45 57 50 72 53 M26 46 14 52 9 52"],
      [17, 40, "M24 45 44 45 57 49 55 33 M26 46 14 52 9 52"],
    ],
    wallPushup: [
      [51, 24, "M47 31 38 50 31 69 40 70 M47 33 59 38 72 38"],
      [61, 26, "M55 33 42 50 31 69 40 70 M55 35 55 46 72 38"],
    ],
    fly: [
      [40, 13, "M40 21 40 46 M40 26 24 30 9 39 M40 26 56 30 71 39 M40 46 32 57 29 70 M40 46 48 57 51 70"],
      [40, 13, "M40 21 40 46 M40 26 28 32 39 40 M40 26 52 32 41 40 M40 46 32 57 29 70 M40 46 48 57 51 70"],
    ],
    pullup: [
      [40, 33, "M40 41 40 55 38 63 40 70 M40 43 24 27 24 9 M40 43 56 27 56 9"],
      [40, 9, "M40 17 40 37 38 48 40 56 M40 19 23 23 24 9 M40 19 57 23 56 9"],
    ],
    seatedRow: [
      [21, 31, "M20 39 26 56 45 52 61 61 67 56 M20 42 39 47 57 47"],
      [19, 32, "M20 40 26 56 45 52 61 61 67 56 M19 42 11 48 28 48"],
    ],
    pike: [
      [60, 42, "M55 44 35 25 19 48 12 70 M55 46 60 57 64 70"],
      [67, 58, "M60 58 34 26 18 49 12 70 M59 58 50 62 64 70"],
    ],
    overhead: [
      [40, 19, "M40 27 40 49 M40 29 23 37 24 23 M40 29 57 37 56 23 M40 49 32 70 M40 49 48 70"],
      [40, 19, "M40 27 40 49 M40 29 28 18 29 5 M40 29 52 18 51 5 M40 49 32 70 M40 49 48 70"],
    ],
    facePull: [
      [32, 19, "M31 27 28 47 26 58 26 70 34 70 M31 31 48 28 63 24"],
      [32, 19, "M31 27 28 47 26 58 26 70 34 70 M31 31 40 22 34 17"],
    ],
    rearFly: [
      [56, 28, "M51 34 29 42 34 57 34 70 41 70 M49 36 47 48 46 59"],
      [56, 28, "M51 34 29 42 34 57 34 70 41 70 M49 36 37 28 25 23"],
    ],
    extension: [
      [42, 20, "M42 28 41 47 39 58 39 70 46 70 M43 29 46 15 34 26"],
      [42, 20, "M42 28 41 47 39 58 39 70 46 70 M43 29 46 15 46 5"],
    ],
    pushdown: [
      [39, 19, "M38 27 37 47 37 57 36 70 44 70 M38 30 42 43 55 38"],
      [39, 19, "M38 27 37 47 37 57 36 70 44 70 M38 30 42 43 47 56"],
    ],
    deadBug: [
      [15, 61, "M22 65 43 66 45 46 63 46 M25 64 28 48 29 34"],
      [15, 61, "M22 65 43 66 56 57 73 58 M25 64 13 53 4 50 M43 66 45 46 63 46 M26 64 29 34"],
    ],
    sidePlank: [
      [60, 40, "M54 47 33 61 13 66 8 70 M54 48 55 69 69 69 M54 48 43 51 35 57"],
      [60, 36, "M54 43 33 51 13 62 8 70 M54 43 55 69 69 69 M54 44 42 47 35 51"],
    ],
    hollow: [
      [15, 61, "M23 65 42 67 58 53 66 70 M26 64 16 57 9 52"],
      [18, 52, "M25 56 43 67 61 57 75 53 M24 55 15 47 9 39"],
    ],
    mountain: [
      [59, 34, "M54 41 31 49 18 61 8 70 M54 43 56 56 56 70"],
      [59, 34, "M54 41 31 49 19 60 9 70 M31 49 47 56 39 65 M54 43 56 56 56 70"],
    ],
    singleBridge: [
      [14, 61, "M22 64 41 67 53 51 64 70 71 70 M41 66 55 58 70 51 M24 65 44 70 50 70"],
      [14, 61, "M22 64 41 50 53 43 64 70 71 70 M41 50 57 43 71 38 M24 65 44 70 50 70"],
    ],
    hipThrust: [
      [22, 45, "M28 49 40 64 53 51 63 70 70 70 M30 51 38 49 44 60"],
      [21, 44, "M28 48 43 48 56 47 63 70 70 70 M30 48 38 41 45 46"],
    ],
    swing: [
      [55, 31, "M49 37 28 42 34 57 34 70 44 70 M47 38 42 52 31 58"],
      [39, 10, "M39 18 37 44 35 58 35 70 45 70 M39 22 54 28 68 29"],
    ],
    wallSit: [
      [20, 13, "M20 21 19 43 31 58 41 70 49 70 M20 24 24 34 30 43"],
      [20, 27, "M19 35 18 53 43 53 42 70 50 70 M20 37 29 46 41 49"],
    ],
    legExtension: [
      [27, 22, "M27 30 25 49 46 52 47 69 55 69 M27 34 36 43 42 50"],
      [27, 22, "M27 30 25 49 46 52 64 49 68 42 M27 34 36 43 42 50"],
    ],
    singleHinge: [
      [39, 12, "M39 20 37 43 38 57 38 70 46 70 M37 43 28 55 23 65 M39 24 44 36 45 48"],
      [60, 37, "M53 41 31 43 38 57 38 70 46 70 M31 43 18 43 6 44 M51 42 50 54 48 63"],
    ],
    singleCalf: [
      [38, 14, "M39 22 37 44 36 57 36 70 46 70 M37 44 29 54 23 56 M40 25 49 34 62 34"],
      [38, 9, "M39 17 37 39 36 52 38 64 46 70 M37 39 29 49 23 51 M40 20 49 29 62 34"],
    ],
    seatedCalf: [
      [26, 23, "M26 31 24 52 43 52 44 70 54 70 M26 34 34 43 43 48"],
      [26, 23, "M26 31 24 52 43 48 46 64 54 70 M26 34 34 43 43 45"],
    ],
  };

  const diagramSupports = {
    inclinePushup: "M61 49H77 M65 50V70 M74 50V70",
    declinePushup: "M1 45H22 M5 46V70 M18 46V70",
    benchPress: "M4 54H45 M10 55V70 M39 55V70",
    hipThrust: "M6 54H27 M10 55V70 M22 55V70",
    legPress: "M12 52 32 69H48 M61 62 75 36",
    pulldown: "M21 8H59 M40 8V2 M27 57H49 M28 57V70",
    pullup: "M18 8H62",
    seatedRow: "M12 61H31 M14 62V70 M61 61 70 48",
    seatedPress: "M20 29V57H44 M25 57V70",
    legCurl: "M6 53H57 M11 53V70 M46 54V70",
    wallPushup: "M72 10V70",
    wallSit: "M12 10V70",
    legExtension: "M20 30V56H48 M27 56V70",
    seatedCalf: "M17 56H32 M20 56V70",
  };

  function movementDiagram(id) {
    const exercise = catalog[id];
    const key = id === "reverseSnowAngel" ? "proneSweep" : exercise?.diagram;
    const frames = movementFrames[key];
    if (!frames) return "";
    const bench = diagramSupports[key];
    const hold = exercise.unit === "sec";
    return `<figure class="movement-diagram"><svg viewBox="0 0 220 100" role="img"
      aria-label="${hold ? "準備姿勢と保持する姿勢" : "運動の開始姿勢と切り返す位置"}" fill="none">
      ${frames.map(([x, y, path], index) => `<g transform="translate(${index ? 128 : 12} 0)">
        <path d="M4 72H76${bench ? ` ${bench}` : ""}" stroke="currentColor" opacity=".28" stroke-width="1.6" stroke-linecap="round"/>
        <path d="${path}" stroke="currentColor" stroke-width="3.8" stroke-linecap="round" stroke-linejoin="round"/>
        <circle cx="${x}" cy="${y}" r="5.6" fill="currentColor"/>
        <text x="40" y="91" text-anchor="middle" fill="currentColor" font-size="9" font-family="sans-serif">${index ? hold ? "キープ" : "折り返し" : "開始"}</text>
      </g>`).join("")}
      <path d="M98 42h23m-6-6 6 6-6 6" stroke="var(--accent, currentColor)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
    </svg></figure>`;
  }

  function readCustomExercises(rows) {
    if (rows == null) return [];
    if (!Array.isArray(rows) || rows.length > 120) return null;
    const custom = [];
    const ids = new Set();
    for (const row of rows) {
      const name = typeof row?.name === "string" ? row.name.trim() : "";
      if (!/^(custom:)[\w-]{1,100}$/.test(row?.id ?? "") || ids.has(row.id) || !name || name.length > 60 ||
          !Object.hasOwn(regionNames, row.region) || !Array.isArray(row.devices) || !row.devices.every(id => Object.hasOwn(deviceNames, id)) ||
          !["reps", "sec"].includes(row.unit)) return null;
      if (row.cues != null && (!Array.isArray(row.cues) || row.cues.length > 6 ||
          !row.cues.every(cue => typeof cue === "string" && cue.trim().length <= 120))) return null;
      ids.add(row.id);
      custom.push({ id: row.id, name, region: row.region, devices: [...new Set(row.devices)], unit: row.unit,
        load: row.load === true, unilateral: row.unilateral === true, cues: (row.cues ?? []).map(cue => cue.trim()).filter(Boolean) });
    }
    return custom;
  }

  function setCustomExercises(rows) {
    const custom = readCustomExercises(rows);
    if (custom === null) return false;
    for (const id of Object.keys(catalog)) if (catalog[id].custom) delete catalog[id];
    for (const row of custom) catalog[row.id] = exerciseDefinition(row.id, row.name, row.region, row.devices, null,
      "regular", row.load, row.cues, row.unit, row.unilateral, true);
    return true;
  }

  const movements = {
    knee: { label: "脚", ids: ["squat", "reverseLunge", "dumbbellSquat", "legPress"] },
    push: { label: "胸・腕", ids: ["kneePushup", "pushup", "floorPress", "chestPress"] },
    pull: { label: "背中", ids: ["proneY", "dumbbellRow", "latPulldown"] },
    hip: { label: "お尻・もも裏", ids: ["bridge", "dumbbellHinge", "legCurl"] },
    core: { label: "体幹", ids: ["birdDog", "crunch", "plank"] },
  };
  const movementFor = Object.fromEntries(Object.values(movements).flatMap(group =>
    group.ids.map(id => [id, group])));

  function oneOf(values, value, fallback) {
    return Object.hasOwn(values, value) ? value : fallback;
  }

  function profile(values = {}) {
    values = values || {};
    const goal = oneOf(labels.goal, values.goal, defaults.goal);
    return {
      equipment: oneOf(labels.equipment, values.equipment, defaults.equipment),
      level: oneOf(labels.level, values.level, defaults.level),
      goal,
      days: [2, 3, 4, 5].includes(Number(values.days)) ? Number(values.days) : defaults.days,
      minutes: [5, 10, 20, 30, 45].includes(Number(values.minutes)) ? Number(values.minutes) : defaults.minutes,
      manualDays: values.manualDays === true,
    };
  }

  function available(values) {
    const { equipment } = profile(values);
    return Object.values(catalog).filter(item => !item.mobility && !["benchPushup", "benchPress"].includes(item.id) &&
      (item.equipment === "body" || item.equipment === equipment || (equipment === "gym" && item.equipment === "dumbbell")));
  }

  function alternatives(id, equipment) {
    if (!Object.hasOwn(movementFor, id)) return [];
    const settings = typeof equipment === "string" ? { equipment } : equipment;
    const allowed = new Set(available(settings).map(item => item.id));
    return movementFor[id].ids.filter(option => option !== id && allowed.has(option))
      .map(option => catalog[option]);
  }

  function isDateKey(value) {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const day = new Date(`${value}T12:00:00`);
    return !Number.isNaN(day.getTime()) && day.getFullYear() === Number(value.slice(0, 4)) &&
      day.getMonth() + 1 === Number(value.slice(5, 7)) && day.getDate() === Number(value.slice(8));
  }

  function localDate(date = new Date()) {
    if (typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date)) return isDateKey(date) ? date : "";
    const value = new Date(date);
    if (Number.isNaN(value.getTime())) return "";
    return [value.getFullYear(), value.getMonth() + 1, value.getDate()]
      .map(part => String(part).padStart(2, "0")).join("-");
  }

  function activityDay(entry) {
    return isDateKey(entry?.activityDay) ? entry.activityDay : entry?.date ? localDate(entry.date) : "";
  }

  function dateAtOffset(date, offset) {
    const day = new Date(`${localDate(date)}T12:00:00`);
    day.setDate(day.getDate() + offset);
    return localDate(day);
  }

  function positiveNumber(value) {
    const result = Number(value);
    return Number.isFinite(result) && result > 0 ? result : 0;
  }

  function workingSet(set) {
    return Boolean(set && set.kind !== "warmup" && set.type !== "warmup");
  }

  function setValue(set, exercise, side) {
    if (!workingSet(set)) return 0;
    const measure = positiveNumber(exercise.unit === "sec" ? set.seconds : set.reps);
    if (side === "left" || side === "right") return positiveNumber(set[side]) || (set.side === side ? measure : 0);
    if (exercise.unilateral && (set.left != null || set.right != null)) {
      return Math.min(positiveNumber(set.left), positiveNumber(set.right));
    }
    return measure;
  }

  function setsFor(workout, id) {
    return (workout.items || []).filter(item => item?.id === id)
      .flatMap(item => Array.isArray(item.sets) ? item.sets.filter(Boolean) : []);
  }

  function latestFirst(workouts, day = "9999-12-31") {
    return workouts.filter(workout => {
      const recordedDay = activityDay(workout);
      return recordedDay && recordedDay <= day;
    }).sort((left, right) => {
      const leftTime = new Date(left.date || activityDay(left)).getTime();
      const rightTime = new Date(right.date || activityDay(right)).getTime();
      return rightTime - leftTime || activityDay(right).localeCompare(activityDay(left));
    });
  }

  function setWeight(exercise, set) {
    return exercise.load ? round(positiveNumber(set?.weight), 3) : 0;
  }

  function comparableSession(workout, exercise, weight, side) {
    const items = (workout.items || []).filter(item => item?.id === exercise.id);
    const valuesAtWeight = item => (item.sets || []).filter(set => setWeight(exercise, set) === weight)
      .map(set => setValue(set, exercise, side)).filter(Boolean);
    const values = items.flatMap(valuesAtWeight);
    if (!values.length) return null;

    const plannedItem = items.find(item => {
      const planned = item.planned;
      return Number.isSafeInteger(planned?.sets) && planned.sets > 0 &&
        Number.isSafeInteger(planned.target) && planned.target > 0 &&
        setWeight(exercise, planned) === weight && valuesAtWeight(item).length > 0;
    });
    const planned = plannedItem?.planned;
    const completed = plannedItem ? valuesAtWeight(plannedItem).slice(0, planned.sets) : values;
    return {
      workout, planned, minimum: Math.min(...completed), maximum: Math.max(...values),
      hitsTarget: Boolean(planned && completed.length === planned.sets && completed.every(value => value >= planned.target)),
    };
  }

  function performance(id, workouts = [], weight = 0, side) {
    const exercise = catalog[id];
    if (!exercise || exercise.mobility) return { latest: null, best: null };
    const chosenWeight = setWeight(exercise, { weight });
    const sessions = latestFirst(workouts).map(workout => comparableSession(workout, exercise, chosenWeight, side))
      .filter(Boolean);
    return {
      latest: sessions[0]?.maximum ?? null,
      best: sessions.length ? Math.max(...sessions.map(session => session.maximum)) : null,
    };
  }

  function boundedTarget(exercise, value) {
    const minimum = exercise.unit === "sec" ? 5 : 1;
    const maximum = exercise.unit === "sec" ? 90 : 24;
    return Math.max(minimum, Math.min(maximum, Math.floor(value)));
  }

  function exerciseTarget(id, values, readiness = "normal", workouts = [], options = {}) {
    if (!Object.hasOwn(catalog, id)) return null;
    const exercise = catalog[id];
    if (exercise.mobility) return { target: exercise.base, weight: 0, reason: "無理なく動ける時間の目安です。" };
    const settings = profile(values);
    const history = latestFirst(workouts, localDate(options.now));
    const previous = history.flatMap(workout => setsFor(workout, id).slice().reverse())
      .find(set => setValue(set, exercise));
    const weight = setWeight(exercise, options.weight === undefined ? previous : { weight: options.weight });
    const sessions = history.map(workout => comparableSession(workout, exercise, weight)).filter(Boolean);
    const [latest, earlier] = sessions;
    const reference = sessions.find(session => session.workout.readiness !== "light") ?? latest;
    const step = exercise.unit === "sec" ? 5 : 1;
    const levelBonus = { beginner: 0, regular: 2, advanced: 4 }[settings.level];
    const enduranceBonus = settings.goal === "endurance" ? 2 : 0;
    const initial = exercise.base + (levelBonus + enduranceBonus) * step;
    let target = reference ? Math.min(reference.planned?.target ?? Infinity, reference.minimum) : initial;
    let reason = reference ? "同じ条件での実績をもとに設定しました。" : "経験と目的に合わせた最初の目安です。";

    if (["hard", "heavy"].includes(latest?.workout.effort)) {
      target = Math.min(target, latest.minimum, latest.planned?.target ?? Infinity) - step;
      reason = "前回はきつかったので、目安を一段軽くしました。";
    } else if (readiness !== "light" && latest?.hitsTarget && earlier?.hitsTarget &&
      latest.workout.effort === "easy" && earlier.workout.effort === "easy" &&
      latest.workout.readiness !== "light" && earlier.workout.readiness !== "light" &&
      latest.planned.sets === earlier.planned.sets && latest.planned.target === earlier.planned.target) {
      target = latest.planned.target + step;
      reason = target === boundedTarget(exercise, target) ? "同じ条件で2回余裕をもって達成できたので、目安を一段上げました。"
        : "目安の上限に達したので、今のペースを維持します。";
    }
    if (readiness === "light") {
      target *= 0.75;
      reason = "今日は軽めの目安にしました。";
    }
    return { target: boundedTarget(exercise, target), weight, reason };
  }

  function estimatedSeconds(items, rest) {
    const workingSeconds = items.reduce((total, item) => {
      const exercise = catalog[item.id];
      const secondsPerUnit = (exercise.unit === "sec" ? 1 : 4) * (exercise.unilateral && item.unilateral ? 2 : 1);
      return total + item.target * secondsPerUnit * item.sets;
    }, 0);
    const sets = items.reduce((total, item) => total + item.sets, 0);
    return 30 + items.length * 20 + workingSeconds + Math.max(0, sets - 1) * rest;
  }

  function planCandidates(settings, history, useBodyweight, variant) {
    const equipment = useBodyweight ? "body" : settings.equipment;
    const allowed = new Set(available({ equipment }).map(item => item.id));
    const latestUse = new Map();
    for (const workout of history) for (const item of workout.items || []) {
      if (!Object.hasOwn(catalog, item?.id) || !item.sets?.some(set => setValue(set, catalog[item.id]))) continue;
      const group = movementFor[item.id];
      const day = activityDay(workout);
      if (day > (latestUse.get(group) ?? "")) latestUse.set(group, day);
    }
    const programOrders = { A: ["knee", "push", "pull", "hip", "core"], B: ["hip", "pull", "core", "knee", "push"] };
    const groups = Object.hasOwn(programOrders, variant)
      ? programOrders[variant].map(key => movements[key])
      : Object.values(movements).sort((a, b) => (latestUse.get(a) ?? "").localeCompare(latestUse.get(b) ?? ""));
    return groups.map(group => {
        const possible = group.ids.filter(id => allowed.has(id));
        const equivalentEquipment = possible.filter(id => catalog[id].equipment === equipment);
        const options = equivalentEquipment.length ? equivalentEquipment : possible;
        if (variant === "B" && options.length > 1 && !(group === movements.push && settings.level === "beginner")) return options.at(-1);
        const familiar = history.flatMap(workout => workout.items || [])
          .find(item => options.includes(item?.id) && item.sets?.some(set => setValue(set, catalog[item.id])));
        if (familiar) return familiar.id;
        if (!useBodyweight && settings.level !== "beginner") {
          if (group === movements.push && options.includes("pushup")) return "pushup";
          if (group === movements.core) return "plank";
        }
        return options[0];
      });
  }

  function shortenToFit(items, budget, rest) {
    while (estimatedSeconds(items, rest) > budget) {
      const reduce = items.reduce((highest, item) => {
        const step = catalog[item.id].unit === "sec" ? 5 : 1;
        return item.target > step && (!highest || item.target > highest.target) ? item : highest;
      }, null);
      if (!reduce) break;
      const exercise = catalog[reduce.id];
      const step = exercise.unit === "sec" ? 5 : 1;
      reduce.target = boundedTarget(exercise, reduce.target - step);
    }
  }

  function plan(values, readiness = "normal", workouts = [], now = new Date(), variant) {
    const settings = profile(values);
    const history = latestFirst(workouts, localDate(now));
    const loadedDates = new Set(history.filter(workout => workout.readiness !== "light")
      .map(activityDay));
    const needsRecovery = loadedDates.has(dateAtOffset(now, -1)) && loadedDates.has(dateAtOffset(now, -2));
    const intensity = needsRecovery ? "light" : oneOf(labels.readiness, readiness, "normal");
    const isRecovery = intensity === "light";
    const budgetMinutes = isRecovery ? Math.min(20, settings.minutes) : settings.minutes;
    const rest = budgetMinutes === 5 || isRecovery ? 45 : settings.goal === "strength" ? 90 : 60;
    const budget = budgetMinutes * 60;
    const maxMovements = { 5: 2, 10: 3, 20: 4, 30: 4, 45: 5 }[budgetMinutes];
    const maxSets = isRecovery ? 1 : { 5: 1, 10: 2, 20: 2, 30: 3, 45: 4 }[budgetMinutes];
    const ids = planCandidates(settings, history, isRecovery, variant);
    const choices = ids.slice(0, maxMovements).map(id => {
      const { target, weight } = exerciseTarget(id, settings, intensity, history, { now });
      return { id, sets: 1, target, weight };
    });
    const items = choices.slice(0, 2);
    shortenToFit(items, budget, rest);
    for (const item of choices.slice(2)) {
      if (estimatedSeconds([...items, item], rest) <= budget) items.push(item);
    }
    for (let round = 2; round <= maxSets; round += 1) for (const item of items) {
      item.sets += 1;
      if (estimatedSeconds(items, rest) > budget) item.sets -= 1;
    }

    const title = budgetMinutes === 5 ? "5分メニュー" : isRecovery ? "軽めの全身トレーニング" : "全身トレーニング";
    const reason = needsRecovery ? "筋トレが2日続いたので、今日は自重で軽めに動きます。" :
      isRecovery ? "各種目を軽めに1セットずつ、無理なく進めます。" :
      variant ? `今日は${movementFor[items[0].id].label}から始め、全身を鍛えます。` :
      history.length ? `記録をもとに、最近の出番が少ない${movementFor[items[0].id].label}から始めます。` :
      "使える器具と経験に合わせて、始めやすい種目を組みました。";
    const estimate = estimatedSeconds(items, rest);
    return {
      title, reason, description: reason, readiness: intensity, equipment: isRecovery ? "body" : settings.equipment,
      minutes: Math.ceil(estimate / 60), timeBudgetMinutes: budgetMinutes, estimatedSeconds: estimate,
      rest, isRecovery, items,
    };
  }

  function mondayOf(value) {
    const date = new Date(`${localDate(value)}T12:00:00`);
    return dateAtOffset(value, -((date.getDay() + 6) % 7));
  }

  function weeklyTarget(values, workouts = [], runs = [], now = new Date()) {
    const settings = profile(values);
    if (settings.manualDays) return settings.days;

    const monday = mondayOf(now);
    const earliest = dateAtOffset(monday, -14);
    const oldestWeekEnd = dateAtOffset(monday, -8);
    const recordedDays = [...workouts, ...runs].map(activityDay).filter(Boolean);
    if (!recordedDays.some(day => day <= oldestWeekEnd)) return defaults.days;
    const previousDays = new Set(recordedDays.filter(day => day >= earliest && day < monday));
    return Math.max(2, Math.min(4, Math.round(previousDays.size / 2)));
  }

  function week(workouts = [], runs = [], now = new Date()) {
    const monday = mondayOf(now);
    const today = localDate(now);
    const sessions = Array.from({ length: 7 }, (_, day) => ({
      date: dateAtOffset(monday, day),
      count: 0,
      minutes: 0,
      distance: 0,
    }));
    const daily = new Map(sessions.filter(session => session.date <= today).map(session => [session.date, session]));
    for (const workout of workouts) {
      const session = daily.get(activityDay(workout));
      if (session) {
        session.count += 1;
        session.minutes += positiveNumber(workout.duration) / 60;
      }
    }
    for (const run of runs) {
      const session = daily.get(activityDay(run));
      if (session) {
        session.count += 1;
        session.minutes += positiveNumber(run.duration) / 60;
        session.distance += positiveNumber(run.distance);
      }
    }
    return {
      count: sessions.filter(session => session.count > 0).length,
      minutes: Math.round(sessions.reduce((total, session) => total + session.minutes, 0)),
      sessions,
      distance: round(sessions.reduce((total, session) => total + session.distance, 0), 3),
    };
  }

  function round(value, decimals) {
    const factor = 10 ** decimals;
    return Math.round(value * factor) / factor;
  }

  function movementBests(workouts) {
    const exercises = {};
    for (const workout of workouts) {
      const volumes = {};
      for (const item of workout.items || []) {
        const movement = catalog[item.id];
        if (!movement || movement.mobility) continue;
        for (const set of item.sets || []) {
          if (!workingSet(set)) continue;
          const value = setValue(set, movement);
          const sides = movement.unilateral ? ["left", "right"].map(side => [side, setValue(set, movement, side)])
            .filter(([, actual]) => actual > 0) : [];
          if (!value && !sides.length) continue;
          const weight = setWeight(movement, set);
          const record = exercises[item.id] ||= { reps: 0, seconds: 0, weight: 0, volume: 0, repsByWeight: {} };
          for (const [side, actual] of sides) {
            const bySide = record.bySide ||= {};
            const sideBest = bySide[side] ||= { best: 0, repsByWeight: {} };
            sideBest.best = Math.max(sideBest.best, actual);
            sideBest.repsByWeight[weight] = Math.max(sideBest.repsByWeight[weight] || 0, actual);
          }
          if (!value) continue;
          if (movement.unit === "sec") record.seconds = Math.max(record.seconds, value);
          else record.reps = Math.max(record.reps, value);
          if (movement.load) {
            record.weight = Math.max(record.weight, weight);
            record.repsByWeight[weight] = Math.max(record.repsByWeight[weight] || 0, value);
            volumes[item.id] = (volumes[item.id] || 0) + weight * value;
          }
        }
      }
      for (const [id, volume] of Object.entries(volumes)) {
        exercises[id].volume = Math.max(exercises[id].volume, round(volume, 2));
      }
    }
    return exercises;
  }

  const runBestDistances = Object.freeze([1, 3, 5, 10]);

  function readRunEvidence(value) {
    if (value?.version !== 1 || !Array.isArray(value.segments) || value.segments.length > 30000 ||
        (value.legacyLapCount != null && (!Number.isSafeInteger(value.legacyLapCount) || value.legacyLapCount < 0)) ||
        ![value.activeMillis, value.elapsedMillis, value.manualPausedMillis, value.trustedMillis, value.movingMillis]
          .every(time => Number.isSafeInteger(time) && time >= 0) ||
        value.elapsedMillis < value.activeMillis + value.manualPausedMillis ||
        value.trustedMillis > value.activeMillis || value.movingMillis > value.trustedMillis) return null;
    let previousTime = 0;
    let previousDistance = 0;
    let previousSpan = 0;
    for (const row of value.segments) {
      if (!Array.isArray(row) || row.length !== 5 || !row.every(Number.isSafeInteger)) return null;
      const [from, to, start, end, span] = row;
      if (from < previousTime || to <= from || to > value.activeMillis || start < previousDistance || end <= start || span < previousSpan) return null;
      previousTime = to;
      previousDistance = end;
      previousSpan = span;
    }
    if (value.gaps != null) {
      if (!Array.isArray(value.gaps) || value.gaps.length > 30000) return null;
      let lastEnd = 0;
      for (const row of value.gaps) {
        if (!Array.isArray(row) || row.length !== 3 || !row.every(Number.isSafeInteger)) return null;
        const [from, to, distance] = row;
        if (from < lastEnd || to <= from || to > value.activeMillis || distance < 0) return null;
        lastEnd = to;
      }
    }
    return value;
  }

  function distanceEvidenceSpans(run) {
    if (run?.source !== "gps" || !Number.isFinite(run.distance) || !Number.isFinite(run.duration)) return null;
    const proof = readRunEvidence(run.runEvidence);
    if (!proof) return null;
    const distanceLimit = Math.round(run.distance * 1000000);
    const timeLimit = run.duration === Math.floor(proof.activeMillis / 1000) ? proof.activeMillis : run.duration * 1000;
    const spans = [];
    for (const [from, to, start, end, id] of proof.segments) {
      if (start >= distanceLimit || from >= timeLimit) break;
      const fraction = Math.min(1, (distanceLimit - start) / (end - start), (timeLimit - from) / (to - from));
      const row = [from, from + (to - from) * fraction, start, start + (end - start) * fraction, id];
      const tail = spans.at(-1);
      if (tail?.at(-1)?.[4] === id && tail.at(-1)[3] === start) tail.push(row);
      else spans.push([row]);
      if (fraction < 1) break;
    }
    return spans;
  }

  function distanceBoundary(span, distance, startsHere = false) {
    let low = 0;
    let high = span.length - 1;
    while (low < high) {
      const middle = Math.floor((low + high) / 2);
      const end = span[middle][3];
      if (end < distance || (startsHere && end === distance)) low = middle + 1;
      else high = middle;
    }
    const [from, to, start, end] = span[low];
    return from + (to - from) * ((distance - start) / (end - start));
  }

  function runStartLapSeconds(run) {
    const spans = distanceEvidenceSpans(run);
    if (spans && !run.runEvidence.legacyLapCount) {
      const first = spans[0];
      if (!first?.length || first[0][2] !== 0 || first[0][0] > 15000) return [];
      const laps = [];
      let previousTime = 0;
      for (let distance = 1000000; distance <= first.at(-1)[3]; distance += 1000000) {
        const time = distanceBoundary(first, distance);
        laps.push(Math.max(1, Math.round((time - previousTime) / 1000)));
        previousTime = time;
      }
      return laps;
    }
    if (run?.source !== "gps" || !Array.isArray(run.lapSeconds) ||
        !Number.isFinite(run.distance) || !Number.isFinite(run.duration)) return [];
    const laps = [];
    let elapsed = 0;
    const limit = spans ? run.runEvidence.legacyLapCount : run.lapSeconds.length;
    for (const [index, seconds] of run.lapSeconds.slice(0, limit).entries()) {
      const distance = index + 1;
      if (distance > run.distance || !Number.isSafeInteger(seconds) || seconds < 1) break;
      elapsed += seconds;
      // Old native checkpoints round each lap to whole seconds.
      if (elapsed > run.duration + Math.ceil(distance / 2)) break;
      laps.push(seconds);
    }
    return laps;
  }

  function runDistanceTimes(run) {
    const spans = distanceEvidenceSpans(run);
    const result = {};
    if (spans && !run.runEvidence.legacyLapCount) {
      const first = spans[0];
      if (!first?.length || first[0][2] !== 0 || first[0][0] > 15000) return result;
      for (const distance of runBestDistances) {
        if (distance * 1000000 > first.at(-1)[3]) break;
        result[distance] = Math.max(1, Math.round(distanceBoundary(first, distance * 1000000) / 1000));
      }
      return result;
    }
    let elapsed = 0;
    for (const [index, seconds] of runStartLapSeconds(run).slice(0, runBestDistances.at(-1)).entries()) {
      const distance = index + 1;
      elapsed += seconds;
      if (runBestDistances.includes(distance)) result[distance] = elapsed;
    }
    return result;
  }

  function runRollingDistanceTimes(run) {
    const result = {};
    for (const span of distanceEvidenceSpans(run) ?? []) {
      const first = span[0][2];
      const last = span.at(-1)[3];
      for (const distance of runBestDistances) {
        const length = distance * 1000000;
        if (last - first < length) break;
        let best = Infinity;
        // Duration is piecewise linear; its minimum begins or ends on a measured boundary.
        for (const row of span) for (const at of [row[2], row[3]]) {
          for (const start of [at, at - length]) {
            const end = start + length;
            if (start < first || end > last) continue;
            best = Math.min(best, distanceBoundary(span, end) - distanceBoundary(span, start, true));
          }
        }
        if (best !== Infinity) {
          const seconds = Math.max(1, Math.round(best / 1000));
          result[distance] = Math.min(result[distance] ?? Infinity, seconds);
        }
      }
    }
    return result;
  }

  function runGpsGaps(run) {
    if (run?.source !== "gps") return [];
    const proof = readRunEvidence(run.runEvidence);
    if (!proof) return [];
    if (proof.gaps) {
      const gaps = [];
      for (const [from, to, distance] of proof.gaps) {
        const meters = distance / 1000;
        const previous = gaps.at(-1);
        if (previous?.to === from && previous.meters === meters) previous.to = to;
        else gaps.push({ from, to, meters });
      }
      return gaps;
    }
    const spans = distanceEvidenceSpans({ ...run,
      distance: (proof.segments.at(-1)?.[3] ?? 0) / 1000000,
      duration: Math.floor(proof.activeMillis / 1000),
    });
    const gaps = [];
    let previous = null;
    for (const span of spans) {
      const first = span[0];
      if (previous ? first[0] > previous[1] : first[0] > 15000) {
        gaps.push({ from: previous?.[1] ?? 0, to: first[0], meters: first[2] / 1000 });
      }
      previous = span.at(-1);
    }
    if (proof.activeMillis - (previous?.[1] ?? 0) > 15000) gaps.push({
      from: previous?.[1] ?? 0, to: proof.activeMillis, meters: (previous?.[3] ?? 0) / 1000,
    });
    return gaps;
  }

  function runningBests(runs) {
    const result = { distance: 0, duration: 0, pace: 0, times: {}, rollingTimes: {} };
    for (const run of runs) {
      const distance = round(positiveNumber(run.distance), 3);
      const duration = positiveNumber(run.duration);
      result.distance = Math.max(result.distance, distance);
      result.duration = Math.max(result.duration, duration);
      if (distance >= 1 && duration > 0) {
        const pace = Math.round(duration / distance);
        if (pace > 0 && (!result.pace || pace < result.pace)) result.pace = pace;
      }
      for (const [fixedDistance, seconds] of Object.entries(runDistanceTimes(run))) {
        if (!result.times[fixedDistance] || seconds < result.times[fixedDistance]) result.times[fixedDistance] = seconds;
      }
      for (const [fixedDistance, seconds] of Object.entries(runRollingDistanceTimes(run))) {
        if (!result.rollingTimes[fixedDistance] || seconds < result.rollingTimes[fixedDistance]) result.rollingTimes[fixedDistance] = seconds;
      }
    }
    return result;
  }

  function bests(workouts = [], runs = []) {
    return { exercises: movementBests(workouts), run: runningBests(runs) };
  }

  function difference(label, previous, value, unit, lowerIsBetter = false) {
    if (!value) return [];
    const delta = previous ? round(lowerIsBetter ? previous - value : value - previous, 3) : null;
    return [{ label, previous: previous || null, value, delta, unit }];
  }

  function historyBefore(entries, record) {
    const day = activityDay(record);
    const time = Date.parse(record.date);
    return latestFirst(entries.filter(entry => {
      if (entry === record || record.id && entry.id === record.id) return false;
      const previousDay = activityDay(entry);
      if (day && previousDay && previousDay !== day) return previousDay < day;
      const previousTime = Date.parse(entry.date);
      return !Number.isFinite(time) || !Number.isFinite(previousTime) || previousTime <= time;
    }));
  }

  function compareWorkout(workout, priorWorkouts = [], settings) {
    const results = movementBests([workout]);
    const history = historyBefore(priorWorkouts, workout);
    const records = movementBests(history);
    const nextHistory = [workout, ...history];
    return Object.entries(results).flatMap(([id, result]) => {
      const exercise = catalog[id];
      const byWeight = exercise.load ? result.repsByWeight : { 0: exercise.unit === "sec" ? result.seconds : result.reps };
      const measured = result.bySide ?
        Object.entries(result.bySide).flatMap(([side, best]) => Object.entries(best.repsByWeight)
          .map(([weight, value]) => ({ weight: Number(weight), value, side }))) :
        Object.entries(byWeight).map(([weight, value]) => ({ weight: Number(weight), value }));
      const comparisons = measured.filter(({ value }) => value > 0).sort((a, b) => b.weight - a.weight).map(({ weight, value, side }) => {
        const { latest: previous, best } = performance(id, history, weight, side);
        const label = [exercise.name, side === "left" ? "左" : side === "right" ? "右" : null].filter(Boolean).join(" · ");
        const next = exerciseTarget(id, settings, "normal", nextHistory, { weight, now: workout.date });
        return {
          id, weight, ...(side ? { side } : {}), label: exercise.load ? `${label}（${weight} kg）` : label,
          previous, best, value, delta: best === null ? null : value - best,
          unit: exercise.unit === "sec" ? "秒" : "回", nextTarget: next.target, nextReason: next.reason,
        };
      });
      if (result.weight > 0) {
        const lastWeightedSession = history.find(entry => setsFor(entry, id)
          .some(set => setValue(set, exercise) && setWeight(exercise, set)));
        const previous = lastWeightedSession ? movementBests([lastWeightedSession])[id].weight : null;
        const best = records[id]?.weight || null;
        comparisons.push({
          id, weight: result.weight, label: `${exercise.name}・最高重量`, unit: "kg",
          previous, best, value: result.weight, delta: best === null ? null : round(result.weight - best, 3),
          nextTarget: null, nextReason: "",
        });
      }
      return comparisons;
    });
  }

  function compareRun(run, priorRuns = []) {
    const history = historyBefore(priorRuns, run);
    const previous = runningBests(history);
    const value = runningBests([run]);
    const latest = history[0];
    const latestTimes = {};
    const latestRollingTimes = {};
    for (const recent of history) {
      for (const [distance, seconds] of Object.entries(runDistanceTimes(recent))) latestTimes[distance] ??= seconds;
      for (const [distance, seconds] of Object.entries(runRollingDistanceTimes(recent))) latestRollingTimes[distance] ??= seconds;
      if (runBestDistances.every(distance => (latestTimes[distance] || !value.times[distance]) &&
        (latestRollingTimes[distance] || !value.rollingTimes[distance]))) break;
    }
    return [
      ...difference("移動距離", previous.distance, value.distance, "km").map(item => ({ ...item, latest: latest?.distance || null })),
      ...difference("運動時間", previous.duration, value.duration, "秒").map(item => ({ ...item, latest: latest?.duration || null })),
      ...runBestDistances.flatMap(distance => difference(`${distance} km`, previous.times[distance], value.times[distance], "秒", true)
        .map(item => ({ ...item, latest: latestTimes[distance] ?? null, fixedDistance: distance }))),
      ...runBestDistances.flatMap(distance => difference(`途中の最速 ${distance} km`, previous.rollingTimes[distance], value.rollingTimes[distance], "秒", true)
        .map(item => ({ ...item, latest: latestRollingTimes[distance] ?? null, fixedDistance: distance }))),
    ];
  }

  const training = Object.freeze({
    activityDay, alternatives, available, bests, catalog, compareRun, compareWorkout, defaults, runDistanceTimes, runBestDistances,
    readRunEvidence, runRollingDistanceTimes, runStartLapSeconds, runGpsGaps,
    estimatedSeconds, exerciseTarget, labels, localDate, performance, plan, profile, shortenToFit, week, weeklyTarget,
    regionNames, deviceNames, readCustomExercises, setCustomExercises, setValue, workingSet, movementDiagram,
  });
  if (typeof module !== "undefined" && module.exports) module.exports = training;
  else globalThis.Training = training;
})();
