/**
 * P1-3 多语言 · 新增键全集（6 语言）
 * ----------------------------------------------------------------
 * 来源：scan-html-i18n.mjs 的 HTML 扫描 + scan-hardcoded-i18n.mjs 的 TS 扫描
 *       + CDP 真机验收（切 zh/ja/es/fr/de 后残留的英文与原始 key 泄漏）。
 * 每条都对应一个真实可见的英文出口，键缺失时页面直接显示原始 key。
 *
 * 🔴 本文件是 public/i18n/*.json 相对 git HEAD 的**完整增量**
 *    （2026-10-15 用 scripts/_regen-additions.mjs 从 git 重建生成）。
 *    历史教训：新增键分散在「ADDITIONS + 若干临时脚本」两条路里写入，
 *    导致从干净基线无法重放词典。现在改为一处生成、一处应用。
 *
 * 用法：node scripts/i18n-apply-additions.mjs [--dry]
 *       —— 幂等；已存在的键会跳过。
 */

export const ADDITIONS = {
  // 12 条
  en: {
    mp: {
      coin_shop: 'Coin Shop',
      mp_daily_rank_elo: 'Elo ladder',
      mp_daily_foot_myjourney: 'My Journey',
      mp_daily_foot_worksheets: 'Worksheets',
      mp_me_privacy: 'Everything on this page lives only in this browser (localStorage). No account, no server, no tracking —',
      mp_me_foot_daily: 'Daily Hub',
      mp_me_foot_worksheets: 'Worksheets',
      mp_ws_btn_print: 'Print',
    },
    mg: {
      shared_lobby: 'Lobby',
      shared_hint: 'Hint',
      shared_notes: 'Notes',
      shared_auto_marks: 'Auto marks',
    },
  },
  // 12 条
  zh: {
    mp: {
      coin_shop: '金币商店',
      mp_daily_rank_elo: 'Elo 天梯',
      mp_daily_foot_myjourney: '我的旅程',
      mp_daily_foot_worksheets: '练习卷',
      mp_me_privacy: '此页所有内容仅存储在你的浏览器（localStorage）中。无账号、无服务器、无追踪 —— ',
      mp_me_foot_daily: '每日中心',
      mp_me_foot_worksheets: '练习卷',
      mp_ws_btn_print: '打印',
    },
    mg: {
      shared_lobby: '大厅',
      shared_hint: '提示',
      shared_notes: '备注',
      shared_auto_marks: '自动候选',
    },
  },
  // 12 条
  ja: {
    mp: {
      coin_shop: 'コインショップ',
      mp_daily_rank_elo: 'Elo ラダー',
      mp_daily_foot_myjourney: 'マイジャーニー',
      mp_daily_foot_worksheets: 'ワークシート',
      mp_me_privacy: 'このページのすべてのデータはこのブラウザ（localStorage）にのみ保存されます。アカウント不要・追跡なし —— ',
      mp_me_foot_daily: 'デイリーセンター',
      mp_me_foot_worksheets: 'ワークシート',
      mp_ws_btn_print: '印刷',
    },
    mg: {
      shared_lobby: 'ロビー',
      shared_hint: 'ヒント',
      shared_notes: 'メモ',
      shared_auto_marks: '自動候補',
    },
  },
  // 12 条
  es: {
    mp: {
      coin_shop: 'Tienda de monedas',
      mp_daily_rank_elo: 'Escalera Elo',
      mp_daily_foot_myjourney: 'Mi Viaje',
      mp_daily_foot_worksheets: 'Fichas',
      mp_me_privacy: 'Todo en esta página vive solo en este navegador (localStorage). Sin cuenta, sin servidor, sin seguimiento — ',
      mp_me_foot_daily: 'Centro Diario',
      mp_me_foot_worksheets: 'Fichas',
      mp_ws_btn_print: 'Imprimir',
    },
    mg: {
      shared_lobby: 'Sala',
      shared_hint: 'Pista',
      shared_notes: 'Notas',
      shared_auto_marks: 'Auto candidatos',
    },
  },
  // 12 条
  fr: {
    mp: {
      coin_shop: 'Boutique de pièces',
      mp_daily_rank_elo: 'Échelle Elo',
      mp_daily_foot_myjourney: 'Mon Parcours',
      mp_daily_foot_worksheets: 'Fiches',
      mp_me_privacy: 'Tout sur cette page ne vit que dans ce navigateur (localStorage). Pas de compte, pas de serveur, pas de suivi — ',
      mp_me_foot_daily: 'Centre Quotidien',
      mp_me_foot_worksheets: 'Fiches',
      mp_ws_btn_print: 'Imprimer',
    },
    mg: {
      shared_lobby: 'Salon',
      shared_hint: 'Indice',
      shared_notes: 'Notes',
      shared_auto_marks: 'Candidats auto',
    },
  },
  // 12 条
  de: {
    mp: {
      coin_shop: 'Münz-Shop',
      mp_daily_rank_elo: 'Elo-Leiter',
      mp_daily_foot_myjourney: 'Meine Reise',
      mp_daily_foot_worksheets: 'Arbeitsblätter',
      mp_me_privacy: 'Alles auf dieser Seite lebt nur in diesem Browser (localStorage). Kein Konto, kein Server, kein Tracking — ',
      mp_me_foot_daily: 'Tageszentrum',
      mp_me_foot_worksheets: 'Arbeitsblätter',
      mp_ws_btn_print: 'Drucken',
    },
    mg: {
      shared_lobby: 'Lobby',
      shared_hint: 'Hinweis',
      shared_notes: 'Notizen',
      shared_auto_marks: 'Auto-Kandidaten',
    },
  },
};

// E1-04：chrome 按钮词条去 emoji/图形前缀修订（供 check-i18n-replay 从 HEAD 基线完整重放）
const E104_CHROME_REVISIONS = {
  "en": {
    "difficulty": {
      "standard": "Standard"
    },
    "sudoku": {
      "btn_hint": "Hint"
    },
    "mp": {
      "mp_ws_btn_new": "New set"
    },
    "mg": {
      "shared_new_grid": "New Grid",
      "shared_new_deal": "New Deal",
      "shared_enter_competition": "Enter Competition",
      "shared_create_competition": "Create Competition",
      "shared_copy_invite": "Copy Invite Link",
      "shared_start_competition_2": "Start Competition (2+ players)",
      "shared_copy": "Copy",
      "shared_save_image": "Save Image",
      "shared_share_wechat": "Share",
      "shared_undo": "Undo"
    }
  },
  "zh": {
    "difficulty": {
      "standard": "标准"
    },
    "sudoku": {
      "btn_hint": "提示"
    },
    "mp": {
      "mp_ws_btn_new": "新一组"
    },
    "mg": {
      "shared_new_grid": "新盘",
      "shared_new_deal": "新发牌",
      "shared_enter_competition": "进入竞赛",
      "shared_create_competition": "创建竞赛",
      "shared_copy_invite": "复制邀请链接",
      "shared_start_competition_2": "开始竞赛（2+ 玩家）",
      "shared_copy": "复制",
      "shared_save_image": "保存图片",
      "shared_share_wechat": "分享",
      "shared_undo": "撤销"
    }
  },
  "ja": {
    "difficulty": {
      "standard": "標準"
    },
    "sudoku": {
      "btn_hint": "ヒント"
    },
    "mp": {
      "mp_ws_btn_new": "新しいセット"
    },
    "mg": {
      "shared_new_grid": "新しい盤",
      "shared_new_deal": "新しい手札",
      "shared_enter_competition": "コンペに参加",
      "shared_create_competition": "コンペを作成",
      "shared_copy_invite": "招待リンクをコピー",
      "shared_start_competition_2": "開始（2名以上）",
      "shared_copy": "コピー",
      "shared_save_image": "画像を保存",
      "shared_share_wechat": "共有",
      "shared_undo": "元に戻す"
    }
  },
  "es": {
    "difficulty": {
      "standard": "Estándar"
    },
    "sudoku": {
      "btn_hint": "Pista"
    },
    "mp": {
      "mp_ws_btn_new": "Nuevo set"
    },
    "mg": {
      "shared_new_grid": "Nueva cuadrícula",
      "shared_new_deal": "Nueva mano",
      "shared_enter_competition": "Entrar a competición",
      "shared_create_competition": "Crear competición",
      "shared_copy_invite": "Copiar enlace",
      "shared_start_competition_2": "Empezar (2+ jugadores)",
      "shared_copy": "Copiar",
      "shared_save_image": "Guardar imagen",
      "shared_share_wechat": "Compartir",
      "shared_undo": "Deshacer",
      "shared_clear": "Borrar"
    }
  },
  "fr": {
    "difficulty": {
      "standard": "Standard"
    },
    "sudoku": {
      "btn_hint": "Indice"
    },
    "mp": {
      "mp_ws_btn_new": "Nouveau set"
    },
    "mg": {
      "shared_new_grid": "Nouvelle grille",
      "shared_new_deal": "Nouvelle donne",
      "shared_enter_competition": "Rejoindre la compétition",
      "shared_create_competition": "Créer la compétition",
      "shared_copy_invite": "Copier le lien d’invitation",
      "shared_start_competition_2": "Démarrer (2+ joueurs)",
      "shared_copy": "Copier",
      "shared_save_image": "Enregistrer l’image",
      "shared_share_wechat": "Partager",
      "shared_undo": "Annuler"
    }
  },
  "de": {
    "difficulty": {
      "standard": "Standard"
    },
    "sudoku": {
      "btn_hint": "Tipp"
    },
    "mp": {
      "mp_ws_btn_new": "Neues Set"
    },
    "mg": {
      "shared_new_grid": "Neues Gitter",
      "shared_new_deal": "Neue Karten",
      "shared_enter_competition": "Wettbewerb betreten",
      "shared_create_competition": "Wettbewerb erstellen",
      "shared_copy_invite": "Einladungslink kopieren",
      "shared_start_competition_2": "Starten (2+ Spieler)",
      "shared_copy": "Kopieren",
      "shared_save_image": "Bild speichern",
      "shared_share_wechat": "Teilen",
      "shared_undo": "Rückgängig"
    }
  }
};
for (const lang of Object.keys(E104_CHROME_REVISIONS)) {
  for (const [ns, kv] of Object.entries(E104_CHROME_REVISIONS[lang])) {
    ADDITIONS[lang][ns] = Object.assign(ADDITIONS[lang][ns] || {}, kv);
  }
}

/* Phase 6 B3a：24 点 duel rematch（再战）前端入口与投票等待提示，6 语言补齐 */
const B3A_REMATCH_ADDITIONS = {
  en: { mg: {
    mp_rematch_btn: 'Rematch',
    mp_rematch_waiting_btn: 'Waiting for opponent…',
    mp_rematch_progress: 'Rematch votes: {votes}/{total}',
    mp_rematch_hint: 'Both players must vote to start a rematch.',
  } },
  zh: { mg: {
    mp_rematch_btn: '再战一局',
    mp_rematch_waiting_btn: '等待对手确认…',
    mp_rematch_progress: '再战投票：{votes}/{total}',
    mp_rematch_hint: '双方确认后将立即开始新一局。',
  } },
  ja: { mg: {
    mp_rematch_btn: '再戦する',
    mp_rematch_waiting_btn: '相手の確認待ち…',
    mp_rematch_progress: '再戦投票：{votes}/{total}',
    mp_rematch_hint: '両者が投票すると新しい対戦が始まります。',
  } },
  es: { mg: {
    mp_rematch_btn: 'Revancha',
    mp_rematch_waiting_btn: 'Esperando al rival…',
    mp_rematch_progress: 'Votos de revancha: {votes}/{total}',
    mp_rematch_hint: 'La revancha comienza cuando ambos jugadores votan.',
  } },
  fr: { mg: {
    mp_rematch_btn: 'Revanche',
    mp_rematch_waiting_btn: 'En attente de l’adversaire…',
    mp_rematch_progress: 'Votes de revanche : {votes}/{total}',
    mp_rematch_hint: 'La revanche commence dès que les deux joueurs ont voté.',
  } },
  de: { mg: {
    mp_rematch_btn: 'Revanche',
    mp_rematch_waiting_btn: 'Warte auf Gegner…',
    mp_rematch_progress: 'Revanche-Stimmen: {votes}/{total}',
    mp_rematch_hint: 'Die Revanche startet, sobald beide Spieler zugestimmt haben.',
  } },
};
for (const lang of Object.keys(B3A_REMATCH_ADDITIONS)) {
  for (const [ns, kv] of Object.entries(B3A_REMATCH_ADDITIONS[lang])) {
    ADDITIONS[lang][ns] = Object.assign(ADDITIONS[lang][ns] || {}, kv);
  }
}

/* E8-04 数独独立盘（非 practice DO）：本地冲突提示 / 自动提交核对中 / 提交未全对被拒提示，6 语言 */
const E804_SUDOKU_ADDITIONS = {
  en: { mg: {
    mp_sudoku_indep_conflict: 'Duplicate number in a row, column or box — please adjust',
    mp_sudoku_indep_checking: 'Grid submitted — checking your solution…',
    mp_sudoku_indep_reject: 'Not all correct yet — keep checking and adjusting',
  } },
  zh: { mg: {
    mp_sudoku_indep_conflict: '行、列或宫内有重复数字，请继续调整',
    mp_sudoku_indep_checking: '已提交，正在核对…',
    mp_sudoku_indep_reject: '尚未全部正确，请继续检查',
  } },
  ja: { mg: {
    mp_sudoku_indep_conflict: '行・列・ブロックに同じ数字があります。修正してください',
    mp_sudoku_indep_checking: '提出しました。確認中…',
    mp_sudoku_indep_reject: 'まだすべて正しくありません。続けて確認してください',
  } },
  es: { mg: {
    mp_sudoku_indep_conflict: 'Número repetido en una fila, columna o bloque; ajústalo',
    mp_sudoku_indep_checking: 'Enviado; comprobando tu solución…',
    mp_sudoku_indep_reject: 'Aún no está todo correcto; sigue revisando',
  } },
  fr: { mg: {
    mp_sudoku_indep_conflict: 'Nombre en double dans une ligne, colonne ou boîte ; corrigez-le',
    mp_sudoku_indep_checking: 'Grille envoyée — vérification en cours…',
    mp_sudoku_indep_reject: 'Pas encore entièrement correct — continuez à vérifier',
  } },
  de: { mg: {
    mp_sudoku_indep_conflict: 'Doppelte Zahl in Zeile, Spalte oder Block – bitte anpassen',
    mp_sudoku_indep_checking: 'Übermittelt – Lösung wird geprüft…',
    mp_sudoku_indep_reject: 'Noch nicht alles richtig – bitte weiter prüfen',
  } },
};
for (const lang of Object.keys(E804_SUDOKU_ADDITIONS)) {
  for (const [ns, kv] of Object.entries(E804_SUDOKU_ADDITIONS[lang])) {
    ADDITIONS[lang][ns] = Object.assign(ADDITIONS[lang][ns] || {}, kv);
  }
}

/* 4-site brand matrix alignment (MemoryDuel = memory games, RecallDuel = knowledge quiz) */
const MATRIX_ADDITIONS = {
  en: { brand: { memory_desc: 'Memory games & daily mix', recall_desc: 'Knowledge quiz battles' }, mp: { fam_memory: 'MemoryDuel · Memory Games' }, math_home: { f_memory: 'MemoryDuel — Memory Games', f_recall: 'RecallDuel — Knowledge Quiz Battles' } },
  zh: { brand: { memory_desc: '记忆训练游戏', recall_desc: '知识答题对战', memory_line: 'MemoryDuel · 记忆游戏' }, mp: { fam_memory: 'MemoryDuel · 记忆游戏' }, math_home: { f_memory: 'MemoryDuel —— 记忆游戏', f_recall: 'RecallDuel —— 知识答题对战' } },
  ja: { brand: { memory_desc: '記憶力トレーニングゲーム', recall_desc: '知識クイズバトル' }, mp: { fam_memory: 'MemoryDuel · 記憶ゲーム' }, math_home: { f_memory: 'MemoryDuel — 記憶ゲーム', f_recall: 'RecallDuel — 知識クイズバトル' } },
  es: { brand: { memory_desc: 'Juegos de entrenamiento de memoria', recall_desc: 'Batallas de trivia de conocimiento' }, mp: { fam_memory: 'MemoryDuel · Juegos de memoria' }, math_home: { f_memory: 'MemoryDuel — Juegos de memoria', f_recall: 'RecallDuel — Batallas de trivia de conocimiento' } },
  fr: { brand: { memory_desc: "Jeux d'entraînement de la mémoire", recall_desc: 'Batailles de quiz de connaissances' }, mp: { fam_memory: 'MemoryDuel · Jeux de mémoire' }, math_home: { f_memory: 'MemoryDuel — Jeux de mémoire', f_recall: 'RecallDuel — Batailles de quiz de connaissances' } },
  de: { brand: { memory_desc: 'Gedächtnistrainings-Spiele', recall_desc: 'Wissens-Quiz-Kämpfe' }, mp: { fam_memory: 'MemoryDuel · Gedächtnisspiele' }, math_home: { f_memory: 'MemoryDuel — Gedächtnisspiele', f_recall: 'RecallDuel — Wissens-Quiz-Kämpfe' } },
};
for (const lang of Object.keys(MATRIX_ADDITIONS)) {
  for (const [ns, kv] of Object.entries(MATRIX_ADDITIONS[lang])) {
    ADDITIONS[lang][ns] = Object.assign(ADDITIONS[lang][ns] || {}, kv);
  }
}
