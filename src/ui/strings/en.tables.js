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
  空中: 'In the air',
  転がり: 'Rolling',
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
  '押しっぱなしで連射。近いほど効く。30発でリロード2秒':
    'Hold the trigger. Heavier the closer you are. Thirty rounds, then two seconds',
  'ショット': 'Shot',
  '3発をまとめて撃つ。中距離向き。遠いと威力が落ちる':
    'Three slugs at once. Middle distance — it thins out further off',
  '敵へ踏み込んで斬る。押し続けると4連撃、最後は吹き飛ばす。使い切ると5秒で戻る。ENも消費する':
    'Goes in and cuts. Hold for four in a row; the last one throws. Then five seconds to come back. Drains energy too',
  'ミサイル': 'Missile',
  '小型ミサイルを5発ばらまく。敵へ一度だけ鋭く曲がり、あとは加速してまっすぐ飛ぶ':
    'Five small missiles, spread wide. Each turns on them once, then speeds up and flies straight',
  'スナイパー': 'Sniper',
  '距離で威力が変わる。至近で1/3、遠いほど重い。弾速は最速':
    'Damage rises with distance: a third of it point-blank, brutal across the arena. The fastest round there is',
  'レーザー': 'Laser',
  '一瞬溜めて、太いビームを1秒照射する。歩く敵は追いきるが、ダッシュには振り切られる':
    'Gathers for a breath, then one thick beam for a second. It keeps up with a walk and not with a dash',
  '標準': 'Standard',
  '脚があれば歩き、無ければ浮いて滑る': 'Walks if it has legs, and slides along if it does not',
  '戦闘機': 'Fighter',
  '床に降りず、少し浮いて飛ぶ。旋回で機体を傾け、ダッシュでローリングする':
    'Never lands: it holds a little way up, banks into its turns, and barrel rolls when it dashes',
  'スプレッド': 'Spread',
  '9発を円く撒く。至近で全弾入れば相手がひるむ。遠くには届かない':
    'Nine pellets in a cone. All of it up close staggers them; none of it reaches far',
  'マグナム': 'Magnum',
  '至近距離用の一撃。射程は短いが非常に重い':
    'One shot for point-blank. Short range and very heavy',
  'グレネード': 'Grenade',
  '山なりに投げる爆弾。遮蔽を越え、外れても爆風が当たる':
    'A bomb thrown on an arc. It goes over cover, and a near miss still catches them',
  'シールド': 'Shield',
  '機体を覆うバリアを張る。ダッシュで体当たりすると吹き飛ばす。消えてから6秒で戻る':
    'A barrier over the machine. Dash into somebody with it and they are thrown. Back six seconds after it goes',

  // the second ten
  'チャージ': 'Charge',
  '押して溜め、離して撃つ。溜めるほど大きく重く、最大なら敵を貫通する。溜め中によろけると消える':
    'Hold to gather, let go to fire. Bigger and heavier the longer you hold; a full one goes straight through them. Being staggered loses it',
  'パイル': 'Pile',
  '踏み込みながら巨大な杭を打ち込む。当たれば大きく吹き飛ばす。届くのは目の前だけ':
    'Goes in behind an enormous stake. What it hits is thrown a long way. It reaches what is right in front of you and nothing else',
  'ウェーブ': 'Wave',
  '地面を走る衝撃波。幅が広く、敵を貫いて進む。ジャンプでかわせる。飛んでいる敵には当たらない':
    'A shock along the floor, wide, and it goes on through whoever it hits. Jump it. It never touches anything in the air',
  'マイン': 'Mine',
  '投げて床や壁に貼りつく地雷。敵が近づくと爆発する。同時に6個まで、14秒で消える':
    'Thrown, it sticks to the floor or a wall and goes off when somebody comes near. Six at a time, for fourteen seconds',
  'チャクラム': 'Chakram',
  '投げると戻ってくる刃の輪。行きと帰りで2回当たる。受け止めるとすぐまた投げられる':
    'A bladed ring that comes back. It cuts going out and cuts coming home, and once you have caught it you can throw again',
  'リコシェ': 'Ricochet',
  '床や壁で4回まで跳ね返る弾を3発撃つ。跳ねるたびに威力が上がる。狭い場所ほど強い':
    'Three rounds that come off floors and walls up to four times, and hit harder for each. The tighter the place, the better',
  'クラスター': 'Cluster',
  '敵の頭上で割れ、9発の子爆弾を降らせる。広いが、落ちてくるまでに逃げられる':
    'Breaks open over their heads and rains nine bomblets. It covers a lot of floor, and there is time to leave it',
  'ボルテックス': 'Vortex',
  '敵のそばで開く重力球。周りの敵を吸い寄せてから爆縮する。歩きでは逃げられず、ダッシュなら抜けられる':
    'A ball of gravity that opens beside them, drags in whoever is near and then collapses. You cannot walk out of it. You can dash',
  'アンカー': 'Anchor',
  '鎖つきの鉤を撃ち込み、敵を目の前へ引き寄せる。相手が重いと自分が飛んでいく。ダッシュで外れる':
    'A hook on a chain that brings them to you. If they are the heavier, it brings you to them. A dash slips it',
  'サテライト': 'Satellite',
  '敵の足もとに印をつけ、0.9秒後に真上から光の柱を落とす。遮蔽は効かない。動きを変えればかわせる':
    'Marks the floor under them, and nine tenths of a second later a column of light comes down on it. Cover is no help. Changing direction is',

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
  '狼。脚が体の真下にあり、走って斬り抜ける':
    'A wolf. Legs straight under it: it runs, and cuts as it goes by',
  '四脚の上に上半身。走る向きと撃つ向きが別':
    'A body on top of four legs. It runs one way and shoots another',
  '三本脚で高く立つ。見下ろしてレーザーを撃つ': 'Tall, on three legs. It burns things from above',
  '恐竜。前傾で走り、背中の迫撃砲を起こして撃つ':
    'A dinosaur. Runs leaning, and raises the mortar on its back to fire',
  '下半身が蛇。脚が無いので転ばず、滑って寄る':
    'A snake from the waist down. No legs to trip on: it slides up to you',
  '四つ折りの長い脚。背は高いが胴は小さい': 'Long legs folded in four. Tall, with very little to hit',
  '左右非対称。右腕のドリルと、左の小さな盾': 'Not even. A drill for a right arm and a small shield on the left',
  '四本腕。上の二本で斬り、下の二本で撃つ': 'Four arms. It cuts with the upper two and shoots with the lower',
  '前腕で歩く類人猿型。前が長く、後ろが短い': 'An ape that walks on its forearms. Long in front, short behind',
  '六本の触手を垂らして浮く。どの腕も武器になる':
    'It floats, trailing six tentacles, and every one of them is armed',

  '唐傘お化け。一本脚で跳び、宙に浮くと傘が開く':
    'An umbrella with an eye and one leg. It hops, and opens whenever it is off the floor',
  '一輪の車輪。転がった分だけ回り、円盤を投げる':
    'One wheel. It turns by as much as it has rolled, and throws discs',
  '巨大な手。五本の指で歩き、地を這う波を放つ':
    'An enormous hand. It walks on its fingers and sends shocks along the floor',
  '逆立ちの道化。手で歩き、足の裏から撃つ':
    'A clown doing a handstand. It walks on its hands and shoots out of its feet',
  'エイ。大きく羽ばたいて飛び、腹から機雷をまく':
    'A ray. Long slow wingbeats, and mines out of its belly',
  'サソリ。爪で引き寄せ、尾の杭でとどめを刺す':
    'A scorpion. It drags you in with a claw and finishes with the stake in its tail',
  '上半身が二つ、脚は三本。二人三脚で歩く':
    'Two bodies, three legs. It runs a three-legged race and it is good at it',
  '三つ首。それぞれ別の武器をくわえ、別々に動く':
    'Three heads. Each has its own weapon and its own idea of where to look',
  '鶏の脚が生えた家。煙突から子弾をばらまく':
    'A house on chicken legs. It shoots bomblets out of the chimney',
  '長い胴をうねらせて飛ぶ龍。ためて、一気に吐く':
    'A dragon, and all of it ripples. It draws a long breath and lets it go',

  // ---- and how it moves. See Temper.js.
  '動きの型': 'Way of moving',
  '軽快': 'Light',
  '軽い機体。手足がしなって、先のほうほど遅れて付いてくる':
    'For a light machine. Limbs whip, and the ends of them come last',
  '二足の人型。迷ったらこれ': 'For anything on two legs. Start here',
  '低く這う': 'Crawling',
  '多脚。歩幅が小さく、足が先に出る': 'For many legs. Short steps, feet first',
  '重い': 'Heavy',
  '大型。ゆっくり大きく、全体で一度に動く': 'For a large machine. Slow and wide, all of it at once',
  '巨大': 'Colossal',
  '超大型。ほとんどしならない': 'For the largest. Next to no give anywhere',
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
