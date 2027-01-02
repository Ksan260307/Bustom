// ============================================================
//  The help screen, in English.
//
//  This is the only prose in the game, and it is written the way the
//  Japanese is written: it explains what a thing IS and why you would want
//  it, not which button does it. The button is on the button.
//
//  Two things to watch when editing:
//
//  - MANY OF THESE ARE SENTENCE FRAGMENTS. The help emphasises words in
//    the middle of a sentence by splitting it, so 「② 円の」/「中」/「に置いて
//    ある…」 are three strings that must join back up. English word order
//    moves the emphasis, so each fragment is translated to sit in the same
//    slot rather than to read well alone. Read the neighbours before
//    changing one.
//
//  - NUMBERS COME FROM THE TABLES. `{0}` here is filled with the real
//    BONE_GAIN_MAX, the real stage count, the real bonus — the help has
//    never restated a number by hand and must not start.
// ============================================================

export const HELP = {

  // ---- chrome
  '閉じる': 'Close',
  'F1 または ？ で開閉 / Esc で閉じる': 'F1 or ？ opens and closes ・ Esc closes',
  はじめに: 'Start here',
  装備: 'Equipment',
  操作: 'Controls',
  'ソロプレイ': 'Solo',
  'クレジット': 'Credits',

  // ---- credits
  '同梱している素材': 'What is bundled',
  'ゲーム内の写真・音・書体は、外部の公開素材を加工して使っています。':
    'The photographs, sounds and typefaces in the game are made from freely published material.',
  '天の川': 'Milky Way',
  地球: 'Earth',
  'パブリックドメイン': 'Public domain',
  月面: 'Moon',
  空: 'Sky',
  '地面・壁': 'Ground and walls',
  'エフェクト': 'Effects',
  効果音: 'Sound',
  書体: 'Typefaces',
  '加工の内容と全リンクは、配布物に同梱の LICENSES.md にあります。':
    'What was changed, and every link, is in LICENSES.md beside the game.',

  // ---- the four screens
  'ブロックでロボを組んで、戦わせる': 'Build a robot out of blocks, then fight with it',
  'テストフィールド': 'Test field',

  // ---- first steps
  '最初の一歩': 'The first few minutes',

  '覚えておくと楽なこと': 'Worth knowing early',
  保存: 'Save',

  // ---- reaching what you cannot see

  // ---- mouse and keys
  'マウス': 'Mouse',
  'ホイール': 'Wheel',
  'ズーム': 'Zoom',
  'パーツを置く / 選ぶ': 'Place / select',
  'ツール': 'Tools',
  'キーボード': 'Keyboard',
  矢印: 'Arrows',
  '連結を解除': 'Detach',
  'コピー / 切り取り / 貼り付け': 'Copy / cut / paste',
  '加工ブラシの大きさ': 'Sculpt brush size',

  // ---- placing
  'パーツを置く': 'Placing parts',
  '面をクリック': 'Click a face',
  '何もない所をクリック': 'Click empty space',

  // ---- attaching

  // ---- size and sculpting
  '寸法と加工': 'Size and sculpting',

  'ブロックの形は {0} 種類': 'There are {0} block shapes',
  '知っておくと便利': 'Worth knowing',
  '寸法で伸びる': 'They stretch',
  '彫れる': 'They carve',
  '軽くなる': 'They weigh less',

  // ---- bones
  肘: 'Elbow',
  膝: 'Knee',
  '動物型 / 虫型': 'Animal / Insect',

  '青い弧': 'Blue arc',
  '緑の線': 'Green line',
  'カスタムボーンの波形': 'What a custom bone can do',

  '何で動かすか': 'What drives it',
  '歩調 / 速さ': 'Stride / speed',
  'ブースト / 噴射': 'Boost / thrust',
  '着地 / 反動 / 被弾': 'Landing / recoil / being hit',
  '耐久 / EN': 'Armour / energy',

  '関節の当たり': 'Where a joint stops',
  '前へ / 後ろへ': 'Forward / back',
  '止まる / 跳ね返る / 回り込む': 'Stop / bounce / wrap',
  'なじみ / ゆれ戻り': 'Settle / overshoot',

  'ウェポンボーン': 'Weapon bones',

  // ---- equipment
  '装弾{0} / リロード{1}秒': '{0} rounds / {1}s reload',
  '4連撃の合計{0}': '{0} for all four cuts',
  '武器（丸いプレート）': 'Weapons — the round plates',
  'システム（四角いプレート）': 'Systems — the square plates',
  '貼る場所が効きます': 'Where you stick it matters',
  'ローリング': 'Roll',
  'サークル': 'Ring',
  'ブレード': 'Blade',


  // ---- controls
  '覚えておくこと': 'Worth remembering',
  '移動・上昇・下降を2回続けて押すか、{0}': 'Tap move, rise or descend twice, or {0}',
  '{0}＋ホイール': '{0} + wheel',
  'ダッシュ不可': 'No dash',
  'とても重い機体。ガレージに出る': 'The heaviest machines. The garage shows it',
  '武器': 'Weapons',
  '戦う場所': 'Where you fight',

  // ---- solo
  '{0}機（{1}）{2}': '{0} lives ({1}){2}',
  難易度: 'Difficulty',
  '残機{0} ・ W1で ×{1}': '{0} lives ・ ×{1} at W1',
  ' → W{0}で ×{1}': ' → ×{1} at W{0}',
  ' ・ スコア{0}倍': ' ・ score ×{0}',

  '緑の結晶': 'Green crystals',

  'ステージを順に上がる': 'Up the ladder',
  '{0}（{1}ウェーブ）': '{0} ({1} waves)',

  'ウェーブの中身': 'What comes at you',

  '残機とスコア': 'Lives and score',
  残機: 'Lives',
  '連続撃破': 'Kills in a row',

  // ---- waves with a character, and what a run lets you keep
  '小さい機体が大量に来る': 'Small machines, and a great many of them',
  '飛ぶ機体だけが来る': 'Nothing but machines that fly',
  '突っ込んでくる機体だけが来る': 'Nothing but machines that charge you',
  '遠くから撃つ機体だけが来る': 'Nothing but machines that shoot from far away',
  '強化個体が1機だけで来る': 'One elite, on its own',
  '強化を選ぶ': 'Choosing upgrades',
  '{0}回まで': 'up to {0} times',
  '与えるダメージが上がる': 'Everything you hit with hits harder',
  '撃ち切ったあとの装填が速くなる': 'Empty magazines come back sooner',
  '連射が速くなる': 'The trigger cycles faster',
  '弾倉が増える。ビームは長く照射できる': 'Bigger magazines. Beams can be held for longer',
  '装甲が増える': 'More hull',
  'EN が長持ちする': 'EN lasts longer',
  '1機倒すごとに装甲が戻る': 'Every machine put down gives back some hull',
  '倒した敵が爆発し、近くの敵を巻き込む': 'What you destroy explodes, and takes its neighbours with it',
  '全ステージ突破': 'Clearing every stage',
  'ALL CLEAR。{0} 点': 'ALL CLEAR. {0} points',
  'スコア': 'Score',
  '強化個体': 'Elites',

  '持ち込む機体': 'What you take in',


  // ---- what a difficulty setting actually changes, now that it is more
  //      than six numbers with the same wave under them
  ' ・ 同時{0}機': ' · {0} at once',
  ' ・ {0}ウェーブごとに強化個体': ' · an elite every {0} waves',

  '何枚でも': 'any number',

  // ---- ready-made parts
  'カスタムパーツ {0}種': '{0} custom parts',

  // ---- what an opponent has on
  '敵の装備': 'What they carry',

  // ---- the help, in short
  '線に触れているパーツがありません。': 'Nothing is touching the line.',
  '線の向きか半径を変えるか、パーツを線の上へ動かしてください。':
    'Turn the line, change its radius, or move something onto it.',
  'ウェーブで来る敵を倒し続ける': 'Keep putting them down, wave after wave',
  '機体を組んで、装備を貼る': 'Build a machine and stick things on it',
  'ルール無しの練習場': 'Practice, with no rules',
  '「プリセット」から機体を選ぶ': 'Pick a machine from Presets',
  'ブロックとボーンを足す': 'Add blocks and bones',
  '武器とブーストを貼る': 'Stick on weapons and a boost',
  '「TEST FIELD」で動かす': 'Try it in the TEST FIELD',
  'ツールや選択を解除': 'Put down the tool, or let go of the selection',
  'QRコードで機体を渡す・受け取る': 'Give or take a machine as a QR code',
  '窓の縁': 'Edge of a window',
  'ドラッグで大きさを変える。ダブルクリックで戻る': 'Drag to resize, double-click to put it back',
  '視点を回す': 'Turn the view',
  '奥のパーツを選ぶ': 'Pick the part behind',
  '少し動かす': 'Nudge',
  '上下に動かす': 'Nudge up and down',
  'さらに細かく': 'Finer still',
  '選んだパーツに寄る': 'Go to the selected part',
  '機体全体を映す': 'Show the whole machine',
  'その面に付ける': 'Sticks to that face',
  '浮かせて置く': 'Leaves it in the air',
  '浮かせる高さ': 'How high in the air',
  '90° 回す': 'Turn it 90°',
  '続けて置く': 'Lay a row of them',
  '空けると、装甲を重ねられる': 'Leave a gap to layer armour',
  '形・寸法・色を写し取る': 'Copy its shape, size and colour',
  '「パーツ配置」から選んで置きます。置いたあとは普通のブロックと同じです。':
    'Pick them from the part placer. Once placed they are ordinary blocks.',
  'まとめて動かす・そろえる': 'Moving and lining up together',
  '最後に選んだパーツと、一緒に動くようになる': 'Moves with whatever you picked last',
  '最後に選んだパーツが基準。同じパーツに付いているもの同士だけ':
    'To the part you picked last. Only things attached to the same part',
  '{0}〜{1}': '{0} to {1}',
  'ブロックの外側をクリックすると、その向きへ伸びる': 'Click outside a block and it grows that way',
  '彫った跡は消える': 'Carving is lost',
  'X → Y → Z の順': 'In the order X → Y → Z',
  '「形」で選びます。置いたあとでも変えられます。': 'Pick one under Shape, before or after placing it.',
  '球は楕円に、円柱は板になる': 'A ball becomes an egg, a cylinder a plate',
  'どの形でも、削る・盛る・塗るができる': 'Carve, add to and paint any of them',
  '球の重さは、同じ箱の約半分': 'A ball weighs about half of the box it fits',
  'ボーンの種類': 'Kinds of bone',
  '歩き方': 'Walking',
  '脚の本数': 'Number of legs',
  '本数で歩き方が変わる': 'Decides how it walks',
  'コアの「特性」で選ぶ（脚3本以上）': 'Set on the core, with three legs or more',
  'コアで機体全体、腕や脚でその1本を変える': 'On the core for all of it, on a limb for that limb',
  '関節の作り方': 'Making joints',
  '腕の付け根のアームボーン': 'An arm bone where the arm begins',
  'その先のアームボーン': 'The next arm bone along',
  '脚の付け根のレッグボーン': 'A leg bone where the leg begins',
  'その先のレッグボーン': 'The next leg bone along',
  '上半身を載せたカスタムボーン': 'A custom bone with the top half on it',
  '前脚と後ろ脚の間のカスタムボーン': 'A custom bone between front legs and back',
  '細かく変える': 'Fine tuning',
  '動きの大きさ。0で固定、1で標準、{0}で大振り': 'How big the movement is. 0 is fixed, 1 is usual, {0} is wild',
  '動くタイミング。先端ほど遅らせるとしなる': 'When it moves. Later toward the tip makes it whip',
  '可動範囲': 'How far it can go',
  '動く側': 'The side that moves',
  '回り続ける': 'Keeps turning',
  '範囲の中で往復する': 'Back and forth, within its limits',
  '動きをずらして、波打たせる': 'Out of step with its neighbours, for a wave',
  '小さく速い揺れを足す': 'Adds a small quick shake',
  '基準の角度も動かす': 'Moves the middle of it as well',
  '足の運び、速度': 'The step, and the speed',
  '出力の強さ': 'How hard they are working',
  'その瞬間だけ': 'At that instant',
  '減るほど大きく': 'More as it runs down',
  '持ち替えた瞬間だけ': 'At the moment of a swap',
  '床から離れている間だけ': 'While off the floor',
  '進んだ分だけ回る': 'Turns as far as it has rolled',
  '曲がる角度を別々に決める': 'A limit for each way',
  '横にぶれない': 'No play to the side',
  '端まで来たときの動き': 'What it does at its limit',
  '速さと、行き過ぎて戻る量': 'How quick, and how far it overshoots',
  '別のボーンに合わせて動く': 'Follows another bone',
  '撃たれた関節は、動きが鈍る': 'A joint that is shot goes stiff',
  'カスタムボーンかウェポンボーンを選ぶと、ガレージで動かして試せます。':
    'Pick a custom or weapon bone and you can run it in the garage.',
  '何種類か積んで、切り替えて使います。': 'Carry several and switch between them.',
  '同じプレートは1枚まで。「何枚でも」とあるものは別です。': 'One of each, except where it says any number.',
  '炎が出る場所。進むのはスティックの向き': 'Where the flame comes out. You go the way the stick is held',
  '貼った面の向きを軸に回る': 'Turns round the way the face points',
  '円線に触れているパーツが回る。円線はガレージだけの表示':
    'Turns whatever touches its line. The line only shows in the garage',
  '貼ったブロックが刃になる。敵を倒すと弾が全部戻る': 'The block it is on becomes the blade. Bringing somebody down gives every cut back',
  'グラビティとフロートは、同時に付けられません。': 'Gravity and Float cannot go on together.',
  '向きを変える。2本指でカメラ': 'Turn. Two fingers for the camera',
  '押したまま、なぞって狙える。長押しして上下にスワイプで武器切替': 'Hold and slide to aim. Hold still, then swipe up or down to change weapon',
  'スティックの向きへ。上昇・下降の方へスワイプで上下に。押し続けるとブースト': 'The way the stick is held. Swipe at Up or Down to go that way. Keep holding to boost',
  '押すたびに次の敵。長押しで外す': 'The next enemy each time. Hold to let go',
  '次の武器に替える': 'The next weapon',
  '速さの段階。計器の左の文字で切り替える': 'How fast. Tap the letter by the gauges',
  '割り当ては ⌨ から変えられます。': 'Change these under ⌨.',
  '{0}プレートが要る': 'Needs a {0} plate',
  'テストフィールドでは、場所を選べます。敵に撃たせないこともできます。':
    'In the test field you can pick the place, and tell the enemy to hold fire.',
  '敵の強さは ×n.n で出ます。ウェーブとともに上がります。':
    'How strong they are shows as ×n.n, and climbs with the waves.',
  'EASY と NORMAL で、倒した敵から出ます。近づくと耐久が戻ります。':
    'Out of what you put down, on EASY and NORMAL. Go near and they mend your hull.',
  '残機とスコアは持ち越しです。': 'Lives and score carry over.',
  '進むほど、数が増えて大きくなります。': 'More of them, and bigger, as you go.',
  '途中から、名前の付いたウェーブが混ざります。': 'Further in, some waves have a name.',
  '違う装備の敵': 'Enemies with another set',
  '{0}ウェーブ目から混ざる。光や煙が目印': 'From wave {0}. Look for a light, or smoke',
  '武器の名前': 'Name of its weapon',
  'ロックオンすると、円の右に出る': 'Shown right of the ring once you lock on',
  'ウェーブの合間': 'Between waves',
  '修理・弾・残機から1つ': 'One of repairs, rounds or a life',
  'ステージ突破': 'Clearing a stage',
  '強化を1つ。ランの終わりまで残る': 'One upgrade, for the rest of the run',
  '{0}機。0で終了': '{0}. The run ends at none',
  '撃破とウェーブ突破で入る。後半ほど高い': 'For kills and cleared waves. More, later on',
  '{0}秒以内に続けると、点が最大{1}倍': 'Another within {0} s, and up to ×{1} the points',
  '{0}ウェーブごとに1機。点は{1}倍': 'One every {0} waves. ×{1} the points',
  'ガレージで組んだ機体で出ます。武器が無いと、素の機関砲だけになります。':
    'You go out in the machine you built. With no weapon on it, all you have is a bare autocannon.',
  '浮遊': 'Floats',
  '車両': 'Vehicle',
};
