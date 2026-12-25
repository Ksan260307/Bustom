// ============================================================
//  The nouns: everything that lives in a data table.
//
//  These are the strings the game names its own parts with — bones,
//  weapons, shapes, colours, arenas — and they reach the screen through a
//  variable rather than a literal, because the tables are evaluated once at
//  import and t() there would freeze them in the boot language. The read
//  sites are wrapped instead; this is what they find.
//
//  EQUIP_META already carried an `en` field long before any of this, used
//  for the HUD ticker. Those spellings are kept here so a weapon is not
//  called two different things in two places.
//
//  Weapon blurbs keep their NUMBERS: "30 rounds, 3s reload" is the whole
//  point of the sentence, and a translation that rounds it off is worse
//  than none.
// ============================================================

export const TABLES = {

  // ---- faces
  '+X (右)': '+X (right)',
  '-X (左)': '-X (left)',
  '+Y (上)': '+Y (up)',
  '-Y (下)': '-Y (down)',
  '+Z (前)': '+Z (front)',
  '-Z (後)': '-Z (back)',

  // ---- bones
  'レッグボーン': 'Leg bone',
  '脚。地面を蹴って進みます。本数が増えるほど接地が安定します':
    'A leg. Pushes off the ground; more of them stand steadier',
  'アームボーン': 'Arm bone',
  '腕。移動中は歩調と逆に振り、ロックオン中は狙った方を向きます':
    'An arm. Swings against the stride, and points where you are locked on',
  'フェイスボーン': 'Face bone',
  '顔。進行方向に傾き、ロックオン中はターゲットを見ます':
    'A face. Leans the way it is going, and watches the target when locked on',
  'カスタムボーン': 'Custom bone',
  '自作の動き。軸・波形・速さ・何で駆動するかを自分で決めます':
    'Your own motion — axis, waveform, rate, and what drives it',
  '決めた武器を選んでいる間だけ構えます。切り替えた瞬間だけ動きます':
    'Comes to the ready only while its weapon is out, and moves only at the switch',

  // ---- waveforms
  '波（なめらか）': 'Wave (smooth)',
  '往復（一定速）': 'Sweep (steady)',
  'パタパタ': 'Flap',
  '打つ（鋭く出る）': 'Strike (sharp)',
  'ゆらぎ（不規則）': 'Drift (irregular)',
  '回転（ぐるぐる）': 'Spin (continuous)',

  // ---- what drives a bone
  常時: 'Always',
  歩調: 'Stride',
  速度: 'Speed',
  衝撃: 'Impact',
  着地: 'Landing',
  発砲: 'Firing',
  被弾: 'Being hit',
  損傷: 'Damage',
  'EN残量': 'Energy left',

  // ---- what a joint does at the end of its travel
  止まる: 'Stop',
  '跳ね返る': 'Bounce',
  '回り込む': 'Wrap',

  細: 'Thin',
  太: 'Thick',
  細かさ: 'Detail',

  // ---- weapons. The `en` field on EQUIP_META already spells these.
  'ビーム': 'Beam',
  '長く細い一線を撃つビームライフル。連射は効かない':
    'A beam rifle: one long thin line at a time. Not for rapid fire',
  'ガトリング': 'Gatling',
  '押しっぱなしで連射。近いほど効く。30発でリロード3秒':
    'Hold the trigger. Heavier the closer you are. Thirty rounds, then three seconds',
  'ショット': 'Burst',
  '3発をまとめて撃つ。中距離向き。遠いと威力が落ちる':
    'Three slugs at once. Middle distance — it thins out further off',
  '敵へ踏み込んで斬る。押し続けると4連撃、最後は吹き飛ばす。使い切ると5秒で戻る。ENも消費する':
    'Goes in and cuts. Hold for four in a row; the last one throws. Then five seconds to come back. Drains energy too',
  'ミサイル': 'Missile',
  '小型ミサイルを5発ばらまく。白い航跡を引いて追尾する':
    'Five small missiles, spread wide. They trail white and follow',
  'スナイパー': 'Sniper',
  '距離で威力が変わる。至近で1/3、遠いほど重い。弾速は最速':
    'Damage rises with distance: a third of it point-blank, brutal across the arena. The fastest round there is',
  'レーザー': 'Laser',
  '押している間、太いレーザーを撃ち続ける。撃ち続けると過熱する':
    'A thick beam for as long as you hold it. Holding it overheats',
  'スプレッド': 'Spread',
  '9発を大きく拡散。至近距離なら全弾当たるが、遠くには届かない':
    'Nine pellets, wide. Everything lands up close and nothing reaches far',
  'マグナム': 'Magnum',
  '至近距離用の一撃。射程は短いが非常に重い':
    'One shot for point-blank. Short range and very heavy',
  'グレネード': 'Grenade',
  '山なりに飛ぶ爆弾。着弾点で小爆発を起こす':
    'A bomb on an arc. It bursts where it lands',
  'シールド': 'Shield',
  '機体を覆うバリアを張る。体当たりでダメージ、時間で消える':
    'A barrier over the machine. It hurts on contact and fades with time',

  // ---- systems
  'ブーストが使えるようになる。ダッシュの効果も小アップ':
    'Lets you boost, and gives the dash a little more',
  'エナジータンク': 'Energy tank',
  'ブーストゲージが増える。長く飛べるが、満タンに戻るのも遅くなる。重い':
    'A bigger boost gauge: longer in the air, slower to refill. Heavy',
  '貼りついたブロックを回し続ける。向きと速さを選べる':
    'Turns the block it is on, at a facing and rate you choose',
  '空中浮遊不可、その代わり耐久アップ（1枚のみ）':
    'No hovering, and more armour in exchange (one only)',
  'フロート': 'Float',
  '常に地面から少し浮く。脚は接地しない（1枚のみ）':
    'Always a little off the ground. The legs never touch (one only)',
  '貼った場所を中心に円線を引き、その線の上のパーツを線に沿って回す':
    'Draws a ring around itself and carries whatever stands on the line around it',

  // ---- ring facing
  '面に沿う': 'Along the face',
  '貼った面と同じ向き（既定）': 'Same facing as the plate (default)',
  '縦（前後）': 'Upright (fore-aft)',
  '面から90°起こす': 'Stood 90° up from the face',
  '縦（左右）': 'Upright (side to side)',
  '面から90°倒す': 'Laid 90° over from the face',

  // ---- shapes
  基本: 'Basic',
  '立方体': 'Box',
  球: 'Sphere',
  '円柱': 'Cylinder',
  'カプセル': 'Capsule',
  '六角柱': 'Hexagon',
  '先細り': 'Tapered',
  'ドーム': 'Dome',
  '円錐': 'Cone',
  '円錐台': 'Frustum',
  '四角錐': 'Pyramid',
  '八面体': 'Octahedron',
  角: 'Angular',
  '四面体': 'Tetrahedron',
  面取り: 'Chamfered',
  斜面: 'Wedge',
  '三角柱': 'Prism',
  階段: 'Steps',
  抜き: 'Hollow',
  筒: 'Tube',
  輪: 'Ring',
  'アーチ': 'Arch',
  十字: 'Cross',
  皿: 'Dish',

  // ---- arenas
  演習場: 'Proving ground',
  '広くて見通しがよく、遮蔽もひと通りある。基準になる場所。':
    'Wide and open, with cover of every sort. The one to measure the rest against.',
  市街地: 'City',
  '高い建物が密に立つ。撃ち合いは短く、角の取り合いになる。':
    'Tall buildings, packed close. Exchanges are short and fought over corners.',
  '廃工場': 'Scrapworks',
  '低い遮蔽が一面に散る。しゃがんで撃ち、すぐ移る場所。':
    'Low cover scattered everywhere. Duck, shoot, move on.',
  '峡谷': 'Canyon',
  '遮蔽は少なく、距離が出る。長射程が効き、逃げ場は限られる。':
    'Little cover and long sightlines. Range tells, and there is nowhere to go.',
  塩湖: 'Salt flats',
  '遮蔽がほぼない。撃たれたら避けるしかない、機動力の試験場。':
    'Almost no cover. If it is coming, you dodge it — a test of movement.',
  宇宙: 'Orbit',
  '足場のない広い空間。落ちない代わりに、止まるのも自分の噴射しだい。':
    'Open space with no floor. Nothing falls, and nothing stops without thrust.',
  月: 'Moon',
  '重力がほとんどない。一跳びで建物を越え、落ちてくるまでが長い。':
    'Barely any gravity. One jump clears a building, and coming down takes a while.',

  // ---- colours
  'コア銀': 'Core silver',
  'ガンメタル': 'Gunmetal',
  鋼: 'Steel',
  白: 'White',
  赤: 'Red',
  橙: 'Orange',
  黄: 'Yellow',
  若草: 'Spring green',
  緑: 'Green',
  青緑: 'Teal',
  青: 'Blue',
  紫: 'Purple',
  桃: 'Pink',
  茶: 'Brown',
  黒: 'Black',

  // ---- difficulty blurbs
  '基準。20ウェーブでちょうど手に負えなくなる。':
    'The baseline. Around wave 20 it gets away from you.',

  // ---- input
  'マウス{0}': 'Mouse {0}',
  'テンキー{0}': 'Numpad {0}',
  戦闘: 'Combat',
  'カメラ': 'Camera',
  'システム': 'System',
  前進: 'Forward',
  後退: 'Back',
  左移動: 'Strafe left',
  右移動: 'Strafe right',
  '上昇 / ジャンプ': 'Rise / jump',
  '武器を次に切替': 'Next weapon',
  '武器を前に切替': 'Previous weapon',
  'ロックを左の敵へ': 'Lock left',
  'ロックを右の敵へ': 'Lock right',
  'カメラを回す (押しながら)': 'Turn the camera (hold)',
  'レイヤー A': 'Layer A',
  'レイヤー B': 'Layer B',
  'レイヤー C': 'Layer C',
  '左Shift': 'Left Shift',
  '右Shift': 'Right Shift',
  '左Ctrl': 'Left Ctrl',
  '右Ctrl': 'Right Ctrl',
  '左Alt': 'Left Alt',
  '右Alt': 'Right Alt',
  '編集画面のツール': 'Workbench tools',
  '削る': 'Carve',
  '盛る': 'Add',
  '左クリック': 'Left click',
  'ホイール押し': 'Middle click',


  // ---- what each machine is FOR. One line, about the job rather than the
  //      parts: the picture already covers the parts.
  '最小。銃1つと推進だけ。当てられなければ勝てる':
    'The smallest. One gun and some thrust. Win by not being hit',
  '二脚の斥候。軽く、素直に歩く': 'A two-legged scout. Light, and it walks honestly',
  '球体の周りをビットが回る。脚は無い': 'Bits orbiting a marble. No legs at all',
  'ブレードだけ。近づけなければ何もできない':
    'A blade and nothing else. Useless until it reaches you',
  'コアが小さい。同じ重さで最も脆く、最も身軽':
    'A small core: the frailest thing for its weight, and the quickest',
  '一本脚で跳ねる。着地の勢いがそのまま次の跳躍になる':
    'Hops on one leg. What it lands with is what it takes off with',
  '翼のある高速機。地上に降りない': 'Fast, winged, and never on the ground',
  '四脚で低く構える。転びにくい': 'Four legs, held low. Hard to knock over',
  '動かない砲台。射線を通せる場所を選ぶ機体':
    'A gun that does not move. Pick it for places with lines of fire',
  '標準的な二脚。歩いて撃ち合う': 'The ordinary two-legger. Walks in and shoots it out',
  '足を着けない細身の高機動機。斬って撃てる。迷ったらこれ':
    'Slim, fast, and never touches the ground. Cuts and shoots. Start here',
  '四脚の中型。安定と速さの中間': 'Four legs, middle weight. Steady and quick at once',
  '浮遊ビットが自分で撃つ。本体は逃げに徹する':
    'Floating bits do the shooting. The body does the running',
  '突撃用の二脚。前に出るためだけの形': 'Built to charge, and shaped for nothing else',
  '厚い甲羅の四脚。削られながら前に出る':
    'A thick shell on four legs. It advances while being worn down',
  '重二脚。踏み出しは遅いが、当たれば終わる':
    'Heavy and two-legged. Slow to start, final on contact',
  '六脚。足場を選ばず、どこでも立てる': 'Six legs. It will stand up anywhere',
  '大型の浮遊機。積載を火力に置き換えた形':
    'A large hoverer that spent its whole payload on guns',
  '飛行大型機。真上から撃つ': 'Large and airborne. It shoots from directly above',
  'ほぼコアだけの二脚。同じ重さで最も硬い':
    'Nearly all core, and it walks. The toughest thing for its weight',
  '八脚の長胴。作れる上限に近い一機':
    'A long body on eight legs — near the largest the game allows',
  '最重量の二脚。近づかれるまでは無敵':
    'The heaviest two-legger. Untouchable until something gets close',
  '八脚の巨体。歩く要塞': 'Eight legs and an enormous body. A fortress that walks',
  '不動の要塞。四隅の砲塔で全周を撃つ':
    'It does not move. Four corner turrets cover every angle',
  '機体を試すため。数も少なく、強くなるのもゆっくり。':
    'For trying a machine out. Fewer of them, and they grow slowly.',
  '最初から強く、数も多い。上がり方も速い。':
    'Strong from the start, more of them, and it climbs fast.',
  '中盤で並の機体は保たない。大型機が早く出てくる。':
    'An ordinary machine will not last the middle. The big ones arrive early.',
  '残機1。最初から囲まれ、3ウェーブに1度は強化個体が出る。':
    'One life. Surrounded from the start, and an elite every third wave.',
};
