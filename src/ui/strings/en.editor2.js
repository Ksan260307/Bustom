// ============================================================
//  The workbench, part two: the inspector.
//
//  This is where a machine is actually tuned, so it is the densest text in
//  the game and the least forgiving to translate. Two habits throughout:
//
//  - A JOINT IS NAMED FOR THE BODY PART, not for the mechanism. The
//    Japanese says 「ひざ」 and 「股関節」, so the English says "Knee" and
//    "Hip" — not "one-axis limited hinge". Somebody building a leg is
//    thinking about a leg.
//
//  - THE RING DIAGNOSTIC KEEPS ITS SHAPE. Those four numbered causes are
//    split across separate strings so the emphasised words can be marked
//    up in the middle of a sentence; English word order moves them, so
//    each fragment is translated to sit in the same slot rather than to
//    read well alone.
// ============================================================

export const EDITOR2 = {

  // ---- the pause screen and the field legend
  '？ 使い方': '？ Help',
  '← 編集画面に戻る': '← Back to the workbench',
  '⌂ タイトルへ': '⌂ Title',
  '武器を撃つ': 'Fire',
  武器切替: 'Next weapon',
  'ロックオン': 'Lock on',
  'ターゲット切替': 'Next target',
  '移動（2回押しでダッシュ）': 'Move (tap twice to dash)',
  '上昇・跳躍': 'Rise / jump',
  下降: 'Descend',
  'ブースト': 'Boost',
  'リスポーン': 'Respawn',
  'カメラ回転（ホイールでズーム）': 'Turn the camera (wheel zooms)',
  'ポーズ': 'Pause',
  '元に戻す: {0} (Ctrl+Z)': 'Undo: {0} (Ctrl+Z)',
  'やり直し: {0} (Ctrl+Y)': 'Redo: {0} (Ctrl+Y)',

  // ---- the parts store
  'まだパーツがありません。': 'No parts yet.',
  '「パーツ編集」で作るか、選択中のパーツを下のボタンで登録できます。':
    'Make one in “Edit part”, or add the current selection with the button below.',
  '選択パーツを登録': 'Add the selection',
  '最初から入っているパーツ': 'Built in',
  'メイン編集に置く': 'Place in the main build',
  配置: 'Place',
  'パーツ編集で開く': 'Open in the part editor',
  'パーツ庫から削除': 'Remove from the store',
  '残す選択がありません': 'Nothing selected to keep',
  'このまとまりの名前': 'Name for this group',
  '「{0}」として残しました': 'Kept as “{0}”',
  '{0} を選び直す（右クリックで削除）': 'Select {0} again — right click to remove',
  'まだありません': 'Nothing yet',
  '名前を付けるパーツを選んでください': 'Select the parts to name',
  'パーツの名前': 'Part name',
  '{0} 個に名前を付けました': 'Named {0}',

  // ---- colours
  'コアシルバー': 'Core silver',
  '標準色 {0}': 'Standard {0}',
  '最近使った色 {0}': 'Recent {0}',
  '自由な色': 'Any colour',
  '{0}は弾の色を変えられません。': '{0} cannot have its shot colour changed.',
  数値: 'Numeric',
  '⟲ 最初からやり直す': '⟲ Start over',

  // ---- the inspector header
  コア: 'Core',
  'ブロック': 'Block',
  'ボーン': 'Bone',
  'プレート': 'Plate',
  '{0} / 第{1}階層 / {2}': '{0} / level {1} / {2}',
  '{0} パーツ選択中': '{0} selected',
  連結先: 'Parent',
  選択解除: 'Deselect',
  '{0} パーツを削除 (Del)': 'Delete {0} parts (Del)',

  // ---- size
  '寸法 — {0} ブロック': 'Size — {0} blocks',
  'えらんだブロックの寸法はばらばらです。下のスライダーは全部を同じ寸法にします。':
    'The selected blocks are different sizes. The sliders below make them all the same.',
  'えらんだものを、それぞれの寸法のまま大きくします': 'Scales each one, keeping its own proportions',
  '最後にえらんだものの寸法に揃えます': 'Matches the size of the one selected last',
  '寸法を揃える': 'Match sizes',
  '縦横比を保つ': 'Keep proportions',
  'ボーン — {0} 本': 'Bones — {0}',
  'プレート — {0} 枚': 'Plates — {0}',

  // ---- mounting
  位置: 'Position',
  'X → Y → Z の順。': 'In X → Y → Z order.',
  機体基準: 'Machine',
  'ついている面': 'Face',
  右: 'Right',
  左: 'Left',
  下: 'Bottom',
  前: 'Front',
  後: 'Back',
  'クリックでつなぎ替え': 'Click to re-attach',
  可動側: 'Moving half',
  固定側: 'Fixed half',
  'この関節から先なので、ボーンと一緒に振れます。': 'Past the joint, so it swings with the bone.',
  'ボーンの手前半分なので動きません。中点より先へ動かすと可動側になります。':
    'On the near half, so it does not move. Past the midpoint it joins the moving half.',
  'ボーンの根元へ': 'To the bone’s root',
  根元へ: 'To root',
  '関節の少し先へ': 'Just past the joint',
  可動側へ: 'To moving half',
  'ボーンの先端へ': 'To the bone’s tip',
  先端へ: 'To tip',
  '連結を解除 (⇧J)': 'Detach (⇧J)',
  '動きを反転': 'Reverse the motion',
  '選んだ他のボーンを、このボーンの長さと太さに揃えます':
    'Matches the other selected bones to this one’s length and thickness',
  '他のボーンをこれに揃える': 'Match others to this',
  つなげる: 'Extend',
  'このボーンの先端に、もう1本つなげます': 'Adds another bone at this one’s tip',
  '＋ 先端に{0}': '＋ {0} at the tip',

  // ---- equipment
  種類: 'Kind',
  大きさ: 'Size',
  径: 'Diameter',
  '装弾 / リロード': 'Rounds / reload',
  '{0} 発 / {1}s': '{0} rounds / {1}s',
  '4連撃の合計': 'All four cuts',
  止める: 'Stop',
  '編集中だけ': 'Workbench only',
  '正転 ↻': 'Forward ↻',
  '逆転 ↺': 'Reverse ↺',
  速さ: 'Speed',
  半径: 'Radius',
  '円線の向き': 'Ring facing',
  '回るパーツ': 'What turns',

  // ---- the ring diagnostic. Fragments; see the note at the top.
  '線の上にパーツがありません。よくある原因は4つ:':
    'Nothing is standing on the line. Four usual causes:',
  '① 円線の向きが違う（上のボタンで変える）': '① The ring faces the wrong way — change it above',
  '② 円の': '② It sits ',
  中: 'inside',
  'に置いてある（線の上に動かすか半径を合わせる）': ' the circle — move it onto the line, or match the radius',
  '③ 線から': '③ It is ',
  '軸の方向に離れている': 'off the line along the axis',
  '（半径は合っていても、線の高さから外れていると乗りません）':
    ' — the radius can be right and it still misses the line’s height',
  '④ 回したいパーツが、プレートより先の': '④ What you want to turn hangs from a ',
  '関節にぶら下がっている': 'joint beyond the plate',
  '（関節から先は、その関節が動かすので巻き取りません）':
    ' — past a joint, that joint moves it, so the ring does not',
  'パーツを先に置いてからプレートを貼ると、': 'Place the parts first and then the plate, and',
  '半径はそれに合わせて決まります': 'the radius is chosen to match them',
  '円線に触れているパーツが回ります。': 'Whatever touches the ring line turns.',
  '円の中に置いただけ・線から高さがずれているものは回りません。':
    'Sitting inside the circle, or off its height, is not touching it.',
  '線の上に立っていれば、足元が触れているので、': 'Standing on the line means the foot of it touches,',
  '高く伸びたパーツもまるごと一緒に回ります。': 'so a tall part comes round whole.',
  '円線は編集画面だけの表示です（左パネルで消せます）。':
    'The ring line is drawn in the workbench only — the left panel hides it.',
  '貼った面の向きが回転軸。': 'The face it is stuck to is the axis.',
  'ボーンに貼っても回りません。ブロックに貼ってください。':
    'It does nothing on a bone. Put it on a block.',
  'コアだけでは実行できません。他のパーツを選んでください。':
    'The core alone cannot do that — select another part as well.',
  'コアは回せません（機体ごと回ってしまうため）。':
    'Not on the core — that would turn the whole machine.',

  // ---- sculpt read-out
  中身: 'Solid',
  '{0}% 充填': '{0}% filled',
  全塗り: 'Paint all',
  '削除 {0}個 (Del)': 'Delete {0} (Del)',
  '削除 (Del)': 'Delete (Del)',
  '特性': 'Trait',
  'コアの特性': 'Core trait',
  'コアブロックは削除できません。前面 (+Z) が進行方向です。':
    'The core block cannot be deleted. Its front (+Z) is the way the machine faces.',

  // ---- bone motion
  前へ: 'Forward',
  '前後おなじ': 'Same both ways',
  '後ろへ': 'Back',
  '1軸だけ動く': 'One axis only',
  実測: 'Measured',
  追従: 'Follow',
  なじみ: 'Settle',
  ' 秒': ' s',
  'ゆれ戻り': 'Overshoot',
  '先へ伝わる量': 'Passed down the chain',
  連動: 'Linked',
  なし: 'None',
  比率: 'Ratio',
  '構える武器': 'Weapon held',
  'どれでも': 'Any',
  'ひねり': 'Twist',
  'しまう角度': 'Stowed angle',
  '構える角度': 'Ready angle',
  '行き過ぎ': 'Overshoot',
  '動作テスト': 'Try it',
  '走らせる': 'Run',
  撃つ: 'Fire',
  '選択中だけ': 'Selected only',
  '武器なし': 'No weapon',
  '反対側の同じボーンに、この設定をそのまま写します':
    'Copies these settings onto the matching bone on the other side',
  '反対側にも同じ設定': 'Same on the other side',
  '先まで弱く': 'Weaker outward',
  '先まで強く': 'Stronger outward',
  効き: 'Gain',
  'ずらし': 'Lag',

  // ---- ready-made joints
  肩: 'Shoulder',
  'アームの根元。脚と逆に、大きく振る': 'The arm’s root. A full swing, against the legs',
  股関節: 'Hip',
  'レッグの根元。しっかり踏み出す': 'The leg’s root. Takes a full stride',
  しなり: 'Whip',
  'ひと呼吸遅れて追従。先端側に付けるとムチのように動く':
    'Follows a beat late — near the tip it whips',
  固定: 'Fixed',
  'まったく動かさない': 'Does not move at all',
  '曲がる側': 'Bends',
  '反る側': 'Bends back',
  '両側おなじ': 'Same both ways',
  '一つずつ決めた動き。押すと上書きします':
    'Set one joint at a time. Picking one of these writes over it',
  '上半身を支える腰。ひねりも前のめりも機体が自分で決める':
    'What a chest stands on. The machine does the turning and the leaning itself',
  '背骨': 'Spine',
  '先に脚の付いた胴の継ぎ目。動物型の機体が走ると、ここでしなる':
    'A join in the body with legs beyond it. An Animal bends here as it runs',
  '腰ひねり': 'Waist twist',
  翼: 'Wing',
  'ゆっくり羽ばたき、ブーストで開く': 'Beats slowly, and opens on the boost',
  'ひざ': 'Knee',
  '片方にだけ深く曲がる': 'Bends deep one way only',
  'ひじ': 'Elbow',
  'ひざより浅く、同じく片方だけ': 'Shallower than a knee, and one way as well',
  球: 'Ball',
  '前後にも横にも自由': 'Free fore-and-aft and sideways',
  'バネ': 'Spring',
  '端まで行くと跳ね返る': 'Bounces back at the end of its travel',
  'カスタム動作': 'Custom motion',
  軸: 'Axis',
  '動き方': 'Motion',
  '可動域で止める': 'Stop at the range',
  振幅: 'Swing',
  回転速度: 'Turn rate',
  ' 回転/秒': ' turns/s',
  中心角: 'Centre angle',
  '中心角も動かす': 'Move the centre too',
  '位相ずらし': 'Phase offset',
  '重ねる動き': 'Second motion',
  '駆動ソース': 'Driven by',
  腰: 'Waist',
  '車輪': 'Wheel',
  '進んだぶんだけ回る。軸を機体の横へ向けて置く':
    'Turns by as much as it has rolled. Lay the axle across the machine',
  '傘': 'Canopy',
  '宙に浮いている間だけ開く': 'Open for as long as it is off the floor',
  '歩調に合わせてひねる': 'Twists with the stride',
  首: 'Neck',
  'ロックオン中だけゆっくり動く': 'Moves slowly, and only while locked on',
  尾: 'Tail',
  '走るほど大きく揺れる': 'Sways more the faster it runs',
  'プロペラ': 'Propeller',
  '回りっぱなし': 'Never stops',
  '排熱フィン': 'Heat fins',
  'ENが減るほど開く': 'Opens as energy drains',
  反動: 'Recoil',
  '撃った瞬間だけ跳ねる': 'Kicks at the instant it fires',

  // ---- stats
  質量: 'Mass',
  機動: 'Agility',
  耐久: 'Armour',
  全高: 'Height',
  'パーツ': 'Parts',
  '描画': 'Draws',
  機動性: 'Agility',
  体積: 'Volume',
  密度: 'Density',
  推力: 'Thrust',
  慣性: 'Inertia',
  '脚 / 腕': 'Legs / arms',
  '顔 / カスタム': 'Face / custom',
  '装備 / 武装': 'Plates / weapons',
  'ダッシュ': 'Dash',
  'グラビティ': 'Gravity',
  '浮遊不可 / 耐久 +{0}%': 'Cannot hover / armour +{0}%',
  '加工グリッド {0}M / {1}M セル': 'Sculpt grid {0}M / {1}M cells',
  '太さ {0}cm': '{0}cm thick',
  ' ・ 1マス {0}cm': ' ・ {0}cm per cell',
  'ブラシがブロックより大きくなっています': 'The brush is larger than the block',
  '残り {0}%': '{0}% left',


  // ---- what each button actually does, for the ones whose label is
  //      four characters and was the whole of the explanation
  '案内を閉じて編集をはじめる':
    'Close this and start building',
  '使い方の画面を開く':
    'Open the help screen',
  '保存せずに閉じたときの続きから再開する':
    'Pick up where you were when it was last closed',
  'この案内をいまは閉じる。作業を始めると自動で消える':
    'Put this away for now; it goes on its own once you start working',
  '前回の作業を捨てて、まっさらから始める':
    'Throw the unsaved work away and start clean',
  '機体を組む画面':
    'The screen where a machine is built',
  '腕や脚などの部品を単体で作る画面。作ったものはパーツ庫に入る':
    'Build one limb at a time; what you make goes to the parts shelf',
  '組んだ機体をそのまま動かして確かめる':
    'Fly what you have built, as it is',
  '編集中の機体を上書き保存（Ctrl+S）':
    'Save over the working copy (Ctrl+S)',
  '名前を付けて別枠に保存する。8枠まで':
    'Save under a name, in one of eight slots',
  '最後に上書き保存した機体を開く':
    'Open the last thing you saved over',
  '保存せずに閉じたときの続きから開く':
    'Open where you were when it was last closed',
  '機体を .json ファイルとして保存する':
    'Write the machine out as a .json file',
  '.json ファイルから機体を開く':
    'Open a machine from a .json file',
  '機体をQRコードにして渡す、または受け取る':
    'Hand a machine over as a QR code, or take one',
  '選んだパーツをパーツ庫に入れて、他の機体でも使えるようにする':
    'Put the selection on the parts shelf, to graft onto other machines',
  '空のパーツから作りはじめる':
    'Start from an empty part',
  'パーツ編集をやめて機体の編集に戻る':
    'Leave the part and go back to the machine',
  'ギズモで位置を動かす':
    'Drag the handles to move it',
  'ギズモで向きを変える':
    'Drag the handles to turn it',
  '機体を出発地点に戻す':
    'Put the machine back where it started',
  '一時停止を解除して戦闘に戻る':
    'Unpause and go back to the fight',
  '言語・音量・画質・操作':
    'Language, volume, quality, controls',
  'キーの割り当てを変える':
    'Change what the keys do',
  '操作と仕組みの説明':
    'How it is played, and how it works',
  '戦闘をやめて機体の編集に戻る':
    'Leave the fight and go back to building',
  'タイトル画面に戻る':
    'Back to the title screen',
  '迷ったら、ここから': 'Not sure? Start with one of these',

  // ---- the lists: weapons, plates and ready-made parts
  '武器一覧': 'Weapons',
  '装備一覧': 'Plates',
  '最近使ったもの': 'Used lately',
  '威力': 'Damage',
  '弾数': 'Rounds',
  'リロード': 'Reload',
  '重さ': 'Weight',
  'この機体の武器': 'On this machine',
  '名前や効果で探す': 'Search by name or effect',
  '「{0}」に合うものはありません': 'Nothing here matches "{0}"',

  // ---- src/ui/Shelf.js, src/ui/Sortie.js: which of the hundred
  '名前や特徴で探す': 'Search by name or what it is',
  '系統': 'KIND',
  '正統派': 'Classic',
  '変わり種': 'Offbeat',
  '奇抜': 'Wild',
  'この組み合わせの機体はありません': 'There is no machine like that',
  '装備中 ×{0}': 'On it ×{0}',
  '装備中': 'On it',
  '武器を選ぶ': 'Choose a weapon',
  '装備プレートを選ぶ': 'Choose a plate',
  'カスタムパーツ': 'Custom parts',
  'カスタムパーツを選ぶ': 'Choose a custom part',
  'カスタムパーツの一覧': 'Custom parts',
  '一覧から選んで取り替える': 'Choose another from the list',
  '取り替える': 'Change',

  // ---- putting a ready-made part on
  '機体に合わせる': 'To fit the machine',
  '機体の色に合わせる': 'In the machine\'s colours',
  'このパーツをパーツ編集で開き、自分用に作り変える': 'Open it on the part bench and make it your own',
  '作り変える': 'Rework it',
  '自分で作ったパーツは、右の「パーツ庫」から置けます。': 'Parts you made yourself are in the Parts store, on the right.',
  'ブロック{0}・ボーン{1}・プレート{2}': '{0} blocks, {1} bones, {2} plates',
  '置くパーツを一覧から選んでください。': 'Choose a part from the list.',
  'これ以上は付けられない装備プレートが {0} 枚あり、付いていません':
    '{0} equipment plate(s) left off: there is no room for more',
};
