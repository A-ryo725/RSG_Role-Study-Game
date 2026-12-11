// ボス撃破演出のタイミング（motion が defeat になってからの ms）
// three を読み込まないので、バトル画面（page.tsx）からも安全に読める

/** 3D：ボスがぼろぼろ崩れ始める時刻 */
export const DEFEAT_CRUMBLE_AT_MS = 750;
/** 3D：ゆるキャラが出てくる時刻（隠していたUIもここで戻す） */
export const DEFEAT_CHIBI_AT_MS = 1900;
/** 2D：ボス画像がゆるキャラ画像に切り替わる時刻 */
export const DEFEAT_CHIBI_2D_AT_MS = 600;
