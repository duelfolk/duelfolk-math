/* Math Playground shell — self-contained 6-locale DICT, lobby selection & directory filter */
(function () {
  'use strict';

  var DICT = {
    en: {
      cat_board: 'Board', cat_math: 'Math', cat_memory: 'Memory', cat_quiz: 'Quiz',
      home_h1_a: 'Numbers. Logic.', home_h1_b: 'Pure brain candy.',
      home_sub: 'Five bright math and logic games in one sunny playground. Race the clock, solve the daily grid or challenge a friend with a 6-character room code.',
      hero_badge: '5 math games · Free in your browser',
      play_math: 'Play 24 Game', browse_all: 'Browse all 5 games',
      trust_1: 'Free forever', trust_2: 'No download or sign-up', trust_3: 'Phone, tablet & desktop',
      point_1: 'Daily puzzles & streaks', point_2: 'Friend rooms with 6-char codes', point_3: 'Printable math worksheets',
      free_noreg: 'Free · No signup',
      rail_h2: 'Five ways to flex your brain', rail_sub: 'Pick a game to open its lobby — solo, daily, timed and head-to-head modes inside.',
      open_lobby: 'Open lobby →',
      step1_t: 'Pick a game & mode', step1_b: 'From 24 Game duels to big 9×9 grids and gentle 4×4 puzzles.',
      step2_t: 'Solve solo or duel live', step2_b: 'Play at your own pace or invite a friend into a real-time room.',
      step3_t: 'Beat your best time', step3_b: 'Track daily streaks, local bests and global daily rankings.',
      hub_h2: 'Daily rituals & brain gym', hub_sub: 'Four real tools to keep your math muscle warm every day — no filler pages.',
      hub_daily_t: 'Daily Challenge', hub_daily_b: 'Five fresh puzzles a day across all five games. Keep your streak alive.',
      hub_ws_t: 'Worksheets', hub_ws_b: 'Generate printable practice sheets for 24 Game, Sudoku and Pyramid.',
      hub_me_t: 'My Journey', hub_me_b: 'Your local play calendar, streak calendar, badges and game history.',
      hub_shop_t: 'Coin Shop', hub_shop_b: 'Spend earned coins on avatars, emoji reactions and game boosters.',
      open_hub: 'Open →',
      dir_title: 'Find your math game', dir_sub: 'Every cover opens that game’s mode lobby — all five games are live and free.',
      filter_all: 'All games', filter_numbers: 'Numbers & equations', filter_sudoku: 'Sudoku grids', filter_battle: 'Friend battles',
      search_ph: 'Search math games… (e.g. 24, sudoku, 数独)',
      empty_t: 'No math games matched', empty_p: 'Try another keyword or reset the filters to see all 5 games.',
      reset_filters: 'Reset filters', other_cat_t: 'In the mood for something else?', games_unit: 'games',
      lobby_eyebrow: 'Math Playground · Free to play', quick_play: 'Quick play', all_modes: 'All modes below',
      lobby_float_a: 'Solo & friend modes', free_noreg_2: 'Free',
      choose_duel: 'Choose your mode', choose_duel_sub: 'Tap a card to play that mode right away.',
      diff_h: 'Pick difficulty', start_cta: 'Start game', lb_title: 'Daily board & your bests',
      room_explore_t: 'Keep the streak going', room_explore_p: 'Jump into today’s five-puzzle set or print a practice sheet for offline brain training.',
      chip_solo: 'Practice · Your pace', chip_daily: 'Fixed seed · Daily board', chip_friend: 'Invite link · Room code',
      chip_timed: 'Clock on · Beat time', chip_random: 'Instant match · Random', chip_race: 'Live race · Fastest wins',
      search_aria: 'Search math games', random_aria: 'Open a random math game'
    },
    zh: {
      cat_board: '桌游', cat_math: '数学', cat_memory: '记忆', cat_quiz: '问答',
      home_h1_a: '数字与逻辑，', home_h1_b: '越玩越上头。',
      home_sub: '五款轻快数学与逻辑游戏装进阳光游乐场：挑战计时、完成每日谜题，或用 6 位房码和好友实时对战。',
      hero_badge: '5 款数学游戏 · 浏览器免费畅玩',
      play_math: '开玩 24 点', browse_all: '浏览全部 5 款游戏',
      trust_1: '永久免费', trust_2: '无需下载注册', trust_3: '手机平板电脑都能玩',
      point_1: '每日谜题与连击', point_2: '6 位房码好友房', point_3: '可打印数学练习纸',
      free_noreg: '免费 · 免注册',
      rail_h2: '五种方式锻炼脑力', rail_sub: '点进游戏大厅任选模式：单人练习、每日挑战、限时冲刺与好友对战。',
      open_lobby: '进入大厅 →',
      step1_t: '选游戏与模式', step1_b: '从 24 点比拼，到 9×9 大数独和轻量 4×4 小棋盘。',
      step2_t: '单人解题或实时对战', step2_b: '按自己节奏慢慢算，也可以拉好友进实时房间一较高下。',
      step3_t: '刷新最佳成绩', step3_b: '记录每日连击、本机最佳成绩与全球每日榜排名。',
      hub_h2: '每日仪式与脑力健身房', hub_sub: '四个真实可用的工具，让数学手感天天在线。',
      hub_daily_t: '每日挑战', hub_daily_b: '五款游戏每天五组新题，保持你的连续打卡纪录。',
      hub_ws_t: '练习纸生成器', hub_ws_b: '一键生成 24 点、数独与等式金字塔可打印练习纸。',
      hub_me_t: '我的旅程', hub_me_b: '查看本机游玩日历、连击、徽章与游戏足迹。',
      hub_shop_t: '金币商店', hub_shop_b: '用赢得的金币兑换头像、表情反应与游戏道具。',
      open_hub: '打开 →',
      dir_title: '找到你的数学游戏', dir_sub: '每张封面都通往对应游戏大厅——五款游戏全部正式上线、完全免费。',
      filter_all: '全部游戏', filter_numbers: '数字与算式', filter_sudoku: '数独棋盘', filter_battle: '好友对战',
      search_ph: '搜索数学游戏…（如 24、数独、sudoku）',
      empty_t: '没有找到匹配的数学游戏', empty_p: '换个关键词试试，或重置筛选查看全部 5 款游戏。',
      reset_filters: '重置筛选', other_cat_t: '想换个口味？', games_unit: '款游戏',
      lobby_eyebrow: '数学游乐场 · 免费畅玩', quick_play: '快速开玩', all_modes: '全部模式',
      lobby_float_a: '单人与好友模式', free_noreg_2: '免费',
      choose_duel: '选择游戏模式', choose_duel_sub: '点击卡片立即开始该模式游戏。',
      diff_h: '选择难度', start_cta: '开始游戏', lb_title: '每日榜与你的最佳纪录',
      room_explore_t: '延续你的连击', room_explore_p: '直接挑战今日五题合集，或打印练习纸随时离线刷题。',
      chip_solo: '自由练习 · 不限速', chip_daily: '固定种子 · 每日榜', chip_friend: '邀请链接 · 房码加入',
      chip_timed: '计时挑战 · 拼手速', chip_random: '随机匹配 · 即刻开局', chip_race: '实时竞速 · 快者胜',
      search_aria: '搜索数学游戏', random_aria: '随机打开一款数学游戏'
    },
    ja: {
      cat_board: 'ボードゲーム', cat_math: '数学', cat_memory: '記憶', cat_quiz: 'クイズ',
      home_h1_a: '数字と論理。', home_h1_b: 'とびっきりの快感。',
      home_sub: '5つの算数・ロジックゲームを集めたサニーなプレイグラウンド。タイムアタック、デイリー問題、6桁コードでフレンド対戦も。',
      hero_badge: '5つの数学ゲーム · ブラウザで無料',
      play_math: '24ゲームで遊ぶ', browse_all: '5つすべて見る',
      trust_1: 'ずっと無料', trust_2: 'ダウンロード不要', trust_3: 'スマホ・タブレット・PC対応',
      point_1: 'デイリーと連続記録', point_2: '6桁コードのフレンド部屋', point_3: '印刷できるワークシート',
      free_noreg: '無料 · 登録不要',
      rail_h2: '脳トレの5つの入口', rail_sub: 'ロビーではソロ練習・デイリー・タイム制・対戦モードを選べます。',
      open_lobby: 'ロビーを開く →',
      step1_t: 'ゲームとモードを選ぶ', step1_b: '24ゲーム対戦から9×9数独、やさしい4×4まで。',
      step2_t: 'ソロか対戦か', step2_b: '自分のペースで解くもよし、フレンドを部屋に呼ぶもよし。',
      step3_t: '自己ベストを更新', step3_b: '連続日数・自己ベスト・デイリーランキングを記録。',
      hub_h2: '毎日の習慣と脳トレジム', hub_sub: '数学力を毎日キープする4つの実用ツール。',
      hub_daily_t: 'デイリーチャレンジ', hub_daily_b: '5ゲームそれぞれの今日の問題で連続記録を伸ばそう。',
      hub_ws_t: 'ワークシート', hub_ws_b: '24ゲーム・数独・ピラミッドの練習プリントを作成。',
      hub_me_t: 'マイジャーニー', hub_me_b: '端末内のプレイ履歴、連続日数、バッジを確認。',
      hub_shop_t: 'コインショップ', hub_shop_b: '貯めたコインでアバターや絵文字、ブースターを交換。',
      open_hub: '開く →',
      dir_title: 'お気に入りの数学ゲームを探す', dir_sub: 'カバーをタップするとモード選択ロビーへ。全5ゲーム公開中・無料。',
      filter_all: 'すべて', filter_numbers: '計算・方程式', filter_sudoku: '数独グリッド', filter_battle: 'フレンド対戦',
      search_ph: 'ゲームを検索…（24、数独、sudoku）',
      empty_t: '一致するゲームがありません', empty_p: '別のキーワードを試すか、フィルターをリセットしてください。',
      reset_filters: 'リセット', other_cat_t: 'ほかのジャンルも気になる？', games_unit: 'ゲーム',
      lobby_eyebrow: 'Math Playground · 無料プレイ', quick_play: 'クイックプレイ', all_modes: 'モード一覧',
      lobby_float_a: 'ソロ＆フレンド対応', free_noreg_2: '無料',
      choose_duel: 'モードを選ぼう', choose_duel_sub: 'カードをタップするとすぐにゲームが始まります。',
      diff_h: '難易度を選ぶ', start_cta: 'ゲーム開始', lb_title: 'デイリー記録とベスト',
      room_explore_t: '連続記録を伸ばそう', room_explore_p: '今日の5題セットに挑戦するか、印刷プリントでオフライン練習。',
      chip_solo: '練習 · マイペース', chip_daily: '共通問題 · 日替わり', chip_friend: '招待リンク · コード',
      chip_timed: 'タイマー · スピード勝負', chip_random: 'ランダム対戦', chip_race: 'リアルタイム競争',
      search_aria: 'ゲームを検索', random_aria: 'ランダムなゲームを開く'
    },
    es: {
      cat_board: 'Juegos de mesa', cat_math: 'Matemáticas', cat_memory: 'Memoria', cat_quiz: 'Trivia',
      home_h1_a: 'Números. Lógica.', home_h1_b: 'Diversión pura.',
      home_sub: 'Cinco juegos de matemáticas y lógica en un patio luminoso. Corre contra el reloj, resuelve el reto diario o reta a un amigo con un código.',
      hero_badge: '5 juegos de mates · Gratis en tu navegador',
      play_math: 'Jugar al 24', browse_all: 'Ver los 5 juegos',
      trust_1: 'Siempre gratis', trust_2: 'Sin descargas ni registro', trust_3: 'Móvil, tablet y PC',
      point_1: 'Retos diarios y rachas', point_2: 'Salas con código de 6 letras', point_3: 'Fichas imprimibles',
      free_noreg: 'Gratis · Sin registro',
      rail_h2: 'Cinco formas de entrenar tu mente', rail_sub: 'Entra en el lobby y elige modo: solitario, diario, contrarreloj o duelo.',
      open_lobby: 'Abrir lobby →',
      step1_t: 'Elige juego y modo', step1_b: 'Desde duelos al 24 hasta Sudoku 9×9 y tableros 4×4 suaves.',
      step2_t: 'Juega solo o en duelo', step2_b: 'A tu ritmo o con un amigo en una sala en tiempo real.',
      step3_t: 'Supera tu récord', step3_b: 'Sigue tu racha diaria, tus mejores marcas y la clasificación.',
      hub_h2: 'Rituales diarios y gimnasio mental', hub_sub: 'Cuatro herramientas reales para mantener tus mates en forma.',
      hub_daily_t: 'Reto Diario', hub_daily_b: 'Nuevos puzzles a diario en los cinco juegos. No pierdas tu racha.',
      hub_ws_t: 'Fichas de ejercicios', hub_ws_b: 'Genera fichas imprimibles de 24, Sudoku y Pirámide.',
      hub_me_t: 'Mi progreso', hub_me_b: 'Tu calendario local de partidas, rachas, insignias e historial.',
      hub_shop_t: 'Tienda de monedas', hub_shop_b: 'Cambia tus monedas por avatares, emojis y potenciadores.',
      open_hub: 'Abrir →',
      dir_title: 'Encuentra tu juego de mates', dir_sub: 'Cada portada abre su lobby de modos: los cinco juegos están activos y son gratis.',
      filter_all: 'Todos', filter_numbers: 'Cálculo y ecuaciones', filter_sudoku: 'Tableros Sudoku', filter_battle: 'Duelos 1v1',
      search_ph: 'Buscar juegos… (24, sudoku…)',
      empty_t: 'Sin resultados', empty_p: 'Prueba otra palabra o restablece los filtros.',
      reset_filters: 'Restablecer filtros', other_cat_t: '¿Ganas de otra cosa?', games_unit: 'juegos',
      lobby_eyebrow: 'Math Playground · Gratis', quick_play: 'Partida rápida', all_modes: 'Todos los modos',
      lobby_float_a: 'Modos solitario y amigos', free_noreg_2: 'Gratis',
      choose_duel: 'Elige tu modo', choose_duel_sub: 'Toca una tarjeta para jugar ese modo al instante.',
      diff_h: 'Elige dificultad', start_cta: 'Jugar', lb_title: 'Tabla diaria y tus récords',
      room_explore_t: 'Sigue tu racha', room_explore_p: 'Entra al reto de hoy de cinco puzzles o imprime una ficha.',
      chip_solo: 'Práctica · A tu ritmo', chip_daily: 'Semilla fija · Diario', chip_friend: 'Enlace · Código sala',
      chip_timed: 'Cronómetro · Rapidez', chip_random: 'Rival al azar', chip_race: 'Carrera en vivo',
      search_aria: 'Buscar juegos de mates', random_aria: 'Abrir un juego al azar'
    },
    fr: {
      cat_board: 'Jeux de société', cat_math: 'Maths', cat_memory: 'Mémoire', cat_quiz: 'Quiz',
      home_h1_a: 'Chiffres. Logique.', home_h1_b: 'Plaisir cérébral.',
      home_sub: 'Cinq jeux de maths et de logique dans un terrain de jeu lumineux. Course contre la montre, défi quotidien ou duel entre amis par code à 6 caractères.',
      hero_badge: '5 jeux de maths · Gratuit au navigateur',
      play_math: 'Jouer au 24', browse_all: 'Voir les 5 jeux',
      trust_1: 'Gratuit pour toujours', trust_2: 'Sans téléchargement', trust_3: 'Téléphone, tablette et PC',
      point_1: 'Défis quotidiens et séries', point_2: 'Salons à code à 6 caractères', point_3: 'Fiches à imprimer',
      free_noreg: 'Gratuit · Sans compte',
      rail_h2: 'Cinq façons de faire travailler vos neurones', rail_sub: 'Chaque lobby propose solo, quotidien, chronométré et duel entre amis.',
      open_lobby: 'Ouvrir le lobby →',
      step1_t: 'Choisissez jeu et mode', step1_b: 'Du 24 en duel au Sudoku 9×9 ou 4×4 tout en douceur.',
      step2_t: 'Solo ou en duel live', step2_b: 'À votre rythme ou contre un ami dans une salle en direct.',
      step3_t: 'Battez votre record', step3_b: 'Séries quotidiennes, records locaux et classements du jour.',
      hub_h2: 'Rituels du jour & gym cérébrale', hub_sub: 'Quatre outils bien réels pour garder le muscle mathématique en forme.',
      hub_daily_t: 'Défi quotidien', hub_daily_b: 'De nouvelles grilles chaque jour sur les cinq jeux. Gardez votre série !',
      hub_ws_t: 'Fiches d’exercices', hub_ws_b: 'Générez des fiches imprimables de 24, Sudoku et Pyramide.',
      hub_me_t: 'Mon parcours', hub_me_b: 'Votre calendrier local de jeu, séries, badges et historique.',
      hub_shop_t: 'Boutique de pièces', hub_shop_b: 'Dépensez vos pièces en avatars, émojis et boosters.',
      open_hub: 'Ouvrir →',
      dir_title: 'Trouvez votre jeu de maths', dir_sub: 'Chaque couverture ouvre le lobby des modes — cinq jeux en ligne et gratuits.',
      filter_all: 'Tous les jeux', filter_numbers: 'Calcul & équations', filter_sudoku: 'Grilles Sudoku', filter_battle: 'Duels entre amis',
      search_ph: 'Rechercher… (24, sudoku…)',
      empty_t: 'Aucun jeu trouvé', empty_p: 'Essayez un autre mot ou réinitialisez les filtres.',
      reset_filters: 'Réinitialiser', other_cat_t: 'Envie d’autre chose ?', games_unit: 'jeux',
      lobby_eyebrow: 'Math Playground · Gratuit', quick_play: 'Partie rapide', all_modes: 'Tous les modes',
      lobby_float_a: 'Modes solo & amis', free_noreg_2: 'Gratuit',
      choose_duel: 'Choisissez votre mode', choose_duel_sub: 'Touchez une carte pour lancer immédiatement ce mode.',
      diff_h: 'Choisir la difficulté', start_cta: 'Lancer la partie', lb_title: 'Classement du jour & records',
      room_explore_t: 'Gardez votre série', room_explore_p: 'Lancez le set du jour en cinq puzzles ou imprimez une fiche.',
      chip_solo: 'Entraînement · Libre', chip_daily: 'Grille fixe · Du jour', chip_friend: 'Lien · Code salon',
      chip_timed: 'Chrono · Vitesse', chip_random: 'Adversaire aléatoire', chip_race: 'Course en direct',
      search_aria: 'Rechercher des jeux de maths', random_aria: 'Ouvrir un jeu au hasard'
    },
    de: {
      cat_board: 'Brettspiele', cat_math: 'Mathe', cat_memory: 'Gedächtnis', cat_quiz: 'Quiz',
      home_h1_a: 'Zahlen. Logik.', home_h1_b: 'Purzucker fürs Hirn.',
      home_sub: 'Fünf helle Mathe- und Logikspiele auf einem sonnigen Spielplatz. Gegen die Uhr, beim Tagesrätsel oder im Freundschaftsduell per 6-stelligem Code.',
      hero_badge: '5 Mathe-Spiele · Kostenlos im Browser',
      play_math: '24 spielen', browse_all: 'Alle 5 Spiele ansehen',
      trust_1: 'Für immer gratis', trust_2: 'Kein Download & Login', trust_3: 'Handy, Tablet & PC',
      point_1: 'Tagesrätsel & Serien', point_2: 'Freundesräume mit Code', point_3: 'Druckbare Arbeitsblätter',
      free_noreg: 'Gratis · Ohne Anmeldung',
      rail_h2: 'Fünf Wege zum Kopftraining', rail_sub: 'In der Lobby warten Solo, Tagesrätsel, Zeitjagd und Duell-Modi auf dich.',
      open_lobby: 'Lobby öffnen →',
      step1_t: 'Spiel & Modus wählen', step1_b: 'Von 24-Duellen bis zu großen 9×9-Grids und sanften 4×4-Grids.',
      step2_t: 'Solo oder live duellieren', step2_b: 'Im eigenen Tempo rechnen oder Freunde in einen Echtzeit-Raum holen.',
      step3_t: 'Bestzeit knacken', step3_b: 'Tages-Serie, persönliche Rekorde und Bestenliste im Blick.',
      hub_h2: 'Tagesrituale & Denksport-Gym', hub_sub: 'Vier echte Werkzeuge, damit deine Mathe-Muskeln fit bleiben.',
      hub_daily_t: 'Tagesherausforderung', hub_daily_b: 'Jeden Tag neue Aufgaben in allen fünf Spielen. Halte deine Serie!',
      hub_ws_t: 'Arbeitsblätter', hub_ws_b: 'Druckbare Übungsblätter für 24, Sudoku und Pyramide erstellen.',
      hub_me_t: 'Meine Reise', hub_me_b: 'Dein lokaler Spielkalender, Serien, Abzeichen und Verlauf.',
      hub_shop_t: 'Münzshop', hub_shop_b: 'Tausche verdiente Münzen gegen Avatare, Emojis und Booster.',
      open_hub: 'Öffnen →',
      dir_title: 'Finde dein Mathe-Spiel', dir_sub: 'Jedes Cover führt in die Modus-Lobby — alle fünf Spiele sind live und gratis.',
      filter_all: 'Alle Spiele', filter_numbers: 'Zahlen & Gleichungen', filter_sudoku: 'Sudoku-Gitter', filter_battle: 'Freundschaftsduelle',
      search_ph: 'Mathe-Spiele suchen… (24, Sudoku…)',
      empty_t: 'Keine Spiele gefunden', empty_p: 'Versuche ein anderes Stichwort oder setze die Filter zurück.',
      reset_filters: 'Filter zurücksetzen', other_cat_t: 'Lust auf etwas anderes?', games_unit: 'Spiele',
      lobby_eyebrow: 'Math Playground · Gratis', quick_play: 'Schnellstart', all_modes: 'Alle Modi',
      lobby_float_a: 'Solo- & Freundesmodi', free_noreg_2: 'Gratis',
      choose_duel: 'Wähle deinen Modus', choose_duel_sub: 'Tippe auf eine Karte, um den Modus sofort zu spielen.',
      diff_h: 'Schwierigkeit wählen', start_cta: 'Spiel starten', lb_title: 'Tageswertung & deine Bestzeiten',
      room_explore_t: 'Serie weiterführen', room_explore_p: 'Starte das heutige Fünfer-Set oder drucke ein Übungsblatt für unterwegs.',
      chip_solo: 'Training · Eigenes Tempo', chip_daily: 'Feste Aufgabe · Tagesrang', chip_friend: 'Einladung · Raumcode',
      chip_timed: 'Uhr läuft · Tempo!', chip_random: 'Zufallsgegner', chip_race: 'Live-Rennen',
      search_aria: 'Mathe-Spiele suchen', random_aria: 'Zufälliges Mathe-Spiel öffnen'
    }
  };

  var SLUGS = ['24-game', 'sudoku', 'sudoku-6x6', 'sudoku-4x4', 'equation-pyramid'];
  var lastLang = '';
  var lastThemeFix = 0;

  function normLang(l) {
    l = String(l || '').toLowerCase().trim();
    if (l.indexOf('zh') === 0) return 'zh';
    var base = l.split('-')[0];
    return DICT[base] ? base : 'en';
  }

  function curLang() {
    var l = '';
    try {
      var q = new URLSearchParams(location.search).get('lang');
      if (q) return normLang(q);
    } catch (e) {}
    // 一旦 i18n 初始化完成，显式语言选择（如 /zh/ 内切到 English 且 skipUrl）优先于路径前缀；
    // 初始化完成前仍回落到路径前缀（如 /zh/ 静态预渲染中文，首帧无闪烁）。
    try {
      if (window.i18n && window.i18n.getLang && document.documentElement.getAttribute('data-i18n-ready') === 'true') {
        var il = window.i18n.getLang();
        if (il) return normLang(il);
      }
    } catch (e) {}
    var m = /^\/(zh-hant|zh|ja|es|fr|de)(?:\/|$)/i.exec(location.pathname || '');
    if (m) return normLang(m[1]);
    try {
      if (window.i18n && window.i18n.getLang) l = window.i18n.getLang();
    } catch (e) {}
    if (!l) l = document.documentElement.getAttribute('lang') || '';
    return normLang(l);
  }

  function t(key) {
    var d = DICT[curLang()] || DICT.en;
    return d[key] || DICT.en[key] || key;
  }

  function applyPgDict() {
    var nodes = document.querySelectorAll('[data-pg-text]');
    for (var i = 0; i < nodes.length; i++) {
      var k = nodes[i].getAttribute('data-pg-text');
      if (k) nodes[i].textContent = t(k);
    }
    var phs = document.querySelectorAll('[data-pg-ph]');
    for (var j = 0; j < phs.length; j++) {
      var pk = phs[j].getAttribute('data-pg-ph');
      if (pk) phs[j].setAttribute('placeholder', t(pk));
    }
    var sBtn = document.querySelector('.js-focus-search');
    if (sBtn) {
      sBtn.setAttribute('aria-label', t('search_aria'));
      sBtn.setAttribute('title', t('search_aria'));
    }
    var rBtn = document.querySelector('.js-random');
    if (rBtn) {
      rBtn.setAttribute('aria-label', t('random_aria'));
      rBtn.setAttribute('title', t('random_aria'));
    }
  }

  function keepLightTheme() {
    if (!document.body || !document.body.classList.contains('pg-shell')) return;
    if (document.documentElement.hasAttribute('data-theme')) {
      document.documentElement.removeAttribute('data-theme');
    }
  }

  var selectedCard = null;

  function syncStartBar() {
    var startBtn = document.getElementById('pgLobbyStartBtn');
    if (!startBtn) return;
    if (!selectedCard || !selectedCard.isConnected) selectedCard = document.querySelector('.mode-grid .mode-card.is-selected') || document.querySelector('.mode-grid .mode-card');
    if (!selectedCard) return;
    var nameEl = document.getElementById('pgStartName');
    var chipEl = document.getElementById('pgStartChip');
    var swatch = document.getElementById('pgStartSwatch');
    var cardName = selectedCard.querySelector('.mc-name');
    var cardChipKeyNode = selectedCard.querySelector('.mc-chip [data-pg-text]');
    if (nameEl && cardName) {
      nameEl.textContent = (cardName.textContent || cardName.innerText || '').trim();
      var key = cardName.getAttribute('data-i18n');
      if (key && cardName.textContent.trim() !== nameEl.textContent.trim()) {
        // cardName is the source of truth (already translated by i18n engine)
      }
    }
    if (chipEl) {
      if (cardChipKeyNode) {
        var ck = cardChipKeyNode.getAttribute('data-pg-text');
        if (ck) {
          chipEl.setAttribute('data-pg-text', ck);
          chipEl.textContent = t(ck);
        }
      } else {
        chipEl.textContent = '';
      }
    }
    if (swatch) swatch.style.background = selectedCard.getAttribute('data-color') || '#ffe169';
    var href = selectedCard.getAttribute('href');
    if (href) startBtn.setAttribute('href', href);
    startBtn.setAttribute('data-mode', selectedCard.getAttribute('data-mode') || '');
  }

  function selectCard(card) {
    var cards = document.querySelectorAll('.mode-grid .mode-card');
    for (var i = 0; i < cards.length; i++) cards[i].classList.toggle('is-selected', cards[i] === card);
    selectedCard = card;
    syncStartBar();
  }

  function initLobbyCards() {
    var startBtn = document.getElementById('pgLobbyStartBtn');
    if (!startBtn) return;
    var cards = document.querySelectorAll('.mode-grid .mode-card');
    for (var i = 0; i < cards.length; i++) {
      (function (card) {
        if (card.classList.contains('is-selected')) selectedCard = card;
        card.addEventListener('click', function (e) {
          if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
          // Direct entry: let the native <a class="mode-card" href="..."> navigate into the mode.
          selectCard(card);
        });
      })(cards[i]);
    }
    if (!selectedCard) selectedCard = cards[0] || null;
    syncStartBar();
    var diff = document.getElementById('lobbyDiff');
    if (diff) {
      diff.addEventListener('click', function () {
        setTimeout(syncStartBar, 30);
        setTimeout(syncStartBar, 150);
      });
    }
    // wireDifficulty() rewrites card hrefs asynchronously after i18n ready / boot
    setTimeout(syncStartBar, 200);
    setTimeout(syncStartBar, 700);
    setTimeout(syncStartBar, 1600);
  }

  var activeFilter = 'all';

  function applyDirectoryFilter() {
    var grid = document.getElementById('pgAllGamesGrid');
    if (!grid) return;
    var input = document.getElementById('pgSearchInput');
    var q = ((input && input.value) || '').trim().toLowerCase();
    var tiles = grid.querySelectorAll('.game-tile');
    var shown = 0;
    for (var i = 0; i < tiles.length; i++) {
      var el = tiles[i];
      var tags = (el.getAttribute('data-tags') || '').split(/\s+/);
      var kw = (el.getAttribute('data-kw') || '') + ' ' + (el.textContent || '');
      var okTag = activeFilter === 'all' || tags.indexOf(activeFilter) !== -1;
      var okQ = !q || kw.toLowerCase().indexOf(q) !== -1;
      var show = okTag && okQ;
      el.hidden = !show;
      el.style.display = show ? '' : 'none';
      if (show) shown++;
    }
    var empty = document.getElementById('pgEmptyState');
    if (empty) empty.style.display = shown === 0 ? '' : 'none';
  }

  function setFilter(f) {
    activeFilter = f;
    var tabs = document.querySelectorAll('.ftab[data-filter]');
    for (var i = 0; i < tabs.length; i++) {
      tabs[i].setAttribute('aria-selected', tabs[i].getAttribute('data-filter') === f ? 'true' : 'false');
    }
    applyDirectoryFilter();
  }

  function initDirectory() {
    var tabs = document.querySelectorAll('.ftab[data-filter]');
    for (var i = 0; i < tabs.length; i++) {
      (function (btn) {
        btn.addEventListener('click', function () { setFilter(btn.getAttribute('data-filter') || 'all'); });
      })(tabs[i]);
    }
    var input = document.getElementById('pgSearchInput');
    if (input) input.addEventListener('input', applyDirectoryFilter);
    var reset = document.getElementById('pgResetFilters');
    if (reset) {
      reset.addEventListener('click', function () {
        if (input) input.value = '';
        setFilter('all');
      });
    }
  }

  function initNavActions() {
    var searchBtns = document.querySelectorAll('.js-focus-search');
    for (var i = 0; i < searchBtns.length; i++) {
      searchBtns[i].addEventListener('click', function () {
        var input = document.getElementById('pgSearchInput');
        var section = document.getElementById('all-games');
        if (section && section.scrollIntoView) section.scrollIntoView({ behavior: 'smooth', block: 'start' });
        if (input) setTimeout(function () { input.focus({ preventScroll: true }); }, 350);
      });
    }
    var randBtns = document.querySelectorAll('.js-random');
    for (var j = 0; j < randBtns.length; j++) {
      randBtns[j].addEventListener('click', function () {
        var slug = SLUGS[Math.floor(Math.random() * SLUGS.length)];
        var lang = curLang();
        location.href = '/games/' + slug + '/lobby/' + (lang !== 'en' ? '?lang=' + lang : '');
      });
    }
    var railBtns = document.querySelectorAll('.rail-btn[data-rail-target]');
    for (var k = 0; k < railBtns.length; k++) {
      (function (btn) {
        btn.addEventListener('click', function () {
          var target = document.getElementById(btn.getAttribute('data-rail-target') || '');
          if (!target) return;
          var dir = btn.getAttribute('data-dir') === 'prev' ? -1 : 1;
          target.scrollBy({ left: dir * Math.max(220, target.clientWidth * 0.72), behavior: 'smooth' });
        });
      })(railBtns[k]);
    }
  }

  function refreshAll() {
    applyPgDict();
    syncStartBar();
    lastLang = curLang();
  }

  function boot() {
    keepLightTheme();
    applyPgDict();
    lastLang = curLang();
    initNavActions();
    initDirectory();
    initLobbyCards();
    setTimeout(keepLightTheme, 500);
    setTimeout(keepLightTheme, 1500);
  }

  try {
    new MutationObserver(function () {
      var now = Date.now();
      if (now - lastThemeFix > 250) { lastThemeFix = now; keepLightTheme(); }
    }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  } catch (e) {}

  setInterval(function () {
    keepLightTheme();
    if (curLang() !== lastLang) refreshAll();
  }, 900);

  window.addEventListener('i18n:ready', function () { setTimeout(refreshAll, 50); setTimeout(refreshAll, 600); });
  window.addEventListener('i18n:change', function () { setTimeout(refreshAll, 50); });
  window.addEventListener('language-changed', function () { setTimeout(refreshAll, 50); });
  window.addEventListener('langchange', function () { setTimeout(refreshAll, 50); });

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
